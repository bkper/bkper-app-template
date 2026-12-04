import { LoadFailed } from "#domain/LoadFailed";
import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { BookBalancesPageEvents, BookBalancesPageNoDeps } from "./BookBalancesPage.ts";

const balances = {
    book: { id: "book-1", name: "Main Book" },
    balances: [
        { name: "Cash", cumulativeBalanceText: "10.00" },
        { name: "Bank", cumulativeBalanceText: "-2.50" },
    ],
};

const back = Locator.text("← Back to books");
const notice = Locator.tag("wa-callout");
const rows = Locator.className("balance-row");

describe("BookBalancesPage", () => {
    it.effect("shows that the balances are loading, with the way back to the Book list", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(BookBalancesPageNoDeps, { bookId: "book-1" });
            s.expect(HtmlLocator.role("status"))
                .toHaveText("Loading...")
                .expect(back)
                .toExist()
                .keepPending("balances");
        }),
    );

    it.effect("lists each Account with its balance under the Book's name", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(BookBalancesPageNoDeps, { bookId: "book-1" });
            s.loaded("balances", balances)
                .expect(HtmlLocator.role("heading", { name: "Main Book" }))
                .toExist()
                .expect(Locator.text("Accounts"))
                .toExist()
                .expect(rows)
                .toHaveCount(2)
                .expect(Locator.inside(rows, Locator.text("Cash")))
                .toExist()
                .expect(Locator.text("-2.50"))
                .toExist();
        }),
    );

    it.effect("names a Book without a name 'Selected book'", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(BookBalancesPageNoDeps, { bookId: "book-1" });
            s.loaded("balances", { book: { id: "book-1" }, balances: [] })
                .expect(HtmlLocator.role("heading", { name: "Selected book" }))
                .toExist()
                .expect(notice)
                .toHaveText("No accounts found");
        }),
    );

    it.effect("shows why the Book could not load, with its id", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(BookBalancesPageNoDeps, { bookId: "book-1" });
            s.loadFailed("balances", new LoadFailed({ message: "Book NOT found! ID: book-1" }))
                .expect(HtmlLocator.role("heading", { name: "Could not load selected book" }))
                .toExist()
                .expect(Locator.text("book-1"))
                .toExist()
                .expect(notice)
                .toHaveText("Book NOT found! ID: book-1")
                .expect(rows)
                .toBeAbsent();
        }),
    );

    it.effect("asks to close the Book for the Book list", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(BookBalancesPageNoDeps, { bookId: "book-1" });
            s.loaded("balances", balances).click(back).emitted(BookBalancesPageEvents.RequestedClose());
        }),
    );
});
