import { HttpApiMiddleware } from "effect/http-api";
import { ApiBadRequest, ApiInternalError } from "./ApiError.ts";

/**
 * Answers HttpApi's own failures in the shared error body: a request that does not decode as a 400, a response that
 * does not encode as a 500. The server provides it with `HttpApiMiddleware.layerSchemaErrorTransform`.
 */
export class ApiSchemaErrors extends HttpApiMiddleware.Service<ApiSchemaErrors>()(
    "my-bkper-app-shared/api/ApiSchemaErrors",
    {
        error: [ApiBadRequest, ApiInternalError],
    },
) {}
