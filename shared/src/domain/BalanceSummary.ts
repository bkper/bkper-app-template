import { Schema } from "effect";

export const BalanceSummary = Schema.Struct({
    name: Schema.String.annotate({ examples: ["Cash"] }),
    cumulativeBalanceText: Schema.String.annotate({ examples: ["1,234.56"] }),
}).annotate({ identifier: "BalanceSummary" });

export type BalanceSummary = typeof BalanceSummary.Type;
