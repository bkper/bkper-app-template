import { Cause, Effect } from "effect";
import { HttpRouter, HttpServerRespondable, HttpServerResponse } from "effect/http";
import { ApiInternalError } from "my-bkper-app-shared/api/ApiError";

export const UNEXPECTED_ERROR = { code: "INTERNAL_ERROR", message: "An unexpected error occurred" } as const;

const answersItself = (reason: Cause.Reason<unknown>) => {
    if (Cause.isInterruptReason(reason)) {
        return true;
    }
    const error = Cause.isFailReason(reason) ? reason.error : reason.defect;
    return HttpServerRespondable.isRespondable(error) || HttpServerResponse.isHttpServerResponse(error);
};

/**
 * Answers an unexpected failure of an API route, such as a bug, with the API error body instead of an empty 500,
 * and logs it. Failures that carry their own response, such as the API errors, pass through.
 */
export const ApiInternalErrors = HttpRouter.middleware((httpEffect) =>
    Effect.catchCauseIf(
        httpEffect,
        (cause) => !cause.reasons.some(answersItself),
        (cause) =>
            Effect.logError("Unexpected API failure", cause).pipe(
                Effect.andThen(
                    HttpServerRespondable.toResponse(new ApiInternalError({ success: false, error: UNEXPECTED_ERROR })),
                ),
            ),
    ),
);
