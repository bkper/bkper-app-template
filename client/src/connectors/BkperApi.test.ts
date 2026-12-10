import { afterEach, assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { Auth } from "./Auth.ts";
import { BkperApi } from "./BkperApi.ts";
import { FailedAuth, FakeAuth } from "./FakeAuth.ts";

const requests: Array<Request> = [];

const answer = (...responses: Array<Response>) =>
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
        requests.push(new Request(input, init));
        return responses.shift() ?? new Response(null, { status: 500 });
    });

afterEach(() => {
    vi.restoreAllMocks();
    requests.length = 0;
});

const withAuth = (auth: Layer.Layer<Auth>) => Effect.provide(BkperApi.layer.pipe(Layer.provide(auth)));

describe("BkperApi", () => {
    // The browser only reads what the signed-in person can already see. Every write and every app behavior goes
    // through the app API, so scripts and agents can do it too.
    it.effect("only reads from Bkper", () =>
        Effect.gen(function* () {
            const bkper = yield* BkperApi;

            for (const operation of Object.keys(bkper)) {
                assert.match(operation, /^(get|list)[A-Z]/, `${operation} must be a read: add writes to the app API`);
            }
        }).pipe(withAuth(FakeAuth())),
    );

    it.effect("gets the signed-in person's profile with their access token", () =>
        Effect.gen(function* () {
            answer(Response.json({ name: "Ada", fullName: "Ada Lovelace" }));
            const bkper = yield* BkperApi;

            assert.deepStrictEqual(yield* bkper.getUserProfile, { displayName: "Ada" });
            assert.isTrue(requests[0]?.url.startsWith("https://api.bkper.app/v5/user"));
            assert.strictEqual(requests[0]?.headers.get("Authorization"), "Bearer token-1");
        }).pipe(withAuth(FakeAuth("token-1"))),
    );

    it.effect("greets someone without a name as 'there'", () =>
        Effect.gen(function* () {
            answer(Response.json({ fullName: "Ada Lovelace" }), Response.json({}));
            const bkper = yield* BkperApi;

            assert.deepStrictEqual(yield* bkper.getUserProfile, { displayName: "Ada Lovelace" });
            assert.deepStrictEqual(yield* bkper.getUserProfile, { displayName: "there" });
        }).pipe(withAuth(FakeAuth())),
    );

    it.effect("lists the Books the person can open", () =>
        Effect.gen(function* () {
            answer(Response.json({ items: [{ id: "book-1", name: "Main Book" }, { id: "book-2" }] }));
            const bkper = yield* BkperApi;

            assert.deepStrictEqual(yield* bkper.listBooks, [
                { id: "book-1", name: "Main Book" },
                { id: "book-2", name: "Untitled book" },
            ]);
        }).pipe(withAuth(FakeAuth())),
    );

    it.effect("refreshes the access token once when Bkper refuses it", () => {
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
        return Effect.gen(function* () {
            answer(new Response(null, { status: 401 }), Response.json({ name: "Ada" }));
            const bkper = yield* BkperApi;

            assert.deepStrictEqual(yield* bkper.getUserProfile, { displayName: "Ada" });
            assert.deepStrictEqual(
                requests.map((request) => request.headers.get("Authorization")),
                ["Bearer expired", "Bearer fresh"],
            );
        }).pipe(withAuth(auth));
    });

    it.effect("fails with a BkperRequestError when Bkper refuses the request", () =>
        Effect.gen(function* () {
            answer(new Response(null, { status: 404 }));
            const bkper = yield* BkperApi;

            const error = yield* Effect.flip(bkper.listBooks);
            assert.strictEqual(error._tag, "BkperRequestError");
        }).pipe(withAuth(FakeAuth())),
    );

    it.effect("fails with AuthFailed, sending nothing, when sign-in failed", () =>
        Effect.gen(function* () {
            answer();
            const bkper = yield* BkperApi;

            const error = yield* Effect.flip(bkper.getUserProfile);
            assert.strictEqual(error._tag, "AuthFailed");
            assert.lengthOf(requests, 0);
        }).pipe(withAuth(FailedAuth)),
    );
});
