// @vitest-environment happy-dom
import { afterEach, assert, describe, it } from "@effect/vitest";
import { Deferred, Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { vi } from "vitest";
import { App } from "./App.ts";
import { AppRoute } from "./routes.ts";

const BOOKS = [
    { id: "book-1", name: "Main Book" },
    { id: "book-2", name: "Savings" },
];

const balancesOf = (bookId: string) => {
    const book = BOOKS.find((candidate) => candidate.id === bookId);
    return book === undefined
        ? Response.json(
              { success: false, error: { code: "404", message: `Book NOT found! ID: ${bookId}` } },
              { status: 404 },
          )
        : Response.json({
              book,
              balances: [{ name: `${book.name} Cash`, cumulativeBalanceText: "10.00" }],
          });
};

const signInRequests: Array<string> = [];

/** Bkper as the browser reaches it: sign-in through the page's `/auth/refresh`, and Bkper's REST API. */
const answerBkper = (
    refresh: () => Response,
    user: () => Promise<Response> = async () => Response.json({ name: "Ada" }),
) =>
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
        const request = new Request(input, init);
        const { pathname } = new URL(request.url);
        if (pathname === "/auth/refresh") {
            signInRequests.push(request.url);
            return refresh();
        }
        if (pathname === "/v5/user") {
            return user();
        }
        if (pathname === "/v5/books/") {
            return Response.json({ items: BOOKS });
        }
        return new Response(null, { status: 404 });
    });

const signedIn = () => Response.json({ accessToken: "token-1" });

const neverAnswers = () => new Promise<Response>(() => {});

/** The app's own API, answering each Book's balances once `gate` lets that Book through. */
const AppApiServer = (gate: (bookId: string) => Effect.Effect<void> = () => Effect.void) =>
    Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request) => {
            const bookId = /^\/api\/v1\/books\/([^/]+)\/balances$/.exec(
                new URL(request.url, "https://app.test").pathname,
            )?.[1];
            return bookId === undefined
                ? Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: 404 })))
                : Effect.as(gate(bookId), HttpClientResponse.fromWeb(request, balancesOf(bookId)));
        }),
    );

const mount = (embedded: boolean) =>
    HtmlPlay.make(
        App,
        Effect.map(Router.currentRoute(AppRoute), (route) => ({ route, embedded })),
    );

const withApp = (history: Router.History, server = AppApiServer()) =>
    Effect.provide(
        Layer.mergeAll(Router.memory({ routes: AppRoute, history }), server).pipe(Layer.provideMerge(TestHost.layer())),
    );

const bookList = Locator.text("Select a book to continue");
const heading = (name: string) => HtmlLocator.role("heading", { name });
const back = Locator.text("← Back to books");

afterEach(() => {
    vi.restoreAllMocks();
    signInRequests.length = 0;
});

