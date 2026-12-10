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

const ada = { displayName: "Ada" };

const loading = HtmlLocator.role("status");
const notice = Locator.tag("wa-callout");

describe("BooksPage", () => {
    it.effect("shows that the Books are loading", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(BooksPageNoDeps, {});
            s.expect(loading)
                .toHaveText("Loading...")
                .expect(Locator.tag("wa-spinner"))
                .toExist()
                .keepPending("books")
                .keepPending("user");
        }),
    );

    it.effect("lists the Books to pick from without waiting for the person's name", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(BooksPageNoDeps, {});
            s.keepPending("user")
                .loaded("books", books)
                .expect(HtmlLocator.role("heading", { name: "Hello!" }))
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

    it.effect("greets the person by name once it is known", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(BooksPageNoDeps, {});
            s.loaded("books", books)
                .loaded("user", ada)
                .expect(HtmlLocator.role("heading", { name: "Hello, Ada!" }))
                .toExist();
        }),
    );

    it.effect("still lists the Books when the person's name does not load", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(BooksPageNoDeps, {});
            s.loaded("books", books)
                .loadFailed("user", LoadFailed.bkperData())
                .expect(HtmlLocator.role("heading", { name: "Hello!" }))
                .toExist()
                .expect(Locator.tag("wa-button"))
                .toHaveCount(2)
                .expect(notice)
                .toBeAbsent();
        }),
    );

    it.effect("says when the person has no Books", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(BooksPageNoDeps, {});
            s.loaded("user", ada).loaded("books", []).expect(notice).toHaveText("No books found");
        }),
    );

    it.effect("shows the load failure's safe message instead of an empty list", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(BooksPageNoDeps, {});
            s.loaded("user", ada)
                .loadFailed("books", LoadFailed.bkperData())
                .expect(notice)
                .toHaveText(LoadFailed.bkperData().message)
                .expect(Locator.tag("wa-button"))
                .toBeAbsent();
        }),
    );
});
