import { Effect, Layer } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

/** An `HttpClient` for tests, on the app's origin: it answers each request with the next response and keeps them. */
export const FakeHttpClient = (...responses: Array<Response>) => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];
    const client = HttpClient.make((request) => {
        requests.push(request);
        const response = responses.shift() ?? new Response(null, { status: 500 });
        return Effect.succeed(HttpClientResponse.fromWeb(request, response));
    }).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl("https://my-app.bkper.app")));
    return { requests, layer: Layer.succeed(HttpClient.HttpClient, client) };
};
