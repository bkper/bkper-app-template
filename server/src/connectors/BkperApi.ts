import { Bkper, BkperError, Book, Transaction } from "bkper-js";
import { Context, Effect, Layer, Schema } from "effect";
import type { BalanceSummary } from "my-bkper-app-shared/domain/BalanceSummary";

/** A request that Bkper answered with an error status. */
export class BkperRequestError extends Schema.TaggedError<BkperRequestError, { readonly brand: unique symbol }>()(
    "BkperRequestError",
    { status: Schema.Int, message: Schema.String },
) {}

export interface NewTransaction {
    readonly date: string;
    readonly amount: number;
    readonly description: string;
    readonly from: bkper.Account;
    readonly to: bkper.Account;
    /** Bkper creates one transaction per remote id in a Book: creating it again returns the existing one. */
    readonly remoteId: string;
}

const UNNAMED_BALANCE_CONTAINER = "Unnamed account";

const isErrorStatus = (status: number) => status >= 400 && status <= 599;

const request = <A>(evaluate: () => Promise<A>): Effect.Effect<A, BkperRequestError> =>
    Effect.tryPromise(evaluate).pipe(
        Effect.catch(({ cause }) =>
            cause instanceof BkperError && isErrorStatus(cause.code)
                ? Effect.fail(new BkperRequestError({ status: cause.code, message: cause.message }))
                : Effect.die(cause),
        ),
    );

/**
 * Bkper's REST API through `bkper-js`. The platform authenticates its requests: the app never reads or forwards the
 * caller's token. A failure without an HTTP error status from Bkper, such as a network error, is a defect.
 */
export class BkperApi extends Context.Service<
    BkperApi,
    {
        readonly getBook: (bookId: string) => Effect.Effect<bkper.Book, BkperRequestError>;
        readonly getBalances: (book: bkper.Book) => Effect.Effect<ReadonlyArray<BalanceSummary>, BkperRequestError>;
        /** Creates a draft for a person to review: it changes no balance, even in a Book that auto-posts. */
        readonly createDraft: (
            book: bkper.Book,
            transaction: NewTransaction,
        ) => Effect.Effect<bkper.Transaction, BkperRequestError>;
    }
>()("my-bkper-app-server/connectors/BkperApi") {
    static readonly layer = Layer.sync(BkperApi, () => {
        const bkper = new Bkper();
        const toBook = (book: bkper.Book) => new Book(book, bkper.getConfig());

        return BkperApi.of({
            getBook: (bookId) => request(() => bkper.getBook(bookId)).pipe(Effect.map((book) => book.json())),
            getBalances: (book) =>
                request(() => toBook(book).getBalancesReport("")).pipe(
                    Effect.map((report) =>
                        report.getBalancesContainers().map((container) => ({
                            name: container.getName() ?? UNNAMED_BALANCE_CONTAINER,
                            cumulativeBalanceText: container.getCumulativeBalanceText(),
                        })),
                    ),
                ),
            createDraft: (book, transaction) =>
                request(() =>
                    new Transaction(toBook(book), { draft: true })
                        .setDate(transaction.date)
                        .setAmount(transaction.amount)
                        .setDescription(transaction.description)
                        .from(transaction.from)
                        .to(transaction.to)
                        .addRemoteId(transaction.remoteId)
                        .create(),
                ).pipe(Effect.map((created) => created.json())),
        });
    });
}
