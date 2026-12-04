import { Effect, Option } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { TransactionDrafts } from "../services/TransactionDrafts.ts";
import { BkperEvent } from "./BkperEvent.ts";
import type { EventResult } from "./BkperEvent.ts";
import { handleTransactionChecked } from "./TransactionChecked.ts";

const BAD_REQUEST = 400;

const dispatch = (event: BkperEvent) => {
    switch (event.type) {
        case "TRANSACTION_CHECKED":
            return handleTransactionChecked(event);
        default:
            return Effect.succeed<EventResult>({ result: false });
    }
};

const handleEvent = Effect.gen(function* () {
    const event = yield* HttpServerRequest.schemaBodyJson(BkperEvent).pipe(Effect.option);
    if (Option.isNone(event)) {
        return HttpServerResponse.jsonUnsafe({ error: "Invalid event payload" }, { status: BAD_REQUEST });
    }
    const result = yield* dispatch(event.value).pipe(
        Effect.catchTag("BkperRequestError", (error) =>
            Effect.logWarning("Bkper rejected the event's change", error).pipe(
                Effect.as<EventResult>({ error: error.message }),
            ),
        ),
        Effect.catchDefect((defect) =>
            Effect.logError("Unexpected event failure", defect).pipe(
                Effect.as<EventResult>({ error: "An unexpected error occurred" }),
            ),
        ),
    );
    return HttpServerResponse.jsonUnsafe(result);
});

/**
 * `POST /events`: Bkper's webhook. A failure is answered as the event's `error`, which Bkper shows in the Book's
 * activity, so a person can act on it.
 */
export const EventRoutes = HttpRouter.add("POST", "/events", handleEvent).pipe(
    HttpRouter.provideRequest(TransactionDrafts.layer),
);
