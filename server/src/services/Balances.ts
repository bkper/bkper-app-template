import { Context, Effect, Layer, Schema } from "effect";
import type { BookBalances } from "my-bkper-app-shared/domain/BookBalances";
import { BkperApi } from "../connectors/BkperApi.ts";
import type { BkperRequestError } from "../connectors/BkperApi.ts";

const VIEW_PERMISSIONS: ReadonlySet<bkper.Book["permission"]> = new Set(["VIEWER", "POSTER", "EDITOR", "OWNER"]);

/** The user's permission on a Book does not let them see its balances. */
export class BookPermissionDenied extends Schema.TaggedError<BookPermissionDenied, { readonly brand: unique symbol }>()(
    "BookPermissionDenied",
    { permission: Schema.optional(Schema.String) },
) {
    override get message() {
        return `Required Book permission: VIEWER, POSTER, EDITOR, or OWNER. Current: ${this.permission ?? "unavailable"}.`;
    }
}

export class Balances extends Context.Service<
    Balances,
    {
        readonly getBookBalances: (
            bookId: string,
        ) => Effect.Effect<BookBalances, BkperRequestError | BookPermissionDenied>;
    }
>()("my-bkper-app-server/services/Balances") {
    static readonly layer = Layer.effect(
        Balances,
        Effect.gen(function* () {
            const bkper = yield* BkperApi;

            const getBookBalances = Effect.fn("Balances.getBookBalances")(function* (bookId: string) {
                const book = yield* bkper.getBook(bookId);
                if (!VIEW_PERMISSIONS.has(book.permission)) {
                    return yield* new BookPermissionDenied({ permission: book.permission });
                }
                return { book, balances: yield* bkper.getBalances(book) };
            });

            return Balances.of({ getBookBalances });
        }),
    );
}
