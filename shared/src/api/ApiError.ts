import { Effect, Schema } from "effect";
import { HttpServerRespondable, HttpServerResponse } from "effect/http";

/** The body of every API error response, whatever its status. */
export const ErrorResponse = Schema.Struct({
    success: Schema.Literal(false),
    error: Schema.Struct({
        code: Schema.NonEmptyString.annotate({ examples: ["INTERNAL_ERROR"] }),
        message: Schema.String.annotate({ examples: ["An unexpected error occurred"] }),
    }),
}).annotate({ identifier: "ErrorResponse" });

export type ErrorResponse = typeof ErrorResponse.Type;

export type ErrorDetail = ErrorResponse["error"];

const respond = (status: number, { error }: ErrorResponse) =>
    Effect.succeed(HttpServerResponse.jsonUnsafe({ success: false, error }, { status }));

// Each status is its own class because HttpApi encodes and decodes an error by its class: the body alone cannot tell
// the statuses apart. `_tag` and `message` live on the instance, outside the body. Every class also answers by itself, so an error
// that an endpoint does not declare, or that a plain route raises, still gets its status and the shared body.

export class ApiBadRequest extends Schema.Error<ApiBadRequest, { readonly brand: unique symbol }>("ApiBadRequest")(
    ErrorResponse,
    { httpApiStatus: 400, description: "Invalid request" },
) {
    readonly _tag = "ApiBadRequest";
    override get message() {
        return this.error.message;
    }
    [HttpServerRespondable.symbol]() {
        return respond(400, this);
    }
}

export class ApiUnauthorized extends Schema.Error<ApiUnauthorized, { readonly brand: unique symbol }>(
    "ApiUnauthorized",
)(ErrorResponse, { httpApiStatus: 401, description: "Authentication failed" }) {
    readonly _tag = "ApiUnauthorized";
    override get message() {
        return this.error.message;
    }
    [HttpServerRespondable.symbol]() {
        return respond(401, this);
    }
}

export class ApiForbidden extends Schema.Error<ApiForbidden, { readonly brand: unique symbol }>("ApiForbidden")(
    ErrorResponse,
    { httpApiStatus: 403, description: "Permission denied" },
) {
    readonly _tag = "ApiForbidden";
    override get message() {
        return this.error.message;
    }
    [HttpServerRespondable.symbol]() {
        return respond(403, this);
    }
}

export class ApiNotFound extends Schema.Error<ApiNotFound, { readonly brand: unique symbol }>("ApiNotFound")(
    ErrorResponse,
    { httpApiStatus: 404, description: "Not found" },
) {
    readonly _tag = "ApiNotFound";
    override get message() {
        return this.error.message;
    }
    [HttpServerRespondable.symbol]() {
        return respond(404, this);
    }
}

export class ApiInternalError extends Schema.Error<ApiInternalError, { readonly brand: unique symbol }>(
    "ApiInternalError",
)(ErrorResponse, { httpApiStatus: 500, description: "Unexpected API error" }) {
    readonly _tag = "ApiInternalError";
    override get message() {
        return this.error.message;
    }
    [HttpServerRespondable.symbol]() {
        return respond(500, this);
    }
}

/**
 * An error with a status that no endpoint declares, such as Bkper's 429 or 503. It is a defect, which the server still
 * answers with its status and the shared body; clients built from the API see an undeclared status.
 */
export class ApiStatusError extends Schema.TaggedError<ApiStatusError, { readonly brand: unique symbol }>()(
    "ApiStatusError",
    {
        status: Schema.Int.check(Schema.isBetween({ minimum: 400, maximum: 599 })),
        ...ErrorResponse.fields,
    },
) {
    override get message() {
        return this.error.message;
    }
    [HttpServerRespondable.symbol]() {
        return respond(this.status, this);
    }
}

/** The errors that endpoints declare. */
export type ApiError = ApiBadRequest | ApiUnauthorized | ApiForbidden | ApiNotFound | ApiInternalError;

const isErrorStatus = (status: number) => Number.isInteger(status) && status >= 400 && status <= 599;

/**
 * Fails with the error declared for a status, such as one Bkper answered. Another HTTP error status dies with an
 * `ApiStatusError`; a status that is not an HTTP error status fails as a 500.
 */
export const failWithStatus = (status: number, error: ErrorDetail): Effect.Effect<never, ApiError> => {
    const body = { success: false, error } as const;
    switch (status) {
        case 400:
            return Effect.fail(new ApiBadRequest(body));
        case 401:
            return Effect.fail(new ApiUnauthorized(body));
        case 403:
            return Effect.fail(new ApiForbidden(body));
        case 404:
            return Effect.fail(new ApiNotFound(body));
        default:
            return isErrorStatus(status) && status !== 500
                ? Effect.die(new ApiStatusError({ status, ...body }))
                : Effect.fail(new ApiInternalError(body));
    }
};
