import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { BkperRequestError } from "../connectors/BkperApi.ts";
import { FakeBkperApi } from "../connectors/FakeBkperApi.ts";
import { Balances } from "./Balances.ts";

const BALANCES = [{ name: "Bank", cumulativeBalanceText: "123.45" }];

const withBook = (book: bkper.Book) =>
    Balances.layer.pipe(
        Layer.provide(
            FakeBkperApi({
                getBook: (bookId) => Effect.succeed({ ...book, id: bookId }),
                getBalances: () => Effect.succeed(BALANCES),
            }),
        ),
    );

describe("Balances", () => {
    it.effect.each(["OWNER", "EDITOR", "POSTER", "VIEWER"] as const)("shows balances to a %s", (permission) =>
        Effect.gen(function* () {
            const balances = yield* Balances;
            assert.deepStrictEqual(yield* balances.getBookBalances("book-1"), {
                book: { id: "book-1", permission },
                balances: BALANCES,
            });
        }).pipe(Effect.provide(withBook({ permission }))),
    );

    it.effect.each(["RECORDER", "NONE", undefined] as const)("denies balances to a %s", (permission) =>
        Effect.gen(function* () {
            const balances = yield* Balances;
            const error = yield* balances.getBookBalances("book-1").pipe(Effect.flip);
            assert.strictEqual(error._tag, "BookPermissionDenied");
            assert.strictEqual(
                error.message,
                `Required Book permission: VIEWER, POSTER, EDITOR, or OWNER. Current: ${permission ?? "unavailable"}.`,
            );
        }).pipe(Effect.provide(withBook(permission === undefined ? {} : { permission }))),
    );

    it.effect("fails with Bkper's answer", () =>
        Effect.gen(function* () {
            const balances = yield* Balances;
            const error = yield* balances.getBookBalances("book-1").pipe(Effect.flip);
            assert.deepStrictEqual(error, new BkperRequestError({ status: 404, message: "Book not found" }));
        }).pipe(
            Effect.provide(
                Balances.layer.pipe(
                    Layer.provide(
                        FakeBkperApi({
                            getBook: () =>
                                Effect.fail(new BkperRequestError({ status: 404, message: "Book not found" })),
                        }),
                    ),
                ),
            ),
        ),
    );
});
