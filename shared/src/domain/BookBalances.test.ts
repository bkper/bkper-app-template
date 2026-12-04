import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { BookBalances } from "./BookBalances.ts";

const Json = Schema.toCodecJson(BookBalances);

const book: bkper.Book = {
    id: "book-1",
    name: "Book 1",
    fractionDigits: 2,
    properties: { country: "BR" },
    accounts: [{ id: "account-1", name: "Cash" }],
};
const balances = [{ name: "Cash", cumulativeBalanceText: "1,234.56" }];

describe("BookBalances", () => {
    it("passes Bkper's Book through as Bkper returned it", () => {
        const decoded = Schema.decodeUnknownSync(Json)({ book, balances });

        expect(decoded).toEqual({ book, balances });
        expect(Schema.encodeSync(Json)(decoded)).toEqual({ book, balances });
    });

    it("rejects a Book that is not an object", () => {
        expect(() => Schema.decodeSync(Json)({ book: "book-1", balances })).toThrow();
    });

    it("rejects a balance without its text", () => {
        expect(() => Schema.decodeUnknownSync(Json)({ book, balances: [{ name: "Cash" }] })).toThrow();
    });
});
