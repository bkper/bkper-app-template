import { LoadFailed } from "#domain/LoadFailed";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Query } from "effect/ui";
import type { Auth } from "../connectors/Auth.ts";
import { AppApiClient } from "../connectors/AppApiClient.ts";
import { FailedAuth, FakeAuth } from "../connectors/FakeAuth.ts";
import { FakeHttpClient } from "../connectors/FakeHttpClient.ts";
import { GetBookBalances } from "./GetBookBalances.ts";

const BALANCES = {
    book: { id: "book-1", name: "Main Book" },
    balances: [{ name: "Cash", cumulativeBalanceText: "10.00" }],
};

const apiError = (status: number, message: string) =>
    Response.json({ success: false, error: { code: String(status), message } }, { status });

const withApi = (responses: Array<Response>, auth: Layer.Layer<Auth> = FakeAuth()) =>
    Effect.provide(
        Layer.mergeAll(
            GetBookBalances.layer.pipe(
                Layer.provide(AppApiClient.layer),
                Layer.provide([FakeHttpClient(...responses).layer, auth]),
            ),
            Query.layer(),
        ),
    );

const failure = (bookId: string) =>
    Effect.flip(GetBookBalances.get({ bookId })).pipe(Effect.map((error) => error.message));

describe("GetBookBalances", () => {
    it.effect("loads the Book's balances from the app API", () =>
        GetBookBalances.get({ bookId: "book-1" }).pipe(
            Effect.map((balances) => assert.deepStrictEqual(balances, BALANCES)),
            withApi([Response.json(BALANCES)]),
        ),
    );

    it.effect("fails with the API's message when the API answers with a declared error", () =>
        Effect.gen(function* () {
            assert.strictEqual(yield* failure("book-1"), "Book NOT found! ID: book-1");
            assert.strictEqual(yield* failure("book-2"), "No permission");
        }).pipe(withApi([apiError(404, "Book NOT found! ID: book-1"), apiError(403, "No permission")])),
    );

    it.effect("fails with a generic message for a status the API does not declare", () =>
        failure("book-1").pipe(
            Effect.map((message) => assert.strictEqual(message, "Could not load this Book. Please try again.")),
            withApi([apiError(429, "Too many requests")]),
        ),
    );

    it.effect("fails with a safe message, never the cause, when sign-in fails", () =>
        failure("book-1").pipe(
            Effect.map((message) => assert.strictEqual(message, LoadFailed.bkperData().message)),
            withApi([], FailedAuth),
        ),
    );
});
