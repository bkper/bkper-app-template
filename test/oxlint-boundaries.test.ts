import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Schema } from "effect";
import type { DummyRuleMap } from "oxlint";
import config from "../oxlint.config.ts";

type BoundaryRule = "no-restricted-imports" | "no-restricted-globals" | "no-await-in-loop";

const OXLINT = fileURLToPath(new URL("../node_modules/.bin/oxlint", import.meta.url));

const LintReport = Schema.fromJsonString(
    Schema.Struct({
        diagnostics: Schema.Array(Schema.Struct({ code: Schema.String, filename: Schema.String })),
    }),
);

const violations: ReadonlyArray<{ readonly rule: BoundaryRule; readonly path: string; readonly source: string }> = [
    { rule: "no-restricted-imports", path: "shared/src/domain/UsesZod.ts", source: 'import "zod";' },
    { rule: "no-restricted-imports", path: "shared/src/domain/UsesZod.test.ts", source: 'import "zod";' },
    {
        rule: "no-restricted-imports",
        path: "shared/src/api/UsesClient.ts",
        source: 'import "../../../client/src/routes.ts";',
    },
    { rule: "no-restricted-imports", path: "client/src/UsesServer.ts", source: 'import "../../server/src/routes.ts";' },
    { rule: "no-restricted-imports", path: "server/src/UsesClient.ts", source: 'import "my-bkper-app-client/App";' },
    { rule: "no-restricted-imports", path: "client/src/domain/UsesQuery.ts", source: 'import "#queries/ListBooks";' },
    {
        rule: "no-restricted-imports",
        path: "client/src/components/UsesPage.ts",
        source: 'import "../pages/BooksPage.ts";',
    },
    { rule: "no-restricted-imports", path: "client/src/pages/OtherPage.ts", source: 'import "./BooksPage.ts";' },
    {
        rule: "no-restricted-imports",
        path: "client/src/components/UsesWebAwesome.ts",
        source: 'import "@awesome.me/webawesome/dist/components/button/button.js";',
    },
    { rule: "no-restricted-imports", path: "client/src/queries/UsesBkperJs.ts", source: 'import "bkper-js";' },
    {
        rule: "no-restricted-imports",
        path: "client/src/connectors/UsesWebAuth.ts",
        source: 'import "@bkper/web-auth";',
    },
    { rule: "no-restricted-imports", path: "server/src/services/UsesBkperJs.ts", source: 'import "bkper-js";' },
    { rule: "no-restricted-imports", path: "client/src/queries/UsesHttp.ts", source: 'import "effect/http";' },
    {
        rule: "no-restricted-globals",
        path: "client/src/components/OpensSocket.ts",
        source: 'export const open = () => new WebSocket("wss://example.com");',
    },
    {
        rule: "no-restricted-globals",
        path: "client/src/components/QueriesDocument.ts",
        source: 'export const app = () => document.querySelector("#app");',
    },
    {
        rule: "no-restricted-globals",
        path: "client/src/pages/Stores.ts",
        source: 'export const save = () => localStorage.setItem("key", "value");',
    },
    {
        rule: "no-restricted-globals",
        path: "client/src/components/Waits.ts",
        source: "export const wait = (done: () => void) => setTimeout(done, 10);",
    },
    ...["client/src/domain", "server/src/services", "shared/src/domain"].map((folder) => ({
        rule: "no-restricted-globals" as const,
        path: `${folder}/ReadsDate.ts`,
        source: "export const now = () => Date.now();",
    })),
    {
        rule: "no-restricted-globals",
        path: "client/src/queries/Fetches.ts",
        source: 'export const ping = () => fetch("/api/v1/ping");',
    },
    {
        rule: "no-restricted-globals",
        path: "server/src/services/Fetches.ts",
        source: 'export const ping = () => globalThis.fetch("https://example.com");',
    },
    {
        rule: "no-restricted-globals",
        path: "client/src/pages/ReadsLocation.ts",
        source: "export const href = () => location.href;",
    },
    {
        rule: "no-restricted-globals",
        path: "client/src/connectors/ReadsOrigin.ts",
        source: "export const origin = () => window.location.origin;",
    },
    {
        rule: "no-restricted-globals",
        path: "client/src/GoesBack.ts",
        source: "export const back = () => history.back();",
    },
    {
        rule: "no-restricted-globals",
        path: "server/src/services/Logs.ts",
        source: 'export const log = () => console.log("checked");',
    },
    ...["client/src/queries", "server/src/services", "shared/src/domain", "scripts"].map((folder) => ({
        rule: "no-await-in-loop" as const,
        path: `${folder}/AwaitsInLoop.ts`,
        source: [
            "export const loadAll = async (load: (id: string) => Promise<string>, ids: Array<string>) => {",
            "    const loaded: Array<string> = [];",
            "    for (const id of ids) {",
            "        loaded.push(await load(id));",
            "    }",
            "    return loaded;",
            "};",
        ].join("\n"),
    })),
];

