import { Context, Effect, Layer } from "effect";
import { BkperApi } from "../connectors/BkperApi.ts";
import type { BkperRequestError } from "../connectors/BkperApi.ts";

const DEFAULT_PERCENTAGE = 0.2;
const DEFAULT_FRACTION_DIGITS = 2;

export interface PercentageDraftInput {
    readonly book: bkper.Book;
    readonly date: string;
    readonly amount: number;
    readonly description: string;
    readonly from: bkper.Account;
    readonly to: bkper.Account;
    readonly percentage?: number;
}

export interface PercentageDraft {
    readonly description: string;
    readonly amount: number;
    readonly formattedAmount: string;
}

const formatPercentage = (percentage: number): string => {
    const value = percentage * 100;
    return Number.isInteger(value) ? `${value}%` : `${value.toFixed(2).replace(/\.?0+$/, "")}%`;
};

export class TransactionDrafts extends Context.Service<
    TransactionDrafts,
    {
        /**
         * Creates a draft that moves a percentage of the original resources between the same origin and destination
         * Accounts. A draft changes no balance until a person posts it.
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
                const amount = input.amount * percentage;
                const description = `${formatPercentage(percentage)} of ${input.description}`;

                yield* bkper.createTransaction(input.book, {
                    date: input.date,
                    amount,
                    description,
                    from: input.from,
                    to: input.to,
                });

                return {
                    description,
                    amount,
                    formattedAmount: amount.toFixed(input.book.fractionDigits ?? DEFAULT_FRACTION_DIGITS),
                };
            });

            return TransactionDrafts.of({ createPercentageDraft });
        }),
    );
}
