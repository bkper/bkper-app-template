import { afterAll, describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Logger } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { BkperRequestError } from "../connectors/BkperApi.ts";
import type { NewTransaction } from "../connectors/BkperApi.ts";
import { FakeBkperApi } from "../connectors/FakeBkperApi.ts";
import { EventRoutes } from "./EventRoutes.ts";

const BOOK: bkper.Book = {
    id: "book-1",
    name: "Main Book",
    fractionDigits: 2,
    decimalSeparator: "DOT",
    datePattern: "dd/MM/yyyy",
    timeZone: "UTC",
    autoPost: true,
    permission: "OWNER",
};
const SALES: bkper.Account = { id: "3124157480" };
const BANK: bkper.Account = { id: "3160797324" };

const created: Array<NewTransaction> = [];

const web = HttpRouter.toWebHandler(
    EventRoutes.pipe(
        Layer.provide(
            FakeBkperApi({
                createDraft: (_book, transaction) => {
                    if (transaction.description.endsWith("rejected")) {
                        return Effect.fail(new BkperRequestError({ status: 400, message: "Account is archived" }));
                    }
                    if (transaction.description.endsWith("broken")) {
                        return Effect.die(new Error("Sensitive internal details"));
                    }
                    created.push(transaction);
                    return Effect.succeed({ id: "draft-1" });
                },
            }),
        ),
        Layer.provide(HttpServer.layerServices),
        Layer.provideMerge(Logger.layer([])),
    ),
    { disableLogger: true },
);
afterAll(() => web.dispose());

const post = async (body: unknown) => {
    created.length = 0;
    const response = await web.handler(
        new Request("http://localhost/events", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: typeof body === "string" ? body : JSON.stringify(body),
        }),
    );
    return { status: response.status, body: await response.json() };
};

const transaction = {
    agentId: "bkper-cli",
    id: "a81cb6bf-9540-4850-ae43-489ddc4779da",
    createdBy: "ada",
    amount: "100.00000000",
    date: "2026-05-27",
    dateValue: 20_260_527,
    dateFormatted: "27/05/2026",
    createdAt: "1796353074407",
    description: "Original sale",
    posted: true,
    draft: false,
    checked: true,
    trashed: false,
    creditAccount: SALES,
    debitAccount: BANK,
    agentName: "Bkper CLI",
    updatedAt: "1796353078277",
};

type TransactionChanges = { readonly [Field in keyof typeof transaction]?: (typeof transaction)[Field] | undefined };

interface EventChanges {
    readonly type?: string;
    readonly agent?: bkper.Agent;
    readonly data?: object;
}

const checked = (changes: TransactionChanges = {}, event: EventChanges = {}) => ({
    id: "df12a24d-55e1-4343-afb2-cbd8a9a3d095",
    bookId: BOOK.id,
    createdAt: "1796353078277",
    createdOn: "2026-12-04T02:57:58.277Z",
    type: "TRANSACTION_CHECKED",
    book: BOOK,
    user: { username: "ada", name: "Ada Lovelace" },
    agent: { id: "bkper-cli", name: "Bkper CLI" },
    resource: transaction.id,
    data: { object: { transaction: { ...transaction, ...changes } } },
    ...event,
});

describe("EventRoutes", () => {
    it("creates a 20% draft from the checked transaction's source to its destination on its date", async () => {
        expect(await post(checked())).toEqual({
            status: 200,
            body: { result: "Created draft: 20% of Original sale - 20.00" },
        });
        expect(created).toEqual([
            { date: "2026-05-27", amount: 20, description: "20% of Original sale", from: SALES, to: BANK },
        ]);
    });

    it("describes a transaction without description generically", async () => {
        expect((await post(checked({ description: "" }))).body).toEqual({
            result: "Created draft: 20% of transaction - 20.00",
        });
    });

    it.each([
        ["the app's own change", checked({}, { agent: { id: "my-app" } })],
        ["an unposted transaction", checked({ posted: false })],
        ["a zero amount", checked({ amount: "0" })],
        ["an amount that is not a number", checked({ amount: "abc" })],
        ["a missing date", checked({ date: undefined })],
        ["a missing source Account", checked({ creditAccount: undefined })],
        ["a missing destination Account", checked({ debitAccount: undefined })],
        ["a missing transaction", checked({}, { data: {} })],
        ["another event type", checked({}, { type: "TRANSACTION_POSTED" })],
    ])("skips %s", async (_case, event) => {
        expect(await post(event)).toEqual({ status: 200, body: { result: false } });
        expect(created).toEqual([]);
    });

    it.each([
        ["without a Book", { type: "TRANSACTION_CHECKED" }],
        ["that is not JSON", "{"],
    ])("rejects an event %s", async (_case, event) => {
        expect(await post(event)).toEqual({ status: 400, body: { error: "Invalid event payload" } });
    });

    it("answers Bkper's rejection as the event's error", async () => {
        expect(await post(checked({ description: "rejected" }))).toEqual({
            status: 200,
            body: { error: "Account is archived" },
        });
    });

    it("hides an unexpected failure behind a generic event error", async () => {
        expect(await post(checked({ description: "broken" }))).toEqual({
            status: 200,
            body: { error: "An unexpected error occurred" },
        });
    });
});
