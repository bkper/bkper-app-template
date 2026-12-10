import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Option, Schema } from "effect";

const REQUIRED_CLIENT_DEPENDENCIES = ["@awesome.me/webawesome", "@bkper/web-design", "@bkper/web-components"] as const;
const decodeClientPackage = Schema.decodeUnknownOption(
    Schema.fromJsonString(
        Schema.Struct({ dependencies: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)) }),
    ),
);
const APP_ENTRY = "/src/main.ts";
const THEME_INIT = "@bkper/web-components/theme-init.global.js";
const BUILT_INDEX = "dist/client/index.html";
const WEB_AWESOME_KIT = "client/src/kit/web-awesome.ts";
const REQUIRED_SKILL_FILES = [
    ".agents/skills/webawesome/SKILL.md",
    ".agents/skills/webawesome-design/SKILL.md",
] as const;

function pathFromRoot(value: string | URL | undefined): string {
    if (value === undefined || value === "") {
        return fileURLToPath(new URL("..", import.meta.url));
    }

    return typeof value === "string" ? resolve(value) : fileURLToPath(value);
}

async function readTextFile(projectRoot: string, relativePath: string): Promise<string | undefined> {
    try {
        return await readFile(join(projectRoot, relativePath), "utf8");
    } catch {
        return undefined;
    }
}

async function checkClientDependencies(projectRoot: string): Promise<Array<string>> {
    const packageJson = await readTextFile(projectRoot, "client/package.json");
    if (!packageJson) {
        return ["Missing client/package.json"];
    }

    const parsed = decodeClientPackage(packageJson);
    if (Option.isNone(parsed)) {
        return ["client/package.json must contain a JSON object with an object of dependencies"];
    }

    const dependencies = parsed.value.dependencies ?? {};

    return REQUIRED_CLIENT_DEPENDENCIES.flatMap((dependency) =>
        typeof dependencies[dependency] === "string" ? [] : [`Missing client/package.json dependency ${dependency}`],
    );
}

function missingSkillMessage(relativePath: string): string {
    return [
        `Missing ${relativePath}`,
        "",
        "Run:",
        "  bun run agent:skills",
        "",
        "Agents changing UI should load:",
        "  .agents/skills/webawesome/SKILL.md",
        "  .agents/skills/webawesome-design/SKILL.md",
    ].join("\n");
}

async function checkSyncedSkills(projectRoot: string): Promise<Array<string>> {
    const failures = await Promise.all(
        REQUIRED_SKILL_FILES.map(async (relativePath) =>
            (await readTextFile(projectRoot, relativePath)) === undefined ? [missingSkillMessage(relativePath)] : [],
        ),
    );

    return failures.flat();
}

async function checkStyleImports(projectRoot: string): Promise<Array<string>> {
    const styles = await readTextFile(projectRoot, "client/src/styles.css");
    if (styles === undefined) {
        return ["Missing client/src/styles.css"];
    }

    const failures: Array<string> = [];

    if (!styles.includes("@awesome.me/webawesome/dist/styles/themes/")) {
        failures.push("client/src/styles.css must import Web Awesome theme CSS");
    }

    if (!styles.includes("@bkper/web-design")) {
        failures.push("client/src/styles.css must import @bkper/web-design");
    }

    return failures;
}

function getScriptSources(html: string): Array<string> {
    const scriptTags = html.matchAll(/<script\b[^>]*>/gi);
    const sources: Array<string> = [];

    for (const match of scriptTags) {
        const tag = match[0];
        const sourceMatch = tag.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
        const source = sourceMatch?.[1] ?? sourceMatch?.[2] ?? sourceMatch?.[3];

        if (source) {
            sources.push(source);
        }
    }

    return sources;
}

async function checkThemeInitOrder(projectRoot: string): Promise<Array<string>> {
    const html = await readTextFile(projectRoot, "client/index.html");
    if (html === undefined) {
        return ["Missing client/index.html"];
    }

    const scriptSources = getScriptSources(html);
    const themeInitIndex = scriptSources.indexOf(THEME_INIT);
    const appModuleIndex = scriptSources.indexOf(APP_ENTRY);

    if (themeInitIndex < 0 || appModuleIndex < 0 || themeInitIndex > appModuleIndex) {
        return [
            `client/index.html must load ${THEME_INIT} before ${APP_ENTRY}: client/vite.config.ts inlines it from the installed package.`,
        ];
    }

    return [];
}

async function checkBuiltScripts(projectRoot: string): Promise<Array<string>> {
    const html = await readTextFile(projectRoot, BUILT_INDEX);
    if (html === undefined) {
        return [`Missing ${BUILT_INDEX}: run bun run build:client first`];
    }

    const outside = getScriptSources(html).filter((source) => !/^\/assets\/[^/]+\.js$/.test(source));
    if (outside.length > 0) {
        return [
            [
                `${BUILT_INDEX} must load only scripts Vite built under /assets/, but loads ${outside.join(", ")}.`,
                "Import code from the app's modules, so it is served from the app's origin and cached by its content hash.",
            ].join("\n"),
        ];
    }

    return [];
}

async function checkStaticShell(projectRoot: string): Promise<Array<string>> {
    const html = await readTextFile(projectRoot, "client/index.html");
    if (html === undefined) {
        return [];
    }

    const app = html.match(/<(\w+)\b[^>]*\bid\s*=\s*(["']?)app\2(?=[\s/>])[^>]*>(\s*<\/\1\s*>)?/i);
    if (app === null) {
        return ['client/index.html must have the element the app mounts in, <div id="app">'];
    }

    if (app[3] !== undefined) {
        return [
            [
                "#app in client/index.html is empty, so nothing shows until the app's script has loaded and run.",
                "Keep a static shell of the app's first screen in it: plain HTML styled by client/src/styles.css, with no wa-* elements,",
                "since they are not defined before the script runs. The app replaces the shell when it mounts.",
            ].join("\n"),
        ];
    }

    return [];
}

async function checkWebAwesomeKit(projectRoot: string): Promise<Array<string>> {
    const kit = await readTextFile(projectRoot, WEB_AWESOME_KIT);
    if (kit === undefined) {
        return [`Missing ${WEB_AWESOME_KIT}: it registers and binds the Web Awesome components the client uses`];
    }

    const failures: Array<string> = [];

    if (!kit.includes("@awesome.me/webawesome/dist/components/")) {
        failures.push(`${WEB_AWESOME_KIT} must import the Web Awesome components it binds`);
    }

    if (!/Html\.customElement\(\s*\{\s*tag:\s*["']wa-[a-z0-9-]+["']/.test(kit)) {
        failures.push(`${WEB_AWESOME_KIT} must bind at least one Web Awesome component (tag: "wa-*")`);
    }

    return failures;
}

export async function checkUiBaseline(projectRootInput?: string | URL): Promise<Array<string>> {
    const projectRoot = pathFromRoot(projectRootInput);
    const failures = await Promise.all([
        checkClientDependencies(projectRoot),
        checkSyncedSkills(projectRoot),
        checkStyleImports(projectRoot),
        checkThemeInitOrder(projectRoot),
        checkBuiltScripts(projectRoot),
        checkStaticShell(projectRoot),
        checkWebAwesomeKit(projectRoot),
    ]);

    return failures.flat();
}

if (import.meta.main) {
    const failures = await checkUiBaseline();
    if (failures.length > 0) {
        console.error(failures.join("\n\n"));
        process.exit(1);
    }
}
