import { Schema } from "effect";

/** A Book the signed-in person can open. */
export const BookListItem = Schema.Struct({ id: Schema.NonEmptyString, name: Schema.String });

export type BookListItem = typeof BookListItem.Type;
