import { afterEach, assert, describe, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { vi } from "vitest";
import { BkperApi, BkperRequestError } from "./BkperApi.ts";

const requests: Array<Request> = [];

const answer = (status: number, body: unknown) =>
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
        requests.push(new Request(input, init));
        return Response.json(body, { status });
    });

afterEach(() => {
    vi.restoreAllMocks();
    requests.length = 0;
});

const BOOK: bkper.Book = {
    id: "book-1",
    name: "Main Book",
    fractionDigits: 2,
    decimalSeparator: "DOT",
    autoPost: true,
};

describe("BkperApi", () => {
    it.effect("gets a Book as Bkper returns it", () =>
        Effect.gen(function* () {
            answer(200, BOOK);
            const bkper = yield* BkperApi;

            assert.deepStrictEqual(yield* bkper.getBook("book-1"), BOOK);
            assert.isTrue(requests[0]?.url.startsWith("https://api.bkper.app/v5/books/book-1"));
        }).pipe(Effect.provide(BkperApi.layer)),
    );

    it.effect("summarizes balances with the Book's number format", () =>
        Effect.gen(function* () {
            answer(200, {
                accountBalances: [{ name: "Bank", cumulativeBalance: "1234.5" }, { cumulativeBalance: "-1234.5" }],
            });
            const bkper = yield* BkperApi;

            assert.deepStrictEqual(yield* bkper.getBalances(BOOK), [
                { name: "Bank", cumulativeBalanceText: "1234.50" },
                { name: "Unnamed account", cumulativeBalanceText: "-1234.50" },
            ]);
        }).pipe(Effect.provide(BkperApi.layer)),
    );

    it.effect("creates a draft with its remote id, even in a Book that auto-posts, without forwarding a token", () =>
        Effect.gen(function* () {
            answer(200, { id: "draft-1" });
            const bkper = yield* BkperApi;

            yield* bkper.createDraft(BOOK, {
                date: "2026-05-27",
                amount: 20,
                description: "20% of Original sale",
                from: { id: "from-account", name: "Sales" },
                to: { id: "to-account", name: "Bank" },
                remoteId: "my-app-tx-1",
            });

            const [request] = requests;
            assert.isTrue(request?.url.startsWith("https://api.bkper.app/v5/books/book-1/transactions"));
            assert.strictEqual(request?.method, "POST");
            assert.isNull(request?.headers.get("authorization") ?? null);
            assert.isNull(request?.headers.get("bkper-oauth-token") ?? null);
            const payload: unknown = yield* Effect.promise(() => request?.clone().json() ?? Promise.resolve(null));
            assert.deepInclude(payload, {
                draft: true,
                date: "2026-05-27",
                amount: "20",
                description: "20% of Original sale",
                creditAccount: { id: "from-account", name: "Sales" },
                debitAccount: { id: "to-account", name: "Bank" },
                remoteIds: ["my-app-tx-1"],
            });
        }).pipe(Effect.provide(BkperApi.layer)),
    );

    it.effect("fails with the status and message Bkper answered", () =>
        Effect.gen(function* () {
            answer(404, { error: { code: 404, message: "Book NOT found! ID: book-1" } });
            const bkper = yield* BkperApi;

            const error = yield* bkper.getBook("book-1").pipe(Effect.flip);
            assert.deepStrictEqual(
                error,
                new BkperRequestError({ status: 404, message: "Book NOT found! ID: book-1" }),
            );
        }).pipe(Effect.provide(BkperApi.layer)),
    );

    it.effect("dies when Bkper did not answer with an error status", () =>
        Effect.gen(function* () {
            vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Sensitive internal details"));
            const bkper = yield* BkperApi;

            const exit = yield* bkper.getBook("book-1").pipe(Effect.exit);
            assert.isTrue(Exit.hasDies(exit));
        }).pipe(Effect.provide(BkperApi.layer)),
    );
});