describe("App", () => {
    it.effect("signs in, lists the Books, and shows the picked Book's balances", () => {
        const history = Router.memoryHistory("/");
        return Effect.gen(function* () {
            answerBkper(signedIn);
            const play = yield* mount(false);

            yield* play.expect(heading("Hello, Ada!")).toExist();
            yield* play.expect(bookList).toExist();
            yield* play.click(Locator.text("Savings"));

            yield* play.expect(heading("Savings")).toExist();
            yield* play.expect(Locator.text("Savings Cash")).toExist();
            assert.deepStrictEqual(history.entries(), ["/", "/?bookId=book-2"]);
            assert.lengthOf(signInRequests, 1);
        }).pipe(withApp(history));
    });

    it.effect("lists the Books and shows a Book while the person's name is still loading", () => {
        const history = Router.memoryHistory("/");
        return Effect.gen(function* () {
            answerBkper(signedIn, neverAnswers);
            const play = yield* mount(false);

            yield* play.expect(heading("Hello!")).toExist();
            yield* play.click(Locator.text("Savings"));
            yield* play.expect(Locator.text("Savings Cash")).toExist();
        }).pipe(withApp(history));
    });

    it.effect("follows Back and Forward, and the in-app way back adds an entry", () => {
        const history = Router.memoryHistory("/");
        return Effect.gen(function* () {
            answerBkper(signedIn);
            const play = yield* mount(false);

            yield* play.click(Locator.text("Main Book"));
            yield* play.expect(heading("Main Book")).toExist();

            history.go(-1);
            yield* play.expect(bookList).toExist();
            assert.strictEqual(history.current().url, "/");

            history.go(1);
            yield* play.expect(Locator.text("Main Book Cash")).toExist();
            assert.strictEqual(history.current().url, "/?bookId=book-1");

            yield* play.click(back);
            yield* play.expect(bookList).toExist();
            assert.deepStrictEqual(history.entries(), ["/", "/?bookId=book-1", "/"]);
        }).pipe(withApp(history));
    });

    it.effect("only replaces the URL when embedded in a Book, so Back stays the Book's", () => {
        const history = Router.memoryHistory("/");
        return Effect.gen(function* () {
            answerBkper(signedIn);
            const play = yield* mount(true);

            yield* play.click(Locator.text("Main Book"));
            yield* play.expect(Locator.text("Main Book Cash")).toExist();
            assert.deepStrictEqual(history.entries(), ["/?bookId=book-1"]);

            yield* play.click(back);
            yield* play.expect(bookList).toExist();
            assert.deepStrictEqual(history.entries(), ["/"]);
        }).pipe(withApp(history));
    });

    it.effect("opens on the Book the URL selects, and shows why an unknown one could not load", () => {
        const history = Router.memoryHistory("/?bookId=missing");
        return Effect.gen(function* () {
            answerBkper(signedIn);
            const play = yield* mount(false);

            yield* play.expect(heading("Could not load selected book")).toExist();
            yield* play.expect(Locator.tag("wa-callout")).toHaveText("Book NOT found! ID: missing");

            yield* play.click(back);
            yield* play.expect(heading("Hello, Ada!")).toExist();
            assert.deepStrictEqual(history.entries(), ["/?bookId=missing", "/"]);
        }).pipe(withApp(history));
    });

    it.effect("shows a safe message, never the error, when sign-in fails", () => {
        const history = Router.memoryHistory("/?bookId=book-1");
        return Effect.gen(function* () {
            answerBkper(() => new Response("secret session detail", { status: 500 }));
            const play = yield* mount(false);

            yield* play
                .expect(Locator.tag("wa-callout"))
                .toHaveText("Could not load your Bkper data. Please reload and try again.");
            yield* play.expect(Locator.text("secret session detail", { exact: false })).toBeAbsent();
            yield* play.expect(heading("Could not load selected book")).toExist();
        }).pipe(withApp(history));
    });

    it.effect("names each page in the title the browser shows and the Router announces", () => {
        const history = Router.memoryHistory("/");
        return Effect.gen(function* () {
            answerBkper(signedIn);
            const play = yield* mount(false);

            yield* play.expect(bookList).toExist();
            assert.strictEqual(play.root.head().title, "Books · My Bkper App");

            yield* play.click(Locator.text("Savings"));
            yield* play.expect(Locator.text("Savings Cash")).toExist();
            assert.strictEqual(play.root.head().title, "Savings · My Bkper App");
        }).pipe(withApp(history));
    });

    it.effect("names a page it cannot find", () => {
        const history = Router.memoryHistory("/nowhere");
        return Effect.gen(function* () {
            answerBkper(signedIn);
            const play = yield* mount(false);

            yield* play.expect(Locator.text("Page not found")).toExist();
            assert.strictEqual(play.root.head().title, "Page not found · My Bkper App");
        }).pipe(withApp(history));
    });

    it.effect("leads from a page it cannot find back to the Book list", () => {
        const history = Router.memoryHistory("/nowhere");
        return Effect.gen(function* () {
            answerBkper(signedIn);
            const play = yield* mount(false);

            yield* play.click(back);
            yield* play.expect(bookList).toExist();
            assert.deepStrictEqual(history.entries(), ["/nowhere", "/"]);
        }).pipe(withApp(history));
    });

    it.effect("only replaces the URL when leaving a page it cannot find inside a Book", () => {
        const history = Router.memoryHistory("/nowhere");
        return Effect.gen(function* () {
            answerBkper(signedIn);
            const play = yield* mount(true);

            yield* play.click(back);
            yield* play.expect(bookList).toExist();
            assert.deepStrictEqual(history.entries(), ["/"]);
        }).pipe(withApp(history));
    });

    it.effect("keeps showing the latest Book when an earlier one answers last", () => {
        const history = Router.memoryHistory("/");
        const slowBook = Deferred.makeUnsafe<void>();
        const server = AppApiServer((bookId) => (bookId === "book-1" ? Deferred.await(slowBook) : Effect.void));
        return Effect.gen(function* () {
            answerBkper(signedIn);
            const play = yield* mount(false);

            yield* play.click(Locator.text("Main Book"));
            yield* play.expect(HtmlLocator.role("status")).toHaveText("Loading...");
            yield* play.click(back);
            yield* play.click(Locator.text("Savings"));
            yield* play.expect(Locator.text("Savings Cash")).toExist();

            yield* Deferred.succeed(slowBook, undefined);
            yield* play.expect(heading("Savings")).toExist();
            yield* play.expect(Locator.text("Main Book Cash")).toBeAbsent();
        }).pipe(withApp(history, server));
    });
});
