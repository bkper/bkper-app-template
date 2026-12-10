import { BackToBooks, Container, LoadingCard, Notice, Panel } from "#components/Panel";
import { LoadFailed } from "#domain/LoadFailed";
import { GetBookBalances } from "#queries/GetBookBalances";
import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import type { BalanceSummary } from "my-bkper-app-shared/domain/BalanceSummary";
import { AppApiClient } from "../connectors/AppApiClient.ts";
import { Auth } from "../connectors/Auth.ts";

export const BookBalancesPageMessage = UiSchema.TaggedEnum({
    ClickedBackToBooks: {},
});
export type BookBalancesPageMessage = typeof BookBalancesPageMessage.Type;

export const BookBalancesPageEvents = UiSchema.TaggedEnum({
    RequestedClose: {},
});
export type BookBalancesPageEvents = typeof BookBalancesPageEvents.Type;

const UNNAMED_BOOK = "Selected book";

const BalanceRow = (h: Html.H<BookBalancesPageMessage>, balance: BalanceSummary) =>
    h.div
        .class("balance-row")
        .children(
            h.span.class("balance-name").children(balance.name),
            h.span.class("balance-value").children(balance.cumulativeBalanceText),
        );

/** The selected Book's Accounts and their balances. */
export const BookBalancesPageNoDeps = Html.component({
    name: "BookBalancesPage",
    props: Schema.Struct({ bookId: Schema.NonEmptyString }),
    model: Schema.Struct({}),
    message: BookBalancesPageMessage,
    events: BookBalancesPageEvents,
    queries: { balances: { query: GetBookBalances, args: ({ props }) => ({ bookId: props.bookId }) } },
}).make({
    init: () => ({}),
    update: {
        ClickedBackToBooks: ($) => $.emit(BookBalancesPageEvents.RequestedClose()),
    },
    head: ({ queries }) => [
        Head.title(
            AsyncResult.isSuccess(queries.balances)
                ? (queries.balances.value.book.name ?? UNNAMED_BOOK)
                : "Book balances",
        ),
    ],
    view: (h) =>
        Container(h).children(
            BackToBooks(h, BookBalancesPageMessage.ClickedBackToBooks()),
            AsyncResult.match(h.queries.balances, {
                onInitial: () => LoadingCard(h),
                onFailure: ({ cause }) =>
                    Panel(h, {
                        eyebrow: "Book balances",
                        title: "Could not load selected book",
                        subtitle: h.props.bookId,
                    }).children(Notice(h, LoadFailed.messageOf(cause), "danger")),
                onSuccess: ({ value }) =>
                    Panel(h, {
                        eyebrow: "Book balances",
                        title: value.book.name ?? UNNAMED_BOOK,
                        subtitle: "Accounts",
                    }).children(
                        value.balances.length === 0
                            ? Notice(h, "No accounts found")
                            : h.div
                                  .class("balance-list")
                                  .children(value.balances.map((balance) => BalanceRow(h, balance))),
                    ),
            }),
        ),
});

export const BookBalancesPage = BookBalancesPageNoDeps.pipe(
    Component.provide(GetBookBalances.layer.pipe(Layer.provide(AppApiClient.layer), Layer.provide(Auth.layer))),
);
