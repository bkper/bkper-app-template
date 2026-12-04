import { Schema } from "effect";
import { BkperBook } from "my-bkper-app-shared/domain/BkperBook";

/** The part of a Bkper event that every handler needs; each handler decodes the rest of `data` itself. */
export const BkperEvent = Schema.Struct({
    type: Schema.String,
    book: BkperBook,
    agent: Schema.optional(Schema.Unknown),
    data: Schema.optional(Schema.Unknown),
});

export type BkperEvent = typeof BkperEvent.Type;

/** What the app answers Bkper for an event, shown in the Book's activity. */
export interface EventResult {
    readonly result?: string | ReadonlyArray<string> | boolean;
    readonly error?: string;
    readonly warning?: string;
}
