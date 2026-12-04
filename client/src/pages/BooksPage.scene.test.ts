import { LoadFailed } from "#domain/LoadFailed";
import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { BooksPageEvents, BooksPageNoDeps } from "./BooksPage.ts";

const books = [
    { id: "book-1", name: "Main Book" },
    { id: "book-2", name: "Savings" },
];

const loading = HtmlLocator.role("status");
const notice = Locator.tag("wa-callout");

describe("BooksPage", () => {
    it.effect("shows that the Books are loading", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(BooksPageNoDeps, { displayName: "Ada" });
            s.expect(loading).toHaveText("Loading...").expect(Locator.tag("wa-spinner")).toExist().keepPending("books");
        }),
    );

    it.effect("greets the person and lists their Books to pick from", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(BooksPageNoDeps, { displayName: "Ada" });
            s.loaded("books", books)
                .expect(HtmlLocator.role("heading", { name: "Hello, Ada!" }))
                .toExist()
                .expect(Locator.text("Select a book to continue"))
                .toExist()
                .expect(Locator.tag("wa-button"))
                .toHaveCount(2)
                .expect(loading)
                .toBeAbsent()
                .click(Locator.text("Savings"))
                .emitted(BooksPageEvents.Picked({ bookId: "book-2" }));
        }),
    );

    it.effect("says when the person has no Books", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(BooksPageNoDeps, { displayName: "Ada" });
            s.loaded("books", []).expect(notice).toHaveText("No books found");
        }),
    );

    it.effect("shows the load failure's safe message instead of an empty list", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(BooksPageNoDeps, { displayName: "Ada" });
            s.loadFailed("books", LoadFailed.bkperData())
                .expect(notice)
                .toHaveText(LoadFailed.bkperData().message)
                .expect(Locator.tag("wa-button"))
                .toBeAbsent();
        }),
    );
});
