import { LoadFailed } from "#domain/LoadFailed";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Query } from "effect/ui";
import { AuthFailed } from "../connectors/Auth.ts";
import { BkperRequestError } from "../connectors/BkperApi.ts";
import { FakeBkperApi } from "../connectors/FakeBkperApi.ts";
import { GetCurrentUser } from "./GetCurrentUser.ts";

const withBkper = (bkper: Parameters<typeof FakeBkperApi>[0]) =>
    Effect.provide(Layer.mergeAll(GetCurrentUser.layer.pipe(Layer.provide(FakeBkperApi(bkper))), Query.layer()));

const SAFE_MESSAGE = LoadFailed.bkperData().message;

describe("GetCurrentUser", () => {
    it.effect("loads the signed-in person's profile", () =>
        GetCurrentUser.get({}).pipe(
            Effect.map((user) => assert.deepStrictEqual(user, { displayName: "Ada" })),
            withBkper({ getUserProfile: Effect.succeed({ displayName: "Ada" }) }),
        ),
    );

    it.effect("fails with a safe message, never the cause, when sign-in fails", () =>
        Effect.gen(function* () {
            const error = yield* Effect.flip(GetCurrentUser.get({}));
            assert.strictEqual(error.message, SAFE_MESSAGE);
            assert.notInclude(error.message, "secret");
        }).pipe(
            withBkper({ getUserProfile: Effect.fail(new AuthFailed({ cause: new Error("secret session detail") })) }),
        ),
    );

    it.effect("fails with a safe message when Bkper refuses the request", () =>
        Effect.flip(GetCurrentUser.get({})).pipe(
            Effect.map((error) => assert.strictEqual(error.message, SAFE_MESSAGE)),
            withBkper({ getUserProfile: Effect.fail(new BkperRequestError({ cause: new Error("Forbidden") })) }),
        ),
    );
});
