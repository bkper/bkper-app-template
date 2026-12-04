import type { BookListItem } from "#domain/BookListItem";
import type { UserProfile } from "#domain/UserProfile";
import { Bkper } from "bkper-js";
import { Context, Effect, Layer, Schema } from "effect";
import type { AuthFailed } from "./Auth.ts";
import { Auth } from "./Auth.ts";

/** A request to Bkper failed: Bkper refused it, or it never reached Bkper. */
export class BkperRequestError extends Schema.TaggedError<BkperRequestError, { readonly brand: unique symbol }>()(
    "BkperRequestError",
    { cause: Schema.Defect() },
) {}

const UNTITLED_BOOK_NAME = "Untitled book";
const UNNAMED_USER = "there";

/** Bkper's REST API through `bkper-js`, called from the browser as the signed-in person. */
export class BkperApi extends Context.Service<
    BkperApi,
    {
        readonly getUserProfile: Effect.Effect<UserProfile, AuthFailed | BkperRequestError>;
        readonly listBooks: Effect.Effect<ReadonlyArray<BookListItem>, AuthFailed | BkperRequestError>;
    }
>()("my-bkper-app-client/connectors/BkperApi") {
    static readonly layer = Layer.effect(
        BkperApi,
        Effect.gen(function* () {
            const auth = yield* Auth;
            const run = Effect.runPromiseWith(yield* Effect.context<never>());
            const bkper = new Bkper({
                oauthTokenProvider: () => run(auth.accessToken),
                requestRetryHandler: async (status, _error, attempt) => {
                    if (status === 401 && attempt === 1) {
                        await run(auth.refresh);
                    }
                },
            });
            // Signs in first, so a failed sign-in is an `AuthFailed`, not a failed request.
            const request = <A>(evaluate: () => Promise<A>) =>
                Effect.andThen(
                    auth.accessToken,
                    Effect.tryPromise({ try: evaluate, catch: (cause) => new BkperRequestError({ cause }) }),
                );

            return BkperApi.of({
                getUserProfile: request(() => bkper.getUser()).pipe(
                    Effect.map((user) => ({ displayName: user.getName() || user.getFullName() || UNNAMED_USER })),
                ),
                listBooks: request(() => bkper.getBooks()).pipe(
                    Effect.map((books) =>
                        books.map((book) => ({ id: book.getId(), name: book.getName() ?? UNTITLED_BOOK_NAME })),
                    ),
                ),
            });
        }),
    );
}
