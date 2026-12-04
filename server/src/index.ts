import { Context, Layer } from "effect";
import { HttpRouter } from "effect/http";
import type { Env } from "../../env.d.ts";
import { BkperApi } from "./connectors/BkperApi.ts";
import { AppRoutes } from "./routes.ts";
import { WorkerEnv } from "./WorkerEnv.ts";

const { handler } = HttpRouter.toWebHandler(AppRoutes.pipe(Layer.provide(BkperApi.layer)));

export default {
    fetch: (request: Request, env: Env): Promise<Response> => handler(request, Context.make(WorkerEnv, env)),
};
