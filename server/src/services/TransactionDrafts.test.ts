import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import type { NewTransaction } from "../connectors/BkperApi.ts";
import { FakeBkperApi } from "../connectors/FakeBkperApi.ts";
import { TransactionDrafts } from "./TransactionDrafts.ts";
import { APP_ID } from "../appId.ts";

const SALES: bkper.Account = { id: "from-account", name: "Sales" };
const BANK: bkper.Account = { id: "to-account", name: "Bank" };

const recordingDrafts = () => {
    const created: Array<{ book: bkper.Book; transaction: NewTransaction }> = [];
    const layer = TransactionDrafts.layer.pipe(
        Layer.provide(
            FakeBkperApi({
                createDraft: (book, transaction) => {
                    created.push({ book, transaction });
                    return Effect.succeed({ id: "draft-1" });
                },
            }),
        ),
    );
    return { created, layer };
};

describe("TransactionDrafts", () => {
    it.effect("creates one draft of 20% between the same Accounts on the same date per transaction", () => {
        const { created, layer } = recordingDrafts();
        return Effect.gen(function* () {
            const drafts = yield* TransactionDrafts;
            const book = { id: "book-1", fractionDigits: 2 };

            const draft = yield* drafts.createPercentageDraft({
                book,
                date: "2026-05-27",
                amount: 100,
                description: "Original sale",
                from: SALES,
                to: BANK,
                transactionId: "tx-1",
            });

            assert.deepStrictEqual(draft, {
                description: "20% of Original sale",
                amount: 20,
                formattedAmount: "20.00",
            });
            assert.deepStrictEqual(created, [
                {
                    book,
                    transaction: {
                        date: "2026-05-27",
                        amount: 20,
                        description: "20% of Original sale",
                        from: SALES,
                        to: BANK,
                        remoteId: `${APP_ID}-tx-1`,
                    },
                },
            ]);
        }).pipe(Effect.provide(layer));
    });

    it.effect("reports the draft Bkper already has for the transaction", () =>
        Effect.gen(function* () {
            const drafts = yield* TransactionDrafts;

            const draft = yield* drafts.createPercentageDraft({
                book: { id: "book-1", fractionDigits: 2 },
                date: "2026-05-27",
                amount: 100,
                description: "Original sale",
                from: SALES,
                to: BANK,
                transactionId: "tx-1",
                percentage: 12.5,
            });

            assert.deepStrictEqual(draft, {
                description: "20% of Original sale",
                amount: 20,
                formattedAmount: "20.00",
            });
        }).pipe(
            Effect.provide(
                TransactionDrafts.layer.pipe(
                    Layer.provide(
                        FakeBkperApi({
                            createDraft: () =>
                                Effect.succeed({ id: "draft-1", description: "20% of Original sale", amount: "20" }),
                        }),
                    ),
                ),
            ),
        ),
    );

    it.effect("formats a fractional percentage and the Book's fraction digits", () => {
        const { layer } = recordingDrafts();
        return Effect.gen(function* () {
            const drafts = yield* TransactionDrafts;

            const draft = yield* drafts.createPercentageDraft({
                book: { id: "book-1", fractionDigits: 0 },
                date: "2026-05-27",
                amount: 80,
                description: "Fee",
                from: SALES,
                to: BANK,
                transactionId: "tx-1",
                percentage: 12.5,
            });

            assert.deepStrictEqual(draft, { description: "12.5% of Fee", amount: 10, formattedAmount: "10" });
        }).pipe(Effect.provide(layer));
    });
});
