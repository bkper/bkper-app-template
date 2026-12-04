import { afterEach, describe, expect, it } from "@effect/vitest";
import { vi } from "vitest";
import type { Env } from "../../env.d.ts";
import worker from "./index.ts";

const env: Env = {
    KV: {
        get: async () => null,
        put: async () => undefined,
        delete: async () => undefined,
        list: async () => ({ keys: [], list_complete: true }),
    },
    ASSETS: { fetch: async () => new Response("asset fallback") },
};

const fetchWorker = (path: string, init?: RequestInit) =>
    worker.fetch(new Request(`http://localhost${path}`, init), env);

afterEach(() => {
    vi.restoreAllMocks();
});

describe("Worker", () => {
    it("answers its health check", async () => {
        const response = await fetchWorker("/health");

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ status: "ok" });
    });

    it("serves client assets outside API and event routes", async () => {
        const response = await fetchWorker("/client-route?bookId=book-1");

        expect(response.status).toBe(200);
        expect(await response.text()).toBe("asset fallback");
    });

    it("answers unknown API routes with the API error instead of client assets", async () => {
        const response = await fetchWorker("/api/x");

        expect(response.status).toBe(404);
        expect(await response.json()).toEqual({
            success: false,
            error: { code: "NOT_FOUND", message: "Route not found: GET /api/x" },
        });
    });

    it("creates the draft for a checked transaction through Bkper, without reading the event's token", async () => {
        const bkperRequests: Array<Request> = [];
        vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
            bkperRequests.push(new Request(input, init));
            return Response.json({ id: "draft-1" });
        });

        const response = await fetchWorker("/events", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "bkper-oauth-token": "should-not-be-read",
                "bkper-agent-id": "should-not-be-read",
            },
            body: JSON.stringify({
                type: "TRANSACTION_CHECKED",
                book: { id: "book-1", name: "Main Book", fractionDigits: 2 },
                data: {
                    object: {
                        transaction: {
                            id: "tx-1",
                            posted: true,
                            amount: "100",
                            description: "Original sale",
                            date: "2026-05-27",
                            creditAccount: { id: "from-account", name: "Sales" },
                            debitAccount: { id: "to-account", name: "Bank" },
                        },
                    },
                },
            }),
        });

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ result: "Created draft: 20% of Original sale - 20.00" });
        expect(bkperRequests).toHaveLength(1);
        const [request] = bkperRequests;
        expect(request?.url.startsWith("https://api.bkper.app/v5/books/book-1/transactions")).toBe(true);
        expect(request?.headers.get("bkper-oauth-token")).toBeNull();
        expect(request?.headers.get("bkper-agent-id")).toBeNull();
        expect(await request?.json()).toMatchObject({
            date: "2026-05-27",
            amount: "20",
            description: "20% of Original sale",
            creditAccount: { id: "from-account", name: "Sales" },
            debitAccount: { id: "to-account", name: "Bank" },
        });
    });
});
