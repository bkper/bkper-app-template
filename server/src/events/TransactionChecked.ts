import { Effect, Option, Predicate, Schema } from "effect";
import { APP_ID } from "../appId.ts";
import { TransactionDrafts } from "../services/TransactionDrafts.ts";
import type { BkperEvent, EventResult } from "./BkperEvent.ts";

const BkperAccount = Schema.declare((input: unknown): input is bkper.Account => Predicate.isObject(input));

const OwnAgent = Schema.Struct({ id: Schema.Literal(APP_ID) });

const CheckedTransaction = Schema.Struct({
    object: Schema.Struct({
        transaction: Schema.Struct({
            posted: Schema.Literal(true),
            amount: Schema.FiniteFromString.check(Schema.makeFilter((amount) => amount !== 0)),
            description: Schema.optional(Schema.String),
            date: Schema.NonEmptyString,
            creditAccount: BkperAccount,
            debitAccount: BkperAccount,
        }),
    }),
});

const decodeCheckedTransaction = Schema.decodeUnknownOption(CheckedTransaction);

const SKIPPED: EventResult = { result: false };

/**
 * Answers a checked transaction with a draft of 20% of it, from the same source Account to the same destination
 * Account on the same date. Skips the app's own changes and transactions that are not posted or lack a nonzero
 * amount, a date or either Account.
 */
export const handleTransactionChecked = Effect.fn("handleTransactionChecked")(function* (event: BkperEvent) {
    if (Schema.is(OwnAgent)(event.agent)) {
        return SKIPPED;
    }
    const checked = decodeCheckedTransaction(event.data);
    if (Option.isNone(checked)) {
        return SKIPPED;
    }
    const { transaction } = checked.value.object;
    const drafts = yield* TransactionDrafts;
    const draft = yield* drafts.createPercentageDraft({
        book: event.book,
        date: transaction.date,
        amount: transaction.amount,
        description: transaction.description || "transaction",
        from: transaction.creditAccount,
        to: transaction.debitAccount,
    });
    return { result: `Created draft: ${draft.description} - ${draft.formattedAmount}` } satisfies EventResult;
});
