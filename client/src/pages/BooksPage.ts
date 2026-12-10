import { Card, Container, LoadingCard, Notice, Panel } from "#components/Panel";
import type { BookListItem } from "#domain/BookListItem";
import { LoadFailed } from "#domain/LoadFailed";
import { ListBooks } from "#queries/ListBooks";
import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Auth } from "../connectors/Auth.ts";
import { BkperApi } from "../connectors/BkperApi.ts";
import { WaButton } from "../kit/web-awesome.ts";

export const BooksPageMessage = UiSchema.TaggedEnum({
    ClickedBook: { bookId: Schema.NonEmptyString },
});
export type BooksPageMessage = typeof BooksPageMessage.Type;

export const BooksPageEvents = UiSchema.TaggedEnum({
    Picked: { bookId: Schema.NonEmptyString },
});
export type BooksPageEvents = typeof BooksPageEvents.Type;

const BookButton = (h: Html.H<BooksPageMessage>, book: BookListItem) =>
    WaButton(h)
        .key(book.id)
        .class("book-button")
        .variant("neutral")
        .appearance("outlined")
        .on("click", BooksPageMessage.ClickedBook({ bookId: book.id }))
        .children(
            h.span
                .class("book-button-content")
                .children(h.span.class("book-name").children(book.name), h.span.class("hint").children("Open")),
        );

/** The Books the signed-in person can open, to pick one. */
export const BooksPageNoDeps = Html.component({
    name: "BooksPage",
    props: Schema.Struct({ displayName: Schema.String }),
    model: Schema.Struct({}),
    message: BooksPageMessage,
    events: BooksPageEvents,
    queries: { books: { query: ListBooks, args: () => ({}) } },
}).make({
    init: () => ({}),
    update: {
        ClickedBook: ($, { bookId }) => $.emit(BooksPageEvents.Picked({ bookId })),
    },
    head: () => [Head.title("Books")],
    view: (h) =>
        Container(h).children(
            AsyncResult.match(h.queries.books, {
                onInitial: () => LoadingCard(h),
                onFailure: ({ cause }) => Card(h).children(Notice(h, LoadFailed.messageOf(cause), "danger")),
                onSuccess: ({ value: books }) =>
                    Panel(h, {
                        eyebrow: "My Bkper App",
                        title: `Hello, ${h.props.displayName}!`,
                        subtitle: "Select a book to continue",
                    }).children(
                        books.length === 0
                            ? Notice(h, "No books found")
                            : h.div.class("book-list").children(books.map((book) => BookButton(h, book))),
                    ),
            }),
        ),
});

export const BooksPage = BooksPageNoDeps.pipe(
    Component.provide(ListBooks.layer.pipe(Layer.provide(BkperApi.layer), Layer.provide(Auth.layer))),
);
