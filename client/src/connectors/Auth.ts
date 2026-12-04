import type { BkperAuthConfig } from "@bkper/web-auth";
import { BkperAuth } from "@bkper/web-auth";
import { Context, Effect, Layer, Schema } from "effect";

/** Signing in to Bkper failed, as when the session could not be refreshed. */
export class AuthFailed extends Schema.TaggedError<AuthFailed, { readonly brand: unique symbol }>()("AuthFailed", {
    cause: Schema.Defect(),
}) {}

const isLocalDevelopmentHost = (origin: string) => {
    const { hostname } = new URL(origin);
    return hostname === "localhost" || hostname === "127.0.0.1";
};

/**
 * The signed-in person's Bkper session, through `@bkper/web-auth`. When nobody is signed in, `accessToken` starts the
 * sign-in and never completes: the page goes to Bkper's sign-in, or the Book around the app signs in and reloads it.
 */
export class Auth extends Context.Service<
    Auth,
    {
        readonly accessToken: Effect.Effect<string, AuthFailed>;
        /** Gets a new access token, as after Bkper refused the current one. */
        readonly refresh: Effect.Effect<void, AuthFailed>;
    }
>()("my-bkper-app-client/connectors/Auth") {
    static readonly layer = Layer.effect(
        Auth,
        Effect.gen(function* () {
            let failure: AuthFailed | undefined;
            const page = window.location.origin;
            const config: BkperAuthConfig = {
                onError: (cause) => {
                    failure = new AuthFailed({ cause });
                },
                onTokenRefresh: () => {
                    failure = undefined;
                },
            };
            if (isLocalDevelopmentHost(page)) {
                // The dev server answers sign-in locally with the developer's CLI credentials.
                config.baseUrl = page;
            }
            const client = new BkperAuth(config);
            const signIn = yield* Effect.cached(Effect.promise(() => client.init()));
            const login = yield* Effect.cached(Effect.sync(() => client.login()));

            const accessToken = Effect.gen(function* () {
                yield* signIn;
                const token = client.getAccessToken();
                if (token !== undefined) {
                    return token;
                }
                if (failure !== undefined) {
                    return yield* failure;
                }
                yield* login;
                return yield* Effect.never;
            });
            const refresh = Effect.tryPromise({
                try: () => client.refresh(),
                catch: (cause) => new AuthFailed({ cause }),
            });

            return Auth.of({ accessToken, refresh });
        }),
    );
}
