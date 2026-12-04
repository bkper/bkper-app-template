import { Cause, Option, Schema } from "effect";

/** Data a view shows could not load. Its `message` is safe to show: it never carries the cause. */
export class LoadFailed extends Schema.TaggedError<LoadFailed, { readonly brand: unique symbol }>()("LoadFailed", {
    message: Schema.String,
}) {
    /** Nothing from Bkper could load, such as when sign-in fails. */
    static readonly bkperData = () =>
        new LoadFailed({ message: "Could not load your Bkper data. Please reload and try again." });

    /** The message to show for a failed load, safe even when it failed without a `LoadFailed`. */
    static readonly messageOf = (cause: Cause.Cause<LoadFailed>): string =>
        Option.match(Cause.findErrorOption(cause), {
            onNone: () => LoadFailed.bkperData().message,
            onSome: (error) => error.message,
        });
}
