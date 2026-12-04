import { Context, Effect, Layer } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { AppApi } from "my-bkper-app-shared/api/AppApi";
import type { AuthFailed } from "./Auth.ts";
import { Auth } from "./Auth.ts";

/** The app's own API, called as the signed-in person. */
export class AppApiClient extends Context.Service<AppApiClient, HttpApiClient.ForApi<typeof AppApi, AuthFailed>>()(
    "my-bkper-app-client/connectors/AppApiClient",
) {
    static readonly layer = Layer.effect(
        AppApiClient,
        Effect.gen(function* () {
            const auth = yield* Auth;
            const authorized = HttpClient.mapRequestEffect(yield* HttpClient.HttpClient, (request) =>
                Effect.map(auth.accessToken, (token) => HttpClientRequest.bearerToken(request, token)),
            );
            // An expired access token is refreshed once and the request sent again.
            const httpClient = HttpClient.transform(authorized, (response, request) =>
                Effect.filterOrElse(
                    response,
                    (sent) => sent.status !== 401,
                    () => Effect.andThen(auth.refresh, authorized.execute(request)),
                ),
            );
            return yield* HttpApiClient.makeWith(AppApi, { httpClient });
        }),
    );
}
