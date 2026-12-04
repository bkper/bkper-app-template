import { LoadFailed } from "#domain/LoadFailed";
import { Effect, Schema } from "effect";
import { Query } from "effect/ui";
import { BookBalances } from "my-bkper-app-shared/domain/BookBalances";
import { AppApiClient } from "../connectors/AppApiClient.ts";

const BOOK_UNAVAILABLE = "Could not load this Book. Please try again.";

export class GetBookBalances extends Query.Service<GetBookBalances>()("my-bkper-app-client/queries/GetBookBalances", {
    args: { bookId: Schema.NonEmptyString },
    success: BookBalances,
    error: LoadFailed,
    staleTime: "30 seconds",
}) {
    static readonly layer = this.toLayer(
        Effect.gen(function* () {
            const api = yield* AppApiClient;
            return ({ bookId }) =>
                api.v1.getBookBalances({ params: { bookId } }).pipe(
                    Effect.tapError((error) => Effect.logError("Could not load the Book's balances", error)),
                    Effect.mapError((error) => {
                        switch (error._tag) {
                            // The API's own errors say what went wrong with this Book, such as missing permission.
                            case "ApiBadRequest":
                            case "ApiUnauthorized":
                            case "ApiForbidden":
                            case "ApiNotFound":
                            case "ApiInternalError":
                                return new LoadFailed({ message: error.message });
                            case "AuthFailed":
                                return LoadFailed.bkperData();
                            default:
                                return new LoadFailed({ message: BOOK_UNAVAILABLE });
                        }
                    }),
                );
        }),
    );
}
