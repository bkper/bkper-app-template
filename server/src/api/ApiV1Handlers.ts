import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { ApiForbidden, failWithStatus } from "my-bkper-app-shared/api/ApiError";
import { AppApi } from "my-bkper-app-shared/api/AppApi";
import { APP_ID } from "../appId.ts";
import { Balances } from "../services/Balances.ts";

export const ApiV1Handlers = HttpApiBuilder.group(
    AppApi,
    "v1",
    Effect.fn(function* (handlers) {
        const balances = yield* Balances;

        return handlers.handleAll({
            ping: () => Effect.succeed({ ok: true, source: APP_ID }),
            getBookBalances: ({ params }) =>
                balances.getBookBalances(params.bookId).pipe(
                    Effect.catchTags({
                        BkperRequestError: (error) =>
                            failWithStatus(error.status, { code: String(error.status), message: error.message }),
                        BookPermissionDenied: (error) =>
                            Effect.fail(
                                new ApiForbidden({ success: false, error: { code: "403", message: error.message } }),
                            ),
                    }),
                ),
        });
    }),
);
