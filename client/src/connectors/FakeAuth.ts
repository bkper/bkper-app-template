import { Effect, Layer } from "effect";
import { Auth, AuthFailed } from "./Auth.ts";

/** An `Auth` for tests, signed in with `token`. */
export const FakeAuth = (token = "token-1"): Layer.Layer<Auth> =>
    Layer.succeed(Auth, Auth.of({ accessToken: Effect.succeed(token), refresh: Effect.void }));

/** An `Auth` for tests whose sign-in failed. */
export const FailedAuth: Layer.Layer<Auth> = Layer.succeed(
    Auth,
    Auth.of({
        accessToken: Effect.fail(new AuthFailed({ cause: new Error("Sign-in failed") })),
        refresh: Effect.fail(new AuthFailed({ cause: new Error("Sign-in failed") })),
    }),
);
