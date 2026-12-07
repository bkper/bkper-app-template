import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync } from "node:zlib";

/** The most JavaScript the first screen may load, brotli-compressed at Node's default quality (11), in bytes. */
export const BUNDLE_BUDGET_BYTES = 210_000;

const CLIENT_DIST = "dist/client";

export interface BundleBudget {
    readonly files: ReadonlyArray<string>;
    readonly bytes: number;
    readonly limit: number;
    readonly failures: ReadonlyArray<string>;
}

function pathFromRoot(value: string | URL | undefined): string {
    if (value === undefined || value === "") {
        return fileURLToPath(new URL("..", import.meta.url));
    }

    return typeof value === "string" ? resolve(value) : fileURLToPath(value);
}

const kB = (bytes: number) => `${(bytes / 1000).toFixed(1)} kB`;

const attribute = (tag: string, name: string) =>
    tag
        .match(new RegExp(String.raw`\b${name}\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))`, "i"))
        ?.slice(1)
        .find(Boolean);

/** The app's own scripts index.html loads before the first screen: its scripts and their modulepreloads. */
function initialScripts(html: string): Array<string> {
    const scripts = Array.from(html.matchAll(/<script\b[^>]*>/gi), ([tag]) => attribute(tag, "src"));
    const preloads = Array.from(html.matchAll(/<link\b[^>]*>/gi), ([tag]) =>
        attribute(tag, "rel")?.toLowerCase() === "modulepreload" ? attribute(tag, "href") : undefined,
    );
    const local = [...scripts, ...preloads].filter(
        (source): source is string => source !== undefined && !/^(?:[a-z]+:)?\/\//i.test(source),
    );
    return [...new Set(local)];
}

const overBudget = (bytes: number, limit: number) =>
    [
        `The JavaScript the first screen loads is ${kB(bytes)} brotli, above its budget of ${kB(limit)}.`,
        "Keep the first screen's code small:",
        "  - load code for later screens lazily, with Component.lazy, so it ships in its own chunk;",
        "  - avoid heavy dependencies, or import only the parts the app uses;",
        "  - raise the limit only as a deliberate change: update BUNDLE_BUDGET_BYTES in scripts/check-bundle-budget.ts",
        "    and explain in the commit why the first screen needs the code.",
    ].join("\n");

export async function checkBundleBudget(
    projectRootInput?: string | URL,
    limit: number = BUNDLE_BUDGET_BYTES,
): Promise<BundleBudget> {
    const dist = join(pathFromRoot(projectRootInput), CLIENT_DIST);
    const html = await readFile(join(dist, "index.html"), "utf8").catch(() => undefined);
    if (html === undefined) {
        return {
            files: [],
            bytes: 0,
            limit,
            failures: [`Missing ${CLIENT_DIST}/index.html: run bun run build:client first`],
        };
    }

    const files = initialScripts(html);
    const sizes = await Promise.all(
        files.map((file) =>
            readFile(join(dist, file)).then(
                (contents) => brotliCompressSync(contents).byteLength,
                () => undefined,
            ),
        ),
    );
    const missing = files.filter((_, index) => sizes[index] === undefined);
    const bytes = sizes.reduce<number>((total, size) => total + (size ?? 0), 0);

    const failures = [
        ...missing.map((file) => `Missing ${join(CLIENT_DIST, file)}, which ${CLIENT_DIST}/index.html loads`),
        ...(bytes > limit ? [overBudget(bytes, limit)] : []),
    ];
    return { files, bytes, limit, failures };
}

if (import.meta.main) {
    const budget = await checkBundleBudget();
    console.log(
        `First screen JavaScript: ${kB(budget.bytes)} brotli (quality 11) of a ${kB(budget.limit)} budget, in ${budget.files.join(", ")}`,
    );
    if (budget.failures.length > 0) {
        console.error(budget.failures.join("\n\n"));
        process.exit(1);
    }
}
