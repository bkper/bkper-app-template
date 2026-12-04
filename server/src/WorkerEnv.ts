import { Context } from "effect";
import type { Env } from "../../env.d.ts";

/** The Worker's bindings, given to each request. */
export class WorkerEnv extends Context.Service<WorkerEnv, Env>()("my-bkper-app-server/WorkerEnv") {}
