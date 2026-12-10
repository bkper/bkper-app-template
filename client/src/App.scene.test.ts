import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { AppNoDeps } from "./App.ts";
import { BookBalancesPage, BookBalancesPageEvents } from "./pages/BookBalancesPage.ts";
import { BooksPage, BooksPageEvents } from "./pages/BooksPage.ts";
import { AppRoute } from "./routes.ts";

const home = AppRoute.Home({ search: {} });
const book1 = AppRoute.Home({ search: { bookId: "book-1" } });
const notFound = AppRoute.NotFound({ params: { "*": "elsewhere" } });

const patchBookId = (route: typeof home, bookId: string | undefined, history: "push" | "replace") =>
    Router.patchSearch(AppRoute, route, { bookId }, { history });

describe("App", () => {
    it.effect("shows the page the URL selects without waiting for anything to load", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(AppNoDeps, { route: home, embedded: false });
            s.expect(HtmlLocator.role("status")).toBeAbsent();
        }),
    );

    it.effect("adds a history entry for the picked Book when standalone", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(AppNoDeps, { route: home, embedded: false });
            s.childEmit(BooksPage, BooksPageEvents.Picked({ bookId: "book-1" }))
                .expectExact(patchBookId(home, "book-1", "push"))
                .resolve(Router.PatchSearch, "navigated");
        }),
    );

    it.effect("only replaces the URL with the picked Book when embedded in a Book", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(AppNoDeps, { route: home, embedded: true });
            s.childEmit(BooksPage, BooksPageEvents.Picked({ bookId: "book-1" }))
                .expectExact(patchBookId(home, "book-1", "replace"))
                .resolve(Router.PatchSearch, "navigated");
        }),
    );

    it.effect("shows the Book the URL selects, and goes back to the Book list when it closes", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(AppNoDeps, { route: book1, embedded: false });
            s.childEmit(BookBalancesPage, "book-1", BookBalancesPageEvents.RequestedClose())
                .expectExact(patchBookId(book1, undefined, "push"))
                .resolve(Router.PatchSearch, "navigated");
        }),
    );

    it.effect("says when the URL shows no page, and goes back to the Book list", () =>
        Effect.gen(function* () {
            const s = yield* HtmlScene.make(AppNoDeps, { route: notFound, embedded: true });
            s.expect(Locator.tag("wa-callout"))
                .toHaveText("Page not found")
                .click(Locator.text("← Back to books"))
                .expectExact(Router.replace(AppRoute, home))
                .resolve(Router.Replace, "navigated");
        }),
    );
});
