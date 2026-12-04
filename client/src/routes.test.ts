import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { Router } from "effect/ui";
import type { HomeRoute } from "./routes.ts";
import { AppRoute, selectBook } from "./routes.ts";

const home: HomeRoute = AppRoute.Home({ search: {} });

const withRouter = (history: Router.History) => Effect.provide(Router.memory({ routes: AppRoute, history }));

describe("AppRoute", () => {
    it("keeps the selected Book in the bookId search param", () => {
        assert.deepStrictEqual(
            AppRoute.parse("/?bookId=book-1"),
            Option.some(AppRoute.Home({ search: { bookId: "book-1" } })),
        );
        assert.strictEqual(AppRoute.print(AppRoute.Home({ search: { bookId: "book-1" } })), "/?bookId=book-1");
        assert.strictEqual(AppRoute.print(home), "/");
    });

    it("treats an empty bookId as no selection", () => {
        assert.deepStrictEqual(AppRoute.parse("/?bookId="), Option.some(home));
    });

    it("parses any other path as not found", () => {
        assert.deepStrictEqual(
            Option.map(AppRoute.parse("/elsewhere"), (route) => route._tag),
            Option.some("NotFound"),
        );
    });
});

describe("selectBook", () => {
    it.effect("pushes a history entry standalone, so Back returns to the Book list", () => {
        const history = Router.memoryHistory("/");
        return Effect.gen(function* () {
            assert.strictEqual(yield* selectBook(home, "book-1", false).effect, "navigated");
            assert.deepStrictEqual(history.entries(), ["/", "/?bookId=book-1"]);

            history.go(-1);
            assert.deepStrictEqual(yield* Router.currentRoute(AppRoute), home);
        }).pipe(withRouter(history));
    });

    it.effect("only replaces the URL when embedded in a Book", () => {
        const history = Router.memoryHistory("/");
        return Effect.gen(function* () {
            assert.strictEqual(yield* selectBook(home, "book-1", true).effect, "navigated");
            assert.deepStrictEqual(history.entries(), ["/?bookId=book-1"]);
        }).pipe(withRouter(history));
    });

    it.effect("goes back to the Book list without the bookId param", () => {
        const history = Router.memoryHistory("/?bookId=book-1");
        return Effect.gen(function* () {
            const selected = AppRoute.Home({ search: { bookId: "book-1" } });
            yield* selectBook(selected, undefined, false).effect;
            assert.deepStrictEqual(history.entries(), ["/?bookId=book-1", "/"]);
            assert.deepStrictEqual(yield* Router.currentRoute(AppRoute), home);
        }).pipe(withRouter(history));
    });
});
