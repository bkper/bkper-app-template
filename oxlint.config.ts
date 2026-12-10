import cloudflare from "@cloudflare/oxlint-config";
import { strict as effect } from "@effect/tsgo/oxlint-presets";
import { defineConfig } from "oxlint";
import type { DummyRuleMap, OxlintOverride } from "oxlint";

interface ImportRestriction {
    readonly regex?: string;
    readonly group?: Array<string>;
    readonly message: string;
}

interface GlobalRestriction {
    readonly name: string;
    readonly message: string;
}

interface Boundary {
    readonly files: Array<string>;
    readonly excludeFiles?: Array<string>;
    readonly imports?: ReadonlyArray<ImportRestriction>;
    readonly globals?: ReadonlyArray<GlobalRestriction>;
}

const effectOnly = ["*", "!effect", "!effect/**", "!./**", "!../**"];

const imports = {
    clientToServer: {
        regex: "^my-bkper-app-server(/|$)|(^|/)server(/|$)",
        message:
            "The client never imports server code: call the app API through client/src/connectors/AppApiClient.ts and put what both sides need in shared/.",
    },
    serverToClient: {
        regex: "^my-bkper-app-client(/|$)|(^|/)client(/|$)",
        message: "The server never imports client code: put what both sides need in shared/.",
    },
    sharedToApp: {
        regex: "^my-bkper-app-(client|server)(/|$)|(^|/)(client|server)(/|$)",
        message: "shared/ is the contract client and server both import, so it never imports either of them.",
    },
    sharedToPackage: {
        group: effectOnly,
        message:
            "shared/ imports only effect, so client and server can both run it: use other packages in client/ or server/.",
    },
    sharedTestToPackage: {
        group: [...effectOnly, "!@effect/vitest", "!vitest"],
        message: "shared/ tests import only effect, @effect/vitest and vitest.",
    },
    webAwesome: {
        regex: String.raw`^@awesome\.me/webawesome(/|$)`,
        message:
            "Only client/src/kit/ imports Web Awesome: register and bind the component in web-awesome.ts with Html.customElement, or in its own kit file when only lazily loaded screens use it, then use it from the kit.",
    },
    clientBkperJs: {
        regex: "^bkper-js(/|$)",
        message:
            "Only client/src/connectors/BkperApi.ts imports bkper-js: add the call to the BkperApi service and reach it through a query.",
    },
    webAuth: {
        regex: "^@bkper/web-auth(/|$)",
        message: "Only client/src/connectors/Auth.ts imports @bkper/web-auth: use the Auth service.",
    },
    clientHttp: {
        regex: "^effect/http(/|$)",
        message:
            "Only connectors reach the network: call the app API through client/src/connectors/AppApiClient.ts, and let main.ts provide the HTTP client.",
    },
    serverBkperJs: {
        regex: "^bkper-js(/|$)",
        message: "Only server/src/connectors/BkperApi.ts imports bkper-js: add the call to the BkperApi service.",
    },
    domainToApp: {
        regex: String.raw`^\.\./|^#`,
        message:
            "client/src/domain/ holds Schemas, errors and pure functions: import packages and sibling domain modules through ./, never other app code.",
    },
    componentToPage: {
        regex: "(^|/)pages(/|$)|^#pages/",
        message:
            "Components never import pages: a page composes components, and the root App picks the page from the route.",
    },
    pageToPage: {
        regex: String.raw`^\./|(^|/)pages(/|$)|^#pages/`,
        message:
            "A page never imports another page: move shared view code to client/src/components/ and emit an event so the root App changes the route.",
    },
} satisfies Record<string, ImportRestriction>;

const routerOwnsUrl =
    "The Router owns the URL: read it with Router.currentRoute and change it with Router commands, as client/src/routes.ts does.";

const onlyConnectorsReachTheNetwork =
    "Only connectors reach the network: add the call to a service in client/src/connectors/ or server/src/connectors/.";

const network = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource"].map((name) => ({
    name,
    message: onlyConnectorsReachTheNetwork,
}));

const restrict = (names: ReadonlyArray<string>, message: string) => names.map((name) => ({ name, message }));

const browser = [
    ...restrict(
        ["window", "document"],
        "Effect UI owns the page: take an element with a Mount, follow page events with HtmlSubscription or a subscription, and set the title in the page's head.",
    ),
    ...restrict(
        ["localStorage", "sessionStorage", "indexedDB"],
        "Browser storage is outside data: add a service in client/src/connectors/.",
    ),
    ...restrict(
        ["setTimeout", "setInterval", "requestAnimationFrame"],
        "Time goes through Effect, so tests control it: use Effect.sleep, a Schedule or a subscription.",
    ),
];

const globals = {
    date: {
        name: "Date",
        message:
            "Use DateTime from effect: it reads the Clock, so tests control time with TestClock, and handles time zones and calendar math. Connectors convert outside dates.",
    },
    location: {
        name: "location",
        message: routerOwnsUrl,
    },
    history: {
        name: "history",
        message: routerOwnsUrl,
    },
    console: {
        name: "console",
        message: "Log with Effect.log or Effect.logError, so logs go through Effect's logger.",
    },
} satisfies Record<string, GlobalRestriction>;

