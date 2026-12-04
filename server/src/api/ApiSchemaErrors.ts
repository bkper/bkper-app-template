import { Effect, SchemaIssue } from "effect";
import type { Layer } from "effect";
import { HttpApiMiddleware } from "effect/http-api";
import { ApiBadRequest, ApiInternalError } from "my-bkper-app-shared/api/ApiError";
import { ApiSchemaErrors } from "my-bkper-app-shared/api/ApiSchemaErrors";

const formatIssue = SchemaIssue.makeFormatterStandardSchemaV1();

/** A request that does not decode is the caller's mistake (400); a response that does not encode is ours (500). */
export const ApiSchemaErrorsLayer: Layer.Layer<ApiSchemaErrors> = HttpApiMiddleware.layerSchemaErrorTransform(
    ApiSchemaErrors,
    (error) =>
        error.kind === "Body" || error.kind === "ResponseHeaders"
            ? Effect.logError("API response does not match its schema", error.cause).pipe(
                  Effect.andThen(
                      Effect.fail(
                          new ApiInternalError({
                              success: false,
                              error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" },
                          }),
                      ),
                  ),
              )
            : Effect.fail(
                  new ApiBadRequest({
                      success: false,
                      error: {
                          code: "INVALID_REQUEST",
                          message: formatIssue(error.cause.issue).issues[0]?.message ?? "Invalid request",
                      },
                  }),
              ),
);
