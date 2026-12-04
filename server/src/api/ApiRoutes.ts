import { Layer, Option } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerRespondable, HttpServerResponse } from "effect/http";
import { HttpApiBuilder, OpenApi } from "effect/http-api";
import { ApiNotFound } from "my-bkper-app-shared/api/ApiError";
import { AppApi, openApiOptions } from "my-bkper-app-shared/api/AppApi";
import { APP_ID } from "../appId.ts";
import { Balances } from "../services/Balances.ts";
import { ApiInternalErrors } from "./ApiInternalErrors.ts";
import { ApiSchemaErrorsLayer } from "./ApiSchemaErrors.ts";
import { ApiV1Handlers } from "./ApiV1Handlers.ts";

/** The public API contract, served at `/openapi.json`. */
export const openApiDocument = OpenApi.fromApi(
    AppApi.annotate(OpenApi.Servers, [
        { url: `https://${APP_ID}.bkper.app`, description: "Production" },
        { url: `https://${APP_ID}-preview.bkper.app`, description: "Preview" },
        { url: "http://localhost:8787", description: "Local Worker" },
    ]),
    openApiOptions,
);

const notFound = (request: HttpServerRequest.HttpServerRequest) => {
    const path = Option.match(HttpServerRequest.toURL(request), {
        onNone: () => request.url,
        onSome: (url) => url.pathname,
    });
    return HttpServerRespondable.toResponse(
        new ApiNotFound({
            success: false,
            error: { code: "NOT_FOUND", message: `Route not found: ${request.method} ${path}` },
        }),
    );
};

/** `/api/*`: the app's `AppApi`, its OpenAPI document, and the API error body for unknown routes. */
export const ApiRoutes = Layer.mergeAll(
    HttpApiBuilder.layer(AppApi).pipe(
        Layer.provide(ApiV1Handlers.pipe(Layer.provideMerge(ApiSchemaErrorsLayer))),
        Layer.provide(Balances.layer),
    ),
    HttpRouter.add("*", "/api/*", notFound),
).pipe(
    Layer.provide(ApiInternalErrors.layer),
    Layer.merge(HttpRouter.add("GET", "/openapi.json", HttpServerResponse.jsonUnsafe(openApiDocument))),
);
