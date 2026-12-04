import { afterAll, assert, describe, expect, it } from "@effect/vitest";
import { Context, Effect, Layer } from "effect";
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder, HttpApiClient, HttpApiMiddleware, OpenApi } from "effect/http-api";
import { ApiBadRequest, ApiInternalError, failWithStatus } from "./ApiError.ts";
import { ApiSchemaErrors } from "./ApiSchemaErrors.ts";
import { AppApi, openApiOptions } from "./AppApi.ts";

const BOOK: bkper.Book = { id: "book-1", name: "Book 1", properties: { country: "BR" } };
const BALANCES = [{ name: "Cash", cumulativeBalanceText: "1,234.56" }];
const STATUS_BOOK = /^status-(\d+)$/;

const V1Handlers = HttpApiBuilder.group(AppApi, "v1", (handlers) =>
    handlers
        .handle("ping", () => Effect.succeed({ ok: true, source: "test-app" }))
        .handle("getBookBalances", ({ params }) => {
            if (params.bookId === "unencodable") {
                return Effect.succeed({ book: { ...BOOK, fractionDigits: Number.NaN }, balances: BALANCES });
            }
            const status = STATUS_BOOK.exec(params.bookId)?.[1];
            return status === undefined
                ? Effect.succeed({ book: BOOK, balances: BALANCES })
                : failWithStatus(Number(status), { code: status, message: `Bkper answered ${status}` });
        }),
);

const SchemaErrors: Layer.Layer<ApiSchemaErrors> = HttpApiMiddleware.layerSchemaErrorTransform(
    ApiSchemaErrors,
    (error) =>
        Effect.fail(
            error.kind === "Body" || error.kind === "ResponseHeaders"
                ? new ApiInternalError({ success: false, error: { code: "INTERNAL_ERROR", message: "Unexpected" } })
                : new ApiBadRequest({ success: false, error: { code: "INVALID_REQUEST", message: "Invalid" } }),
        ),
);

const Handlers = Layer.mergeAll(V1Handlers.pipe(Layer.provideMerge(SchemaErrors)), HttpServer.layerServices);

const web = HttpRouter.toWebHandler(HttpApiBuilder.layer(AppApi).pipe(Layer.provide(Handlers)), {
    disableLogger: true,
});
afterAll(() => web.dispose());

const ClientHttp = Layer.mergeAll(
    FetchHttpClient.layer,
    Layer.succeed(FetchHttpClient.Fetch, (input, init) => web.handler(new Request(input, init), Context.empty())),
);

const get = async (path: string) => {
    const response = await web.handler(new Request(`http://localhost${path}`), Context.empty());
    return { status: response.status, body: await response.json() };
};

const errorBody = (code: string, message: string) => ({ success: false, error: { code, message } });

const spec = OpenApi.fromApi(AppApi, openApiOptions);
const BALANCES_PATH = "/api/v1/books/{bookId}/balances";
const ERROR_RESPONSE = { $ref: "#/components/schemas/ErrorResponse" };

