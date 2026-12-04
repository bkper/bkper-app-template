import "./styles.css";
import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { Router } from "effect/ui";
import { BrowserHost, BrowserRouter } from "effect/ui/html";
import { App } from "./App.ts";
import { AppRoute } from "./routes.ts";

const props = Effect.map(Router.currentRoute(AppRoute), (route) => ({ route, embedded: window.parent !== window }));

/** Mounts the App in place of the static shell that index.html paints before any script runs. */
const mountOverShell = (container: Element) =>
    Layer.effectDiscard(
        Effect.gen(function* () {
            // BrowserHost adds the App next to what the container holds, so the shell goes once the App is in.
            const shell = Array.from(container.childNodes);
            yield* BrowserHost.mountEffect(App, props, container);
            for (const node of shell) {
                node.remove();
            }
        }),
    );

const Main = Layer.unwrap(Effect.map(Effect.fromNullishOr(document.getElementById("app")), mountOverShell)).pipe(
    Layer.provide([BrowserRouter.layer({ routes: AppRoute }), FetchHttpClient.layer]),
);

Layer.launch(Main).pipe(Effect.runFork);
