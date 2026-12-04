import { Schema } from "effect";
import { BalanceSummary } from "./BalanceSummary.ts";
import { BkperBook } from "./BkperBook.ts";

export const BookBalances = Schema.Struct({
    book: BkperBook,
    balances: Schema.Array(BalanceSummary),
}).annotate({ identifier: "BookBalancesResponse" });

export type BookBalances = typeof BookBalances.Type;
