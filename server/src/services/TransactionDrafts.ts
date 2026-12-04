import { Context, Effect, Layer } from "effect";
import { APP_ID } from "../appId.ts";
import { BkperApi } from "../connectors/BkperApi.ts";
import type { BkperRequestError } from "../connectors/BkperApi.ts";

const DEFAULT_PERCENTAGE = 20;
const DEFAULT_FRACTION_DIGITS = 2;

export interface PercentageDraftInput {
    readonly book: bkper.Book;
    readonly date: string;
    readonly amount: number;
    readonly description: string;
    readonly from: bkper.Account;
    readonly to: bkper.Account;
    /** The transaction the draft answers: it gets at most one draft. */
    readonly transactionId: string;
    /** A percent, such as 12.5 for 12.5%; 20 when undefined. */
    readonly percentage?: number | undefined;
}

export interface PercentageDraft {
    readonly description: string;
    readonly amount: number;
    readonly formattedAmount: string;
}

const formatPercentage = (percentage: number): string =>
    Number.isInteger(percentage) ? `${percentage}%` : `${percentage.toFixed(2).replace(/\.?0+$/, "")}%`;

// Bkper strips `:` from remote ids, so the id joins its parts with `-`.
const draftRemoteId = (transactionId: string) => `${APP_ID}-${transactionId}`;

export class TransactionDrafts extends Context.Service<
    TransactionDrafts,
    {
        /**
         * Creates a draft that moves a percentage of the original resources between the same origin and destination
         * Accounts. A draft changes no balance until a person posts it. A transaction gets one draft: asking again
         * returns the draft Bkper already has, unless it was trashed.
         */
        readonly createPercentageDraft: (
            input: PercentageDraftInput,
        ) => Effect.Effect<PercentageDraft, BkperRequestError>;
    }
>()("my-bkper-app-server/services/TransactionDrafts") {
    static readonly layer = Layer.effect(
        TransactionDrafts,
        Effect.gen(function* () {
            const bkper = yield* BkperApi;

            const createPercentageDraft = Effect.fn("TransactionDrafts.createPercentageDraft")(function* (
                input: PercentageDraftInput,
            ) {
                const percentage = input.percentage ?? DEFAULT_PERCENTAGE;
                const amount = (input.amount * percentage) / 100;
                const description = `${formatPercentage(percentage)} of ${input.description}`;

                const created = yield* bkper.createDraft(input.book, {
                    date: input.date,
                    amount,
                    description,
                    from: input.from,
                    to: input.to,
                    remoteId: draftRemoteId(input.transactionId),
                });

                const draftAmount = created.amount === undefined ? amount : Number(created.amount);
                return {
                    description: created.description ?? description,
                    amount: draftAmount,
                    formattedAmount: draftAmount.toFixed(input.book.fractionDigits ?? DEFAULT_FRACTION_DIGITS),
                };
            });

            return TransactionDrafts.of({ createPercentageDraft });
        }),
    );
}
