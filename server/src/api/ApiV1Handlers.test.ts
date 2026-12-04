import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HttpServer } from "effect/http";
import { HttpApiTest } from "effect/http-api";
import { AppApi } from "my-bkper-app-shared/api/AppApi";
import { BkperRequestError } from "../connectors/BkperApi.ts";
import { FakeBkperApi } from "../connectors/FakeBkperApi.ts";
import { Balances } from "../services/Balances.ts";
import { ApiSchemaErrorsLayer } from "./ApiSchemaErrors.ts";
import { ApiV1Handlers } from "./ApiV1Handlers.ts";
import { APP_ID } from "../appId.ts";

const BALANCES = [
    { name: "Bank", cumulativeBalanceText: "123.45" },
    { name: "Sales", cumulativeBalanceText: "-123.45" },
];

const MAIN_BOOK: bkper.Book = { id: "book-1", name: "Main Book", permission: "VIEWER", properties: { country: "BR" } };
const RECORDER_BOOK: bkper.Book = { id: "recorder", name: "Recorder Book", permission: "RECORDER" };
const books = new Map([MAIN_BOOK, RECORDER_BOOK].map((book) => [book.id, book]));

const TestHandlers = ApiV1Handlers.pipe(
    Layer.provide(Balances.layer),
    Layer.provide(
        FakeBkperApi({
            getBook: (bookId) => {
                const book = books.get(bookId);
                return book === undefined
                    ? Effect.fail(new BkperRequestError({ status: 401, message: "You are not a collaborator" }))
                    : Effect.succeed(book);
            },
            getBalances: () => Effect.succeed(BALANCES),
        }),
    ),
    Layer.provideMerge(ApiSchemaErrorsLayer),
    Layer.merge(HttpServer.layerServices),
);

const client = HttpApiTest.groups(AppApi, ["v1"]);

describe("ApiV1Handlers", () => {
    it.effect("pings without calling Bkper", () =>
        Effect.gen(function* () {
            const { v1 } = yield* client;
            assert.deepStrictEqual(yield* v1.ping(), { ok: true, source: APP_ID });
        }).pipe(Effect.provide(TestHandlers)),
    );

    it.effect("answers a Book's balances with the Book as Bkper returned it", () =>
        Effect.gen(function* () {
            const { v1 } = yield* client;
            assert.deepStrictEqual(yield* v1.getBookBalances({ params: { bookId: "book-1" } }), {
                book: MAIN_BOOK,
                balances: BALANCES,
            });
        }).pipe(Effect.provide(TestHandlers)),
    );

    it.effect("forbids balances without view permission", () =>
        Effect.gen(function* () {
            const { v1 } = yield* client;
            const error = yield* v1.getBookBalances({ params: { bookId: "recorder" } }).pipe(Effect.flip);
            assert.strictEqual(error._tag, "ApiForbidden");
            assert.deepStrictEqual("error" in error && error.error, {
                code: "403",
                message: "Required Book permission: VIEWER, POSTER, EDITOR, or OWNER. Current: RECORDER.",
            });
        }).pipe(Effect.provide(TestHandlers)),
    );

    it.effect("forwards Bkper's status and message", () =>
        Effect.gen(function* () {
            const { v1 } = yield* client;
            const error = yield* v1.getBookBalances({ params: { bookId: "other" } }).pipe(Effect.flip);
            assert.strictEqual(error._tag, "ApiUnauthorized");
            assert.deepStrictEqual("error" in error && error.error, {
                code: "401",
                message: "You are not a collaborator",
            });
        }).pipe(Effect.provide(TestHandlers)),
    );
});
