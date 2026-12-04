import { Effect, Option, Predicate, Schema } from "effect";
import { APP_ID } from "../appId.ts";
import { TransactionDrafts } from "../services/TransactionDrafts.ts";
import type { BkperEvent, EventResult } from "./BkperEvent.ts";

const BkperAccount = Schema.declare((input: unknown): input is bkper.Account => Predicate.isObject(input));

const OwnAgent = Schema.Struct({ id: Schema.Literal(APP_ID) });

const CheckedTransaction = Schema.Struct({
    object: Schema.Struct({
        transaction: Schema.Struct({
            id: Schema.NonEmptyString,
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

const DRAFT_PERCENTAGE_PROPERTY = "draft_percentage";

const DraftPercentage = Schema.FiniteFromString.check(
    Schema.isBetween({ minimum: 0, exclusiveMinimum: true, maximum: 100 }),
);

const decodeDraftPercentage = Schema.decodeUnknownOption(DraftPercentage);

const SKIPPED: EventResult = { result: false };

const INVALID_DRAFT_PERCENTAGE: EventResult = {
    error: `${DRAFT_PERCENTAGE_PROPERTY} must be a number above 0 and up to 100, such as 20 or 12.5`,
};

/**
 * Answers a checked transaction with a draft of the Book's `draft_percentage` of it, 20% when blank, from the same
 * source Account to the same destination Account on the same date. Skips the app's own changes and transactions that
 * are not posted or lack an id, a nonzero amount, a date or either Account.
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
    const setting = event.book.properties?.[DRAFT_PERCENTAGE_PROPERTY]?.trim();
    const percentage = setting ? decodeDraftPercentage(setting) : Option.some(undefined);
    if (Option.isNone(percentage)) {
        return INVALID_DRAFT_PERCENTAGE;
    }
    const drafts = yield* TransactionDrafts;
    const draft = yield* drafts.createPercentageDraft({
        book: event.book,
        date: transaction.date,
        amount: transaction.amount,
        description: transaction.description || "transaction",
        from: transaction.creditAccount,
        to: transaction.debitAccount,
        transactionId: transaction.id,
        percentage: percentage.value,
    });
    return { result: `Draft: ${draft.description} - ${draft.formattedAmount}` } satisfies EventResult;
});