const clientImports = [
    imports.clientToServer,
    imports.webAwesome,
    imports.clientBkperJs,
    imports.webAuth,
    imports.clientHttp,
];
const without = (restrictions: ReadonlyArray<ImportRestriction>, ...allowed: ReadonlyArray<ImportRestriction>) =>
    restrictions.filter((restriction) => !allowed.includes(restriction));

// An override replaces a rule's options for the files it matches, and the last matching override wins: each boundary
// lists every restriction of its files, and narrower boundaries follow wider ones. A negated `group` stops oxlint from
// checking the patterns after it, so it comes last.
const boundaries: ReadonlyArray<Boundary> = [
    {
        files: ["shared/src/**"],
        imports: [imports.sharedToApp, imports.sharedToPackage],
        globals: [...network, globals.date, globals.console],
    },
    { files: ["shared/src/**/*.test.ts"], imports: [imports.sharedToApp, imports.sharedTestToPackage] },
    {
        files: ["server/src/**"],
        imports: [imports.serverToClient, imports.serverBkperJs],
        globals: [...network, globals.date, globals.console],
    },
    { files: ["server/src/connectors/**"], globals: [globals.console] },
    { files: ["server/src/connectors/BkperApi{,.test}.ts"], imports: [imports.serverToClient] },
    {
        files: ["client/src/**"],
        imports: clientImports,
        globals: [...network, ...browser, globals.date, globals.location, globals.history, globals.console],
    },
    { files: ["client/src/domain/**"], imports: [...clientImports, imports.domainToApp] },
    { files: ["client/src/components/**"], imports: [...clientImports, imports.componentToPage] },
    {
        files: ["client/src/pages/**"],
        excludeFiles: ["client/src/pages/**/*.test.ts"],
        imports: [...clientImports, imports.pageToPage],
    },
    // The entry mounts the App on the page and provides the HTTP client, and tests drive the page and fake responses.
    {
        files: ["client/src/main.ts", "client/src/**/*.test.ts"],
        imports: without(clientImports, imports.clientHttp),
        globals: [...network, globals.date, globals.location, globals.history, globals.console],
    },
    { files: ["client/src/kit/**"], imports: without(clientImports, imports.webAwesome) },
    {
        files: ["client/src/connectors/**"],
        imports: without(clientImports, imports.clientHttp),
        globals: [globals.location, globals.history, globals.console],
    },
    {
        files: ["client/src/connectors/BkperApi{,.test}.ts"],
        imports: without(clientImports, imports.clientBkperJs, imports.clientHttp),
    },
    {
        files: ["client/src/connectors/Auth{,.test}.ts"],
        imports: without(clientImports, imports.webAuth, imports.clientHttp),
        // @bkper/web-auth needs the page's origin, and reading `window.location.origin` leaves the URL to the Router.
        globals: [globals.history, globals.console],
    },
];

const boundaryOverride = (boundary: Boundary): OxlintOverride => {
    const rules: DummyRuleMap = {};
    if (boundary.imports !== undefined) {
        rules["no-restricted-imports"] = ["error", { patterns: [...boundary.imports] }];
    }
    if (boundary.globals !== undefined) {
        rules["no-restricted-globals"] = [
            "error",
            { checkGlobalObject: true, globalObjects: ["document"], globals: [...boundary.globals] },
        ];
    }
    const override: OxlintOverride = { files: boundary.files, rules };
    if (boundary.excludeFiles !== undefined) {
        override.excludeFiles = boundary.excludeFiles;
    }
    return override;
};

export default defineConfig({
    extends: [cloudflare, effect],
    env: cloudflare.env,
    ignorePatterns: [
        ...cloudflare.ignorePatterns,
        "dist/**",
        ".agents/**",
        // Generated by `bkper app build`.
        "env.d.ts",
    ],
    options: { typeAware: true, typeCheck: true },
    rules: {
        // `effect/http`, `effect/http-api`, `effect/ui` and `effect/reactivity` are used on purpose, though Effect marks
        // them unstable.
        "effecttsgo/unstable-api-usage": "off",
        // Each awaited request waits for the one before it. oxlint's message says to collect the promises and run them in
        // parallel with Promise.all; in Effect code, batch requests or pass `concurrency` to Effect.forEach or Effect.all.
        // A loop that must stay sequential, such as cursor pagination, disables the rule on that line with its reason.
        "no-await-in-loop": "error",
    },
    overrides: [
        {
            // Command-line tools, whose output is what they print.
            files: ["scripts/**"],
            rules: { "no-console": "off" },
        },
        {
            // Effect UI DevTools ships only as an experimental API, and runs in the local dev server, never in a build.
            files: ["client/vite.config.ts"],
            rules: { "effecttsgo/experimental-api-usage": "off" },
        },
        ...boundaries.map(boundaryOverride),
    ],
});
