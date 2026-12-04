import { afterEach, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { brotliCompressSync } from "node:zlib";
import { checkBundleBudget } from "../scripts/check-bundle-budget";

const ENTRY = "export const entry = 1;\n".repeat(200);
const PRELOADED = "export const shared = 2;\n".repeat(100);
const LAZY = "export const later = 3;\n".repeat(5000);

const tempRoots: Array<string> = [];

async function writeFixtureFile(root: string, path: string, contents: string): Promise<void> {
    const filePath = join(root, path);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, contents);
}

async function createBuiltClient(): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "bkper-bundle-budget-"));
    tempRoots.push(root);
    await Promise.all([
        writeFixtureFile(
            root,
            "dist/client/index.html",
            [
                "<!doctype html>",
                "<html>",
                "<head>",
                '<script src="https://cdn.example/theme-init.global.js"></script>',
                '<script type="module" crossorigin src="/assets/index-abc.js"></script>',
                '<link rel="modulepreload" crossorigin href="/assets/shared-def.js">',
                '<link rel="stylesheet" crossorigin href="/assets/index-abc.css">',
                "</head>",
                '<body><div id="app"></div></body>',
                "</html>",
            ].join("\n"),
        ),
        writeFixtureFile(root, "dist/client/assets/index-abc.js", ENTRY),
        writeFixtureFile(root, "dist/client/assets/shared-def.js", PRELOADED),
        writeFixtureFile(root, "dist/client/assets/later-ghi.js", LAZY),
        writeFixtureFile(root, "dist/client/assets/index-abc.css", "body { margin: 0; }\n"),
    ]);
    return root;
}

const brotliBytes = (contents: string) => brotliCompressSync(contents).byteLength;

afterEach(async () => {
    await Promise.all(tempRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("checkBundleBudget", () => {
    it("sums the brotli size of the entry script and its modulepreloads, not lazy chunks or CSS", async () => {
        const root = await createBuiltClient();

        const budget = await checkBundleBudget(root, 100_000);

        expect(budget.files).toEqual(["/assets/index-abc.js", "/assets/shared-def.js"]);
        expect(budget.bytes).toBe(brotliBytes(ENTRY) + brotliBytes(PRELOADED));
        expect(budget.failures).toEqual([]);
    });

    it("fails above the limit and says how to bring the first screen's code back under it", async () => {
        const root = await createBuiltClient();

        const budget = await checkBundleBudget(root, 10);
        const message = budget.failures.join("\n");

        expect(budget.failures).toHaveLength(1);
        expect(message).toContain("above its budget");
        expect(message).toContain("load code for later screens lazily");
        expect(message).toContain("avoid heavy dependencies");
        expect(message).toContain("raise the limit only as a deliberate change");
    });

    it("fails when the client has not been built", async () => {
        const root = await mkdtemp(join(tmpdir(), "bkper-bundle-budget-"));
        tempRoots.push(root);

        const budget = await checkBundleBudget(root);

        expect(budget.failures.join("\n")).toContain("npm run build:client");
    });

    it("fails when index.html loads a script missing from the build", async () => {
        const root = await createBuiltClient();
        await rm(join(root, "dist/client/assets/shared-def.js"));

        const budget = await checkBundleBudget(root);

        expect(budget.failures.join("\n")).toContain("Missing dist/client/assets/shared-def.js");
    });
});
