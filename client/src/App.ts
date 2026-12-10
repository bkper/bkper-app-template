import { BackToBooks, Card, Container, Notice } from "#components/Panel";
import { Schema } from "effect";
import { Command, Component, Head, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Auth } from "./connectors/Auth.ts";
import { BookBalancesPage } from "./pages/BookBalancesPage.ts";
import { BooksPage } from "./pages/BooksPage.ts";
import type { HomeRoute } from "./routes.ts";
import { AppRoute, openBookList, selectBook } from "./routes.ts";

export const AppMessage = UiSchema.TaggedEnum({
    ChangedRoute: { route: AppRoute },
    PickedBooksPage: { bookId: Schema.NonEmptyString },
    RequestedCloseBookBalancesPage: {},
    ClickedBackToBooks: {},
});
export type AppMessage = typeof AppMessage.Type;

const APP_NAME = "My Bkper App";

const titled = (page: string) => `${page} · ${APP_NAME}`;

const homeOf = (route: AppRoute): HomeRoute => (route._tag === "Home" ? route : AppRoute.Home({ search: {} }));

/**
 * The app: the Book list, or the Book the URL selects. `embedded` is true inside a Book, where selecting a Book only
 * replaces the URL. It waits for nothing: each page loads only what it shows.
 */
export const AppNoDeps = Html.component({
    name: "App",
    props: Schema.Struct({ route: AppRoute, embedded: Schema.Boolean }),
    model: Schema.Struct({ route: AppRoute }),
    message: AppMessage,
}).make({
    init: ($) => ({ route: $.props.route }),
    update: {
        ChangedRoute: ($, { route }) => $.evolve({ route }),
        PickedBooksPage: ($, { bookId }) =>
            $.run(selectBook(homeOf($.model.route), bookId, $.props.embedded).pipe(Command.asNoop)),
        RequestedCloseBookBalancesPage: ($) =>
            $.run(selectBook(homeOf($.model.route), undefined, $.props.embedded).pipe(Command.asNoop)),
        ClickedBackToBooks: ($) => $.run(openBookList($.props.embedded).pipe(Command.asNoop)),
    },
    subscriptions: ({ model }) => [
        Router.subscription(AppRoute, model.route, (route) => AppMessage.ChangedRoute({ route })),
    ],
    // The template wraps each page's own title, never this instance's.
    head: ({ model }) => [
        Head.title(model.route._tag === "NotFound" ? titled("Page not found") : APP_NAME),
        Head.titleTemplate(titled),
    ],
    view: (h, model) =>
        h.div.class("app").children(
            AppRoute.match(model.route, {
                Home: ({ search: { bookId } }) =>
                    bookId === undefined
                        ? BooksPage(h, {
                              onEmit: { Picked: ({ bookId }) => AppMessage.PickedBooksPage({ bookId }) },
                          })
                        : BookBalancesPage(h, {
                              key: bookId,
                              props: { bookId },
                              onEmit: { RequestedClose: () => AppMessage.RequestedCloseBookBalancesPage() },
                          }),
                NotFound: () =>
                    Container(h).children(
                        BackToBooks(h, AppMessage.ClickedBackToBooks()),
                        Card(h).children(Notice(h, "Page not found")),
                    ),
            }),
        ),
});

// The root owns the one sign-in its pages share.
export const App = AppNoDeps.pipe(Component.provide(Auth.layer));