describe("AppApi OpenAPI document", () => {
    it("documents only the public API routes", () => {
        expect(Object.keys(spec.paths).sort()).toEqual([BALANCES_PATH, "/api/v1/ping"]);
    });

    it("takes the Book id from the path", () => {
        expect(spec.paths[BALANCES_PATH]?.get?.parameters).toEqual([
            {
                name: "bookId",
                in: "path",
                required: true,
                schema: { type: "string", minLength: 1, description: "Bkper book ID", examples: ["book_123"] },
            },
        ]);
    });

    it("answers every error status, including undeclared ones, with ErrorResponse", () => {
        const ping = spec.paths["/api/v1/ping"]?.get?.responses ?? {};
        const balances = spec.paths[BALANCES_PATH]?.get?.responses ?? {};

        expect(Object.keys(ping)).toEqual(["200", "400", "500"]);
        expect(Object.keys(balances)).toEqual(["200", "400", "401", "403", "404", "500", "default"]);
        for (const [status, response] of [...Object.entries(ping), ...Object.entries(balances)]) {
            if (status !== "200") {
                expect(response.content?.["application/json"]?.schema).toEqual(ERROR_RESPONSE);
            }
        }
    });

    it("documents the payloads, with Bkper's Book by its canonical type", () => {
        const schemas = spec.components.schemas;

        expect(spec.paths["/api/v1/ping"]?.get?.responses["200"]?.content?.["application/json"]?.schema).toEqual({
            $ref: "#/components/schemas/PingResponse",
        });
        expect(spec.paths[BALANCES_PATH]?.get?.responses["200"]?.content?.["application/json"]?.schema).toEqual({
            $ref: "#/components/schemas/BookBalancesResponse",
        });
        expect(schemas["PingResponse"]).toMatchObject({
            type: "object",
            properties: { ok: { type: "boolean" }, source: { type: "string" } },
            required: ["ok", "source"],
        });
        expect(schemas["BookBalancesResponse"]).toMatchObject({
            type: "object",
            properties: {
                book: { $ref: "#/components/schemas/Book" },
                balances: { type: "array", items: { $ref: "#/components/schemas/BalanceSummary" } },
            },
            required: ["book", "balances"],
        });
        expect(schemas["BalanceSummary"]).toMatchObject({
            type: "object",
            properties: { name: { type: "string" }, cumulativeBalanceText: { type: "string" } },
            required: ["name", "cumulativeBalanceText"],
        });
        expect(schemas["Book"]).toEqual({ type: "object", "x-typescript-type": "bkper.Book" });
        expect(schemas["ErrorResponse"]).toMatchObject({
            type: "object",
            properties: {
                success: { type: "boolean", enum: [false] },
                error: {
                    type: "object",
                    properties: { code: { type: "string", minLength: 1 }, message: { type: "string" } },
                    required: ["code", "message"],
                },
            },
            required: ["success", "error"],
        });
    });
});

describe("AppApi over HTTP", () => {
    it("answers a Book's balances with the Book as Bkper returned it", async () => {
        expect(await get("/api/v1/books/book-1/balances")).toEqual({
            status: 200,
            body: { book: BOOK, balances: BALANCES },
        });
    });

    it.each([400, 401, 403, 404, 409, 429, 500, 503])(
        "answers a Bkper %i with its status and the error body",
        async (status) => {
            expect(await get(`/api/v1/books/status-${status}/balances`)).toEqual({
                status,
                body: errorBody(String(status), `Bkper answered ${status}`),
            });
        },
    );

    it("answers a status that is not an HTTP error as a 500 with the error body", async () => {
        expect(await get("/api/v1/books/status-0/balances")).toEqual({
            status: 500,
            body: errorBody("0", "Bkper answered 0"),
        });
    });

    it("answers a response that does not encode as a 500 with the error body", async () => {
        expect(await get("/api/v1/books/unencodable/balances")).toEqual({
            status: 500,
            body: errorBody("INTERNAL_ERROR", "Unexpected"),
        });
    });
});

describe("AppApi client", () => {
    const client = HttpApiClient.make(AppApi, { baseUrl: "http://localhost" });

    it.effect("pings the API", () =>
        Effect.gen(function* () {
            const { v1 } = yield* client;
            assert.deepStrictEqual(yield* v1.ping(), { ok: true, source: "test-app" });
        }).pipe(Effect.provide(ClientHttp)),
    );

    it.effect("decodes the Book as Bkper returned it", () =>
        Effect.gen(function* () {
            const { v1 } = yield* client;
            assert.deepStrictEqual(yield* v1.getBookBalances({ params: { bookId: "book-1" } }), {
                book: BOOK,
                balances: BALANCES,
            });
        }).pipe(Effect.provide(ClientHttp)),
    );

    it.effect("fails with the error declared for each status, carrying the error body", () =>
        Effect.gen(function* () {
            const { v1 } = yield* client;
            for (const [status, tag] of [
                [401, "ApiUnauthorized"],
                [403, "ApiForbidden"],
                [404, "ApiNotFound"],
                [500, "ApiInternalError"],
            ] as const) {
                const error = yield* v1.getBookBalances({ params: { bookId: `status-${status}` } }).pipe(Effect.flip);
                assert.strictEqual(error._tag, tag);
                assert.deepStrictEqual("error" in error && error.error, {
                    code: String(status),
                    message: `Bkper answered ${status}`,
                });
            }
        }).pipe(Effect.provide(ClientHttp)),
    );

    it.effect("fails with an HttpClientError for an undeclared status", () =>
        Effect.gen(function* () {
            const { v1 } = yield* client;
            const error = yield* v1.getBookBalances({ params: { bookId: "status-429" } }).pipe(Effect.flip);
            assert.strictEqual(error._tag, "HttpClientError");
        }).pipe(Effect.provide(ClientHttp)),
    );
});
