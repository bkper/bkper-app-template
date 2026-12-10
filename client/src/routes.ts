import { Schema } from "effect";
import { Route, Router } from "effect/ui";

export const AppRoute = Route.union({
    Home: Route.make("/", { search: { bookId: Schema.optional(Schema.NonEmptyString) } }),
    NotFound: Route.make("/*"),
});

export type AppRoute = typeof AppRoute.Type;

export type HomeRoute = Extract<AppRoute, { readonly _tag: "Home" }>;

/**
 * Selects a Book, or the Book list with `undefined`, in the URL. Standalone, each selection is a history entry, so
 * Back and Forward move between them. Embedded in a Book, it only replaces the URL: Back stays the Book's.
 */
export const selectBook = (route: HomeRoute, bookId: string | undefined, embedded: boolean) =>
    Router.patchSearch(AppRoute, route, { bookId }, { history: embedded ? "replace" : "push" });

/** Opens the Book list from another page, as `selectBook` does: a history entry standalone, a replaced URL embedded. */
export const openBookList = (embedded: boolean) =>
    (embedded ? Router.replace : Router.push)(AppRoute, AppRoute.Home({ search: {} }));
