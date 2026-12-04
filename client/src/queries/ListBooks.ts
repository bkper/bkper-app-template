import { BookListItem } from "#domain/BookListItem";
import { LoadFailed } from "#domain/LoadFailed";
import { Effect, Schema } from "effect";
import { Query } from "effect/ui";
import { BkperApi } from "../connectors/BkperApi.ts";

export class ListBooks extends Query.Service<ListBooks>()("my-bkper-app-client/queries/ListBooks", {
    success: Schema.Array(BookListItem),
    error: LoadFailed,
    staleTime: "1 minute",
}) {
    static readonly layer = this.toLayer(
        Effect.gen(function* () {
            const bkper = yield* BkperApi;
            return () =>
                bkper.listBooks.pipe(
                    Effect.tapError((error) => Effect.logError("Could not list Books", error)),
                    Effect.mapError(LoadFailed.bkperData),
                );
        }),
    );
}
