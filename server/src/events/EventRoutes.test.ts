import { afterAll, describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Logger } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { BkperRequestError } from "../connectors/BkperApi.ts";
import type { NewTransaction } from "../connectors/BkperApi.ts";
import { FakeBkperApi } from "../connectors/FakeBkperApi.ts";
import { EventRoutes } from "./EventRoutes.ts";

const BOOK: bkper.Book = { id: "book-1", name: "Main Book", fractionDigits: 2 };
const SALES: bkper.Account = { id: "from-account", name: "Sales" };
const BANK: bkper.Account = { id: "to-account", name: "Bank" };

const created: Array<NewTransaction> = [];

const web = HttpRouter.toWebHandler(
    EventRoutes.pipe(
        Layer.provide(
            FakeBkperApi({
                createTransaction: (_book, transaction) => {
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
    id: "tx-1",
    posted: true,
    amount: "100",
    description: "Original sale",
    date: "2026-05-27",
    creditAccount: SALES,
    debitAccount: BANK,
};

type TransactionChanges = { readonly [Field in keyof typeof transaction]?: (typeof transaction)[Field] | undefined };

interface EventChanges {
    readonly type?: string;
    readonly agent?: bkper.Agent;
    readonly data?: object;
}

const checked = (changes: TransactionChanges = {}, event: EventChanges = {}) => ({
    type: "TRANSACTION_CHECKED",
    book: BOOK,
    agent: { id: "someone-else" },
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
