import { Effect, Layer } from "effect";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { ApiRoutes } from "./api/ApiRoutes.ts";
import { EventRoutes } from "./events/EventRoutes.ts";
import { WorkerEnv } from "./WorkerEnv.ts";

const HealthRoute = HttpRouter.add("GET", "/health", HttpServerResponse.jsonUnsafe({ status: "ok" }));

const AssetsRoute = HttpRouter.add(
    "GET",
    "/*",
    Effect.gen(function* () {
        const env = yield* WorkerEnv;
        const request = yield* HttpServerRequest.HttpServerRequest;
        const webRequest = yield* HttpServerRequest.toWeb(request);
        return HttpServerResponse.fromWeb(yield* Effect.promise(() => env.ASSETS.fetch(webRequest)));
    }),
);

/** Every route of the Worker. Each request needs the Worker's `WorkerEnv`. */
export const AppRoutes = Layer.mergeAll(HealthRoute, ApiRoutes, EventRoutes, AssetsRoute).pipe(
    Layer.provide(HttpServer.layerServices),
);
