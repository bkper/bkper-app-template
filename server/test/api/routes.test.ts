import { describe, expect, it, vi } from "vitest";
import { BalancesReport, Bkper, BkperError, Book, Permission } from "bkper-js";
import { AppContext } from "../../src/app-context";
import type { AppContextFactory } from "../../src/app-context";
import app, { createApp } from "../../src/index";
import { createTestEnv } from "../test-env";

interface AccountBalanceStub {
    name: string;
    cumulativeBalance: string;
}

function createBook(options: {
    id: string;
    name: string;
    balances?: Array<AccountBalanceStub>;
    permission?: Permission;
}): Book {
    const book = new Book({
        id: options.id,
        name: options.name,
        permission: options.permission ?? Permission.VIEWER,
        decimalSeparator: "DOT",
    });
    vi.spyOn(book, "getBalancesReport").mockResolvedValue(
        new BalancesReport(book, { accountBalances: options.balances ?? [] }),
    );
    return book;
}

function createBkper(
    getBook: Bkper["getBook"] = async (bookId) => createBook({ id: bookId, name: "Test Book" }),
): Bkper {
    const bkper = new Bkper();
    vi.spyOn(bkper, "getBook").mockImplementation(getBook);
    return bkper;
}

function createContextFactory(bkper: Bkper): AppContextFactory {
    return (c) => new AppContext(bkper, c.env);
}

describe("app API routes", () => {
    it("returns a lightweight API ping without calling Bkper", async () => {
        const response = await app.request("/api/v1/ping");
        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body).toEqual({ ok: true, source: "my-app" });
    });

    it("creates request context through middleware for app API routes", async () => {
        let contextCreations = 0;
        const testApp = createApp((c) => {
            contextCreations += 1;
            return new AppContext(createBkper(), c.env);
        });

        const response = await testApp.request("/api/v1/ping");

        expect(response.status).toBe(200);
        expect(contextCreations).toBe(1);
    });

    it("returns book balances from an injected request context", async () => {
        const testApp = createApp(
            createContextFactory(
                createBkper(async (bookId) =>
                    createBook({
                        id: bookId,
                        name: "Main Book",
                        balances: [
                            { name: "Bank", cumulativeBalance: "123.45" },
                            { name: "Sales", cumulativeBalance: "-123.45" },
                        ],
                    }),
                ),
            ),
        );

        const response = await testApp.request("/api/v1/books/book-1/balances");
        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body).toEqual({
            book: { id: "book-1", name: "Main Book", permission: Permission.VIEWER, decimalSeparator: "DOT" },
            balances: [
                { name: "Bank", cumulativeBalanceText: "123.45" },
                { name: "Sales", cumulativeBalanceText: "-123.45" },
            ],
        });
    });

    it("rejects balance access without view permission", async () => {
        const testApp = createApp(
            createContextFactory(
                createBkper(async (bookId) =>
                    createBook({ id: bookId, name: "Recorder Book", permission: Permission.RECORDER }),
                ),
            ),
        );

        const response = await testApp.request("/api/v1/books/book-1/balances");

        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({
            success: false,
            error: {
                code: "403",
                message: "Required Book permission: VIEWER, POSTER, EDITOR, or OWNER. Current: RECORDER.",
            },
        });
    });

    it("forwards controlled Bkper API errors without individual status mapping", async () => {
        const testApp = createApp(
            createContextFactory(
                createBkper(async () => {
                    throw new BkperError(401, "You are not a collaborator on this Book");
                }),
            ),
        );

        const response = await testApp.request("/api/v1/books/book-1/balances");

        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({
            success: false,
            error: { code: "401", message: "You are not a collaborator on this Book" },
        });
    });

    it("hides unexpected server API failure details", async () => {
        const testApp = createApp(
            createContextFactory(
                createBkper(async () => {
                    throw new Error("Sensitive internal details");
                }),
            ),
        );
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

        try {
            const response = await testApp.request("/api/v1/books/book-1/balances");
            const body = await response.json();

            expect(response.status).toBe(500);
            expect(body).toEqual({
                success: false,
                error: {
                    code: "INTERNAL_ERROR",
                    message: "An unexpected error occurred",
                },
            });
        } finally {
            consoleError.mockRestore();
        }
    });

    it("does not expose live KV test endpoints", async () => {
        const env = createTestEnv();

        const writeResponse = await app.request(
            "/api/test/kv",
            {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ key: "sample-key", value: "sample-value" }),
            },
            env,
        );
        const readResponse = await app.request("/api/test/kv/sample-key", {}, env);

        expect(writeResponse.status).toBe(404);
        expect(await writeResponse.json()).toEqual({
            success: false,
            error: { code: "NOT_FOUND", message: "Route not found: POST /api/test/kv" },
        });
        expect(readResponse.status).toBe(404);
        expect(await readResponse.json()).toEqual({
            success: false,
            error: { code: "NOT_FOUND", message: "Route not found: GET /api/test/kv/sample-key" },
        });
    });

    it("returns JSON 404 for unknown API routes instead of serving client assets", async () => {
        const response = await app.request("/api/missing", {}, createTestEnv());

        expect(response.status).toBe(404);
        expect(await response.json()).toEqual({
            success: false,
            error: { code: "NOT_FOUND", message: "Route not found: GET /api/missing" },
        });
    });

    it("does not expose unversioned public API routes", async () => {
        const response = await app.request("/api/books", {}, createTestEnv());

        expect(response.status).toBe(404);
        expect(await response.json()).toEqual({
            success: false,
            error: { code: "NOT_FOUND", message: "Route not found: GET /api/books" },
        });
    });
});
