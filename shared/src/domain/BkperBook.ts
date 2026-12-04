import { Predicate, Schema, SchemaTransformation } from "effect";

const BookJson = Schema.Record(Schema.String, Schema.Json).annotate({
    identifier: "Book",
    "x-typescript-type": "bkper.Book",
});

/** A Book as Bkper's API returns it, typed by `@bkper/bkper-api-types` and passed through without re-validation. */
export const BkperBook = Schema.declare((input: unknown): input is bkper.Book => Predicate.isObject(input), {
    identifier: "Book",
    toCodecJson: () =>
        Schema.link<bkper.Book>()(
            BookJson,
            SchemaTransformation.passthrough<bkper.Book, typeof BookJson.Type>({ strict: false }),
        ),
});
