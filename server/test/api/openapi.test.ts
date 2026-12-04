import { describe, expect, it } from "vitest";
import { z } from "zod";
import app from "../../src/index";
import snapshot from "./openapi.snapshot.json";

const OpenApiDocument = z.object({
    paths: z.record(z.string(), z.unknown()),
    components: z.object({ schemas: z.record(z.string(), z.unknown()).optional() }).optional(),
});

async function readOpenApiDocument() {
    const response = await app.request("/openapi.json");
    expect(response.status).toBe(200);
    return OpenApiDocument.parse(await response.json());
}

describe("server OpenAPI contract", () => {
    it("documents only public app API routes", async () => {
        const spec = await readOpenApiDocument();

        expect(Object.keys(spec.paths).sort()).toEqual(["/api/v1/books/{bookId}/balances", "/api/v1/ping"]);
        expect(spec.paths["/events"]).toBeUndefined();
        expect(spec.paths["/health"]).toBeUndefined();
        expect(spec.paths["/api/test/kv/{key}"]).toBeUndefined();
        const schemas = spec.components?.schemas ?? {};
        expect(schemas.ErrorResponse).toBeDefined();
        expect(schemas.ApiErrorCode).toBeUndefined();
        expect(schemas.ErrorResponse).toMatchObject({
            properties: {
                error: {
                    properties: {
                        code: { type: "string" },
                    },
                },
            },
        });
        expect(schemas.Book).toEqual({
            type: "object",
            additionalProperties: true,
            "x-typescript-type": "bkper.Book",
        });
        expect(schemas.BookBalancesResponse).toMatchObject({
            properties: {
                book: { $ref: "#/components/schemas/Book" },
            },
        });
        expect(schemas.BookSummary).toBeUndefined();
        expect(schemas.BalanceSummary).toBeDefined();
        expect(schemas.BalanceContainer).toBeUndefined();
    });

    it("documents forwarded Bkper errors with a default response", async () => {
        const spec = await readOpenApiDocument();

        expect(spec.paths["/api/v1/books/{bookId}/balances"]).toMatchObject({
            get: {
                responses: {
                    default: {
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        });
    });

    it("matches the committed public API contract snapshot", async () => {
        const spec = await readOpenApiDocument();

        expect({ paths: spec.paths, schemas: spec.components?.schemas ?? {} }).toEqual(snapshot);
    });

    it("returns a standardized API not found error", async () => {
        const response = await app.request("/api/missing");
        expect(response.status).toBe(404);

        expect(await response.json()).toEqual({
            success: false,
            error: {
                code: "NOT_FOUND",
                message: "Route not found: GET /api/missing",
            },
        });
    });
});
