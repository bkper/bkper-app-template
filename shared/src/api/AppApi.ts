import { Predicate, Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";
import { BookBalances } from "../domain/BookBalances.ts";
import { ApiForbidden, ApiInternalError, ApiNotFound, ApiUnauthorized } from "./ApiError.ts";
import { ApiSchemaErrors } from "./ApiSchemaErrors.ts";

export const PingResponse = Schema.Struct({
    ok: Schema.Boolean,
    source: Schema.String.annotate({ description: "The app's id" }),
}).annotate({ identifier: "PingResponse" });

export type PingResponse = typeof PingResponse.Type;

const DEFAULT_ERROR_RESPONSE = {
    description: "Bkper API error with another status",
    content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
};

// Effect's OpenAPI model has no `default` response, so it is added to the generated operation.
const withDefaultErrorResponse: OpenApi.Transform["Service"] = (operation) => {
    const responses: unknown = operation["responses"];
    return {
        ...operation,
        responses: { ...(Predicate.isObject(responses) ? responses : undefined), default: DEFAULT_ERROR_RESPONSE },
    };
};

export class ApiV1 extends HttpApiGroup.make("v1")
    .add(
        HttpApiEndpoint.get("ping", "/ping", { success: PingResponse }).annotate(OpenApi.Summary, "Ping app API"),
        HttpApiEndpoint.get("getBookBalances", "/books/:bookId/balances", {
            params: {
                bookId: Schema.NonEmptyString.annotate({ description: "Bkper book ID", examples: ["book_123"] }),
            },
            success: BookBalances,
            error: [ApiUnauthorized, ApiForbidden, ApiNotFound, ApiInternalError],
        })
            .annotate(OpenApi.Summary, "Get book account balances")
            .annotate(OpenApi.Transform, withDefaultErrorResponse),
    )
    .prefix("/api/v1")
    .annotate(OpenApi.Title, "API") {}

export class AppApi extends HttpApi.make("app")
    .add(ApiV1)
    .middleware(ApiSchemaErrors)
    .annotateMerge(
        OpenApi.annotations({
            title: "My Bkper App API",
            version: "1.0.0",
            description: "Public API routes exposed by this Bkper app.",
        }),
    ) {}

/** Keeps `x-*` annotations, such as `x-typescript-type`, which `OpenApi.fromApi` drops by default. */
export const openApiOptions: OpenApi.FromApiOptions = { includeAnnotationKey: (key) => key.startsWith("x-") };
