// @vitest-environment happy-dom
import { BkperAuth } from "@bkper/web-auth";
import { afterEach, assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { vi } from "vitest";
import { Auth } from "./Auth.ts";

const refreshes: Array<Request> = [];

const answerRefresh = (...responses: Array<Response>) =>
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
        refreshes.push(new Request(input, init));
        return responses.shift() ?? new Response(null, { status: 500 });
    });

const signedIn = (accessToken: string) => Response.json({ accessToken });

afterEach(() => {
    vi.restoreAllMocks();
    refreshes.length = 0;
});

describe("Auth", () => {
    it.effect("signs in once and gives the session's access token", () =>
        Effect.gen(function* () {
            answerRefresh(signedIn("token-1"));
            const auth = yield* Auth;

            assert.strictEqual(yield* auth.accessToken, "token-1");
            assert.strictEqual(yield* auth.accessToken, "token-1");
            assert.lengthOf(refreshes, 1);
            assert.strictEqual(refreshes[0]?.url, `${window.location.origin}/auth/refresh`);
        }).pipe(Effect.provide(Auth.layer)),
    );

    it.live("starts the sign-in once and waits when nobody is signed in", () =>
        Effect.gen(function* () {
            answerRefresh(new Response(null, { status: 401 }));
            const login = vi.spyOn(BkperAuth.prototype, "login").mockImplementation(() => undefined);
            const auth = yield* Auth;

            const waiting = Effect.timeoutOption(auth.accessToken, "50 millis");
            const tokens = yield* Effect.all([waiting, waiting], { concurrency: "unbounded" });

            assert.deepStrictEqual(tokens, [Option.none(), Option.none()]);
            assert.strictEqual(login.mock.calls.length, 1);
        }).pipe(Effect.provide(Auth.layer)),
    );

    it.effect("fails when the session cannot be restored", () =>
        Effect.gen(function* () {
            answerRefresh(new Response(null, { status: 500, statusText: "Server Error" }));
            const auth = yield* Auth;

            const error = yield* Effect.flip(auth.accessToken);
            assert.strictEqual(error._tag, "AuthFailed");
        }).pipe(Effect.provide(Auth.layer)),
    );

    it.effect("refreshes the access token", () =>
        Effect.gen(function* () {
            answerRefresh(signedIn("token-1"), signedIn("token-2"));
            const auth = yield* Auth;

            assert.strictEqual(yield* auth.accessToken, "token-1");
            yield* auth.refresh;
            assert.strictEqual(yield* auth.accessToken, "token-2");
        }).pipe(Effect.provide(Auth.layer)),
    );

    it.effect("fails a refresh that Bkper refuses", () =>
        Effect.gen(function* () {
            answerRefresh(signedIn("token-1"), new Response(null, { status: 500 }));
            const auth = yield* Auth;

            yield* auth.accessToken;
            const error = yield* Effect.flip(auth.refresh);
            assert.strictEqual(error._tag, "AuthFailed");
        }).pipe(Effect.provide(Auth.layer)),
    );
});
