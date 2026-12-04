import { afterEach, describe, expect, it } from "vitest";
import app from "../../src/index";

describe("event routes", () => {
    const originalFetch = globalThis.fetch;

    afterEach(() => {
        globalThis.fetch = originalFetch;
    });

    it("handles events without reading token or agent headers", async () => {
        const response = await app.request("/events", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "bkper-oauth-token": "should-not-be-read",
                "bkper-agent-id": "should-not-be-read",
            },
            body: JSON.stringify({
                type: "UNKNOWN_EVENT",
                book: { id: "book-1", name: "Main Book" },
            }),
        });

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ result: false });
    });

    it("creates a balanced draft transaction for checked transaction events", async () => {
        const apiRequests: Array<Request> = [];
        globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
            apiRequests.push(new Request(input, init));
            return new Response(
                JSON.stringify({
                    transaction: { id: "draft-1" },
                }),
                { headers: { "content-type": "application/json" } },
            );
        };

        const response = await app.request("/events", {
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
        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body).toEqual({ result: "Created draft: 20% of Original sale - 20.00" });
        expect(apiRequests).toHaveLength(1);
        const [request] = apiRequests;
        expect(request?.url.startsWith("https://api.bkper.app/v5/books/book-1/transactions")).toBe(true);
        expect(request?.method).toBe("POST");
        expect(request?.headers.get("bkper-oauth-token")).toBeNull();
        expect(request?.headers.get("bkper-agent-id")).toBeNull();

        const payload: unknown = await request?.clone().json();
        expect(payload).toMatchObject({
            date: "2026-05-27",
            amount: "20",
            description: "20% of Original sale",
            creditAccount: { id: "from-account", name: "Sales" },
            debitAccount: { id: "to-account", name: "Bank" },
        });
    });
});
