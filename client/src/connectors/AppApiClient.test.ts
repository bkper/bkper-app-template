import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Auth } from "./Auth.ts";
import { AppApiClient } from "./AppApiClient.ts";
import { FailedAuth, FakeAuth } from "./FakeAuth.ts";
import { FakeHttpClient } from "./FakeHttpClient.ts";

const BALANCES = {
    book: { id: "book-1", name: "Main Book" },
    balances: [{ name: "Cash", cumulativeBalanceText: "10.00" }],
};

const withServer = (server: ReturnType<typeof FakeHttpClient>, auth: Layer.Layer<Auth>) =>
    Effect.provide(AppApiClient.layer.pipe(Layer.provide([server.layer, auth])));

describe("AppApiClient", () => {
    it.effect("gets a Book's balances with the access token", () => {
        const server = FakeHttpClient(Response.json(BALANCES));
        return Effect.gen(function* () {
            const api = yield* AppApiClient;

            assert.deepStrictEqual(yield* api.v1.getBookBalances({ params: { bookId: "book-1" } }), BALANCES);
            assert.strictEqual(server.requests[0]?.url, "https://my-app.bkper.app/api/v1/books/book-1/balances");
            assert.strictEqual(server.requests[0]?.headers["authorization"], "Bearer token-1");
        }).pipe(withServer(server, FakeAuth("token-1")));
    });

    it.effect("fails with the API's error for a declared status", () => {
        const server = FakeHttpClient(
            Response.json({ success: false, error: { code: "404", message: "Book not found" } }, { status: 404 }),
        );
        return Effect.gen(function* () {
            const api = yield* AppApiClient;

            const error = yield* Effect.flip(api.v1.getBookBalances({ params: { bookId: "book-1" } }));
            assert.strictEqual(error._tag, "ApiNotFound");
            assert.strictEqual(error.message, "Book not found");
        }).pipe(withServer(server, FakeAuth()));
    });

    it.effect("refreshes the access token once when the API refuses it", () => {
        let token = "expired";
        const auth = Layer.succeed(
            Auth,
            Auth.of({
                accessToken: Effect.sync(() => token),
                refresh: Effect.sync(() => {
                    token = "fresh";
                }),
            }),
        );
        const server = FakeHttpClient(new Response(null, { status: 401 }), Response.json(BALANCES));
        return Effect.gen(function* () {
            const api = yield* AppApiClient;

            assert.deepStrictEqual(yield* api.v1.getBookBalances({ params: { bookId: "book-1" } }), BALANCES);
            assert.deepStrictEqual(
                server.requests.map((request) => request.headers["authorization"]),
                ["Bearer expired", "Bearer fresh"],
            );
        }).pipe(withServer(server, auth));
    });

    it.effect("fails with AuthFailed, sending nothing, when sign-in failed", () => {
        const server = FakeHttpClient();
        return Effect.gen(function* () {
            const api = yield* AppApiClient;

            const error = yield* Effect.flip(api.v1.ping());
            assert.strictEqual(error._tag, "AuthFailed");
            assert.lengthOf(server.requests, 0);
        }).pipe(withServer(server, FailedAuth));
    });
});
