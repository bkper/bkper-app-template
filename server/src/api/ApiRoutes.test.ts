import { afterAll, describe, expect, it } from "@effect/vitest";
import { Cause, Effect, Layer, Logger } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { APP_ID } from "../appId.ts";
import { BkperRequestError } from "../connectors/BkperApi.ts";
import { FakeBkperApi } from "../connectors/FakeBkperApi.ts";
import { ApiRoutes, openApiDocument } from "./ApiRoutes.ts";

const logs: Array<{ readonly level: string; readonly message: unknown; readonly cause: Cause.Cause<unknown> }> = [];

const web = HttpRouter.toWebHandler(
    ApiRoutes.pipe(
        Layer.provide(
            FakeBkperApi({
                getBook: (bookId) =>
                    bookId === "rate-limited"
                        ? Effect.fail(new BkperRequestError({ status: 429, message: "Too many requests" }))
                        : Effect.die(new Error("Sensitive internal details")),
            }),
        ),
        Layer.provide(HttpServer.layerServices),
        Layer.provideMerge(
            Logger.layer([
                Logger.make(({ logLevel, message, cause }) => logs.push({ level: logLevel, message, cause })),
            ]),
        ),
    ),
    { disableLogger: true },
);
afterAll(() => web.dispose());

const request = async (path: string, init?: RequestInit) => {
    const response = await web.handler(new Request(`http://localhost${path}`, init));
    return { status: response.status, body: await response.json() };
};

const errorBody = (code: string, message: string) => ({ success: false, error: { code, message } });

describe("ApiRoutes", () => {
    it("serves the OpenAPI document of the public API routes only", async () => {
        const { status, body } = await request("/openapi.json");

        expect(status).toBe(200);
        expect(body).toEqual(openApiDocument);
        expect(Object.keys(openApiDocument.paths).sort()).toEqual(["/api/v1/books/{bookId}/balances", "/api/v1/ping"]);
        expect(openApiDocument.components.schemas["Book"]).toEqual({
            type: "object",
            "x-typescript-type": "bkper.Book",
        });
        expect(openApiDocument.servers?.map((server) => server.url)).toEqual([
            `https://${APP_ID}.bkper.app`,
            `https://${APP_ID}-preview.bkper.app`,
            "http://localhost:8787",
        ]);
    });

    it("matches the committed public API contract snapshot", async () => {
        const contract = { paths: openApiDocument.paths, schemas: openApiDocument.components.schemas };

        await expect(`${JSON.stringify(contract, null, 2)}\n`).toMatchFileSnapshot("./openapi.snapshot.json");
    });

    it.each([
        ["GET", "/api/missing"],
        ["GET", "/api/books"],
        ["GET", "/api/test/kv/sample-key"],
        ["POST", "/api/test/kv"],
        ["GET", "/api/v1/books//balances"],
    ])("answers %s %s with the API not found error", async (method, path) => {
        expect(await request(`${path}?query=1`, { method })).toEqual({
            status: 404,
            body: errorBody("NOT_FOUND", `Route not found: ${method} ${path}`),
        });
    });

    it("answers a Bkper status that no endpoint declares with that status and the error body", async () => {
        expect(await request("/api/v1/books/rate-limited/balances")).toEqual({
            status: 429,
            body: errorBody("429", "Too many requests"),
        });
    });

    it("hides an unexpected failure behind the error body and logs it", async () => {
        logs.length = 0;

        expect(await request("/api/v1/books/book-1/balances")).toEqual({
            status: 500,
            body: errorBody("INTERNAL_ERROR", "An unexpected error occurred"),
        });
        expect(logs).toEqual([
            {
                level: "Error",
                message: ["Unexpected API failure"],
                cause: expect.toSatisfy((cause: Cause.Cause<unknown>) =>
                    Cause.pretty(cause).includes("Sensitive internal details"),
                ),
            },
        ]);
    });
});
