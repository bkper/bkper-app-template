import { LoadFailed } from "#domain/LoadFailed";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Query } from "effect/ui";
import { AuthFailed } from "../connectors/Auth.ts";
import { BkperRequestError } from "../connectors/BkperApi.ts";
import { FakeBkperApi } from "../connectors/FakeBkperApi.ts";
import { ListBooks } from "./ListBooks.ts";

const SAFE_MESSAGE = LoadFailed.bkperData().message;

const withBkper = (bkper: Parameters<typeof FakeBkperApi>[0]) =>
    Effect.provide(Layer.mergeAll(ListBooks.layer.pipe(Layer.provide(FakeBkperApi(bkper))), Query.layer()));

describe("ListBooks", () => {
    it.effect("lists the Books the person can open", () =>
        ListBooks.get({}).pipe(
            Effect.map((books) => assert.deepStrictEqual(books, [{ id: "book-1", name: "Main Book" }])),
            withBkper({ listBooks: Effect.succeed([{ id: "book-1", name: "Main Book" }]) }),
        ),
    );

    it.effect("fails with a safe message, never the cause, when sign-in fails", () =>
        Effect.gen(function* () {
            const error = yield* Effect.flip(ListBooks.get({}));
            assert.strictEqual(error.message, SAFE_MESSAGE);
            assert.notInclude(error.message, "secret");
        }).pipe(withBkper({ listBooks: Effect.fail(new AuthFailed({ cause: new Error("secret session detail") })) })),
    );

    it.effect("fails with a safe message when Bkper refuses the request", () =>
        Effect.flip(ListBooks.get({})).pipe(
            Effect.map((error) => assert.strictEqual(error.message, SAFE_MESSAGE)),
            withBkper({ listBooks: Effect.fail(new BkperRequestError({ cause: new Error("Forbidden") })) }),
        ),
    );
});