const allowed = {
    "shared/src/api/AppApi.ts": 'import "effect";\nimport "effect/http-api";\nimport "../domain/BookBalances.ts";',
    "shared/src/api/AppApi.test.ts": 'import "@effect/vitest";\nimport "./AppApi.ts";',
    "client/src/domain/LoadFailed.ts": 'import "effect";\nimport "./UserProfile.ts";',
    "client/src/pages/BooksPage.ts": [
        'import "#components/Panel";',
        'import "#queries/ListBooks";',
        'import "../connectors/Auth.ts";',
        'import "../kit/web-awesome.ts";',
        'import "my-bkper-app-shared/domain/BalanceSummary";',
    ].join("\n"),
    "client/src/pages/BooksPage.scene.test.ts": 'import "./BooksPage.ts";',
    "client/src/kit/web-awesome.ts": 'import "@awesome.me/webawesome/dist/components/button/button.js";',
    "client/src/kit/web-awesome-forms.ts": 'import "@awesome.me/webawesome/dist/components/dialog/dialog.js";',
    "client/src/main.ts": 'import "effect/http";\nexport const app = () => document.getElementById("app");',
    "client/src/main.test.ts": 'export const shell = () => document.querySelector("#app");',
    "client/src/App.play.test.ts": 'import "effect/http";',
    "client/src/connectors/AppApiClient.ts": 'import "effect/http";',
    "client/src/connectors/Storage.ts": 'export const savedAt = () => new Date(localStorage.getItem("at") ?? "");',
    "client/src/connectors/BkperApi.ts": 'import "bkper-js";\nexport const get = () => fetch("https://example.com");',
    "client/src/connectors/Auth.ts": 'import "@bkper/web-auth";\nexport const origin = () => window.location.origin;',
    "client/src/routes.test.ts": "const history = { back: () => 1 };\nexport const back = () => history.back();",
    "server/src/connectors/BkperApi.ts": [
        'import "bkper-js";',
        'export const get = () => fetch("https://example.com");',
        'export const created = () => new Date("2026-01-28");',
    ].join("\n"),
} satisfies Record<string, string>;

const boundaryRules = (rules: DummyRuleMap | undefined): DummyRuleMap => {
    const picked: DummyRuleMap = {};
    const imports = rules?.["no-restricted-imports"];
    if (imports !== undefined) {
        picked["no-restricted-imports"] = imports;
    }
    const globals = rules?.["no-restricted-globals"];
    if (globals !== undefined) {
        picked["no-restricted-globals"] = globals;
    }
    const awaitInLoop = rules?.["no-await-in-loop"];
    if (awaitInLoop !== undefined) {
        picked["no-await-in-loop"] = awaitInLoop;
    }
    return picked;
};

const boundariesOnly = {
    categories: { correctness: "off" },
    rules: boundaryRules(config.rules),
    overrides: (config.overrides ?? []).flatMap((override) => {
        const rules = boundaryRules(override.rules);
        return Object.keys(rules).length === 0 ? [] : [{ ...override, rules }];
    }),
};

let root = "";
const codesByFile = new Map<string, Array<string>>();

beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "bkper-oxlint-boundaries-"));
    const files = { ...allowed, ...Object.fromEntries(violations.map(({ path, source }) => [path, source])) };
    await Promise.all(
        Object.entries({ ...files, ".oxlintrc.json": JSON.stringify(boundariesOnly) }).map(async ([path, source]) => {
            await mkdir(dirname(join(root, path)), { recursive: true });
            await writeFile(join(root, path), `${source}\n`);
        }),
    );

    const result = spawnSync(OXLINT, ["-c", ".oxlintrc.json", "-f", "json", "."], { cwd: root, encoding: "utf8" });
    for (const { code, filename } of Schema.decodeSync(LintReport)(result.stdout).diagnostics) {
        codesByFile.set(filename, [...(codesByFile.get(filename) ?? []), code]);
    }
});

afterAll(async () => {
    await rm(root, { recursive: true, force: true });
});

describe("oxlint boundaries", () => {
    it.each(violations)("$rule rejects $path", ({ rule, path }) => {
        expect(codesByFile.get(path)).toEqual([`eslint(${rule})`]);
    });

    it.each(Object.keys(allowed))("allows %s", (path) => {
        expect(codesByFile.get(path)).toBeUndefined();
    });
});
