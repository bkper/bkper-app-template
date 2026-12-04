import { afterEach, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { checkUiBaseline } from "../scripts/check-ui-baseline";

const WEB_AWESOME_KIT = [
    'import "@awesome.me/webawesome/dist/components/button/button.js";',
    'import { Html } from "effect/ui/html";',
    'export const WaButton = Html.customElement({ tag: "wa-button" });',
].join("\n");

const tempRoots: Array<string> = [];

async function createTempRoot(): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "bkper-ui-baseline-"));
    tempRoots.push(root);
    return root;
}

async function writeFixtureFile(root: string, path: string, contents: string): Promise<void> {
    const filePath = join(root, path);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, contents);
}

async function createValidProjectFixture(): Promise<string> {
    const root = await createTempRoot();

    await writeFixtureFile(
        root,
        "client/package.json",
        JSON.stringify({
            dependencies: {
                "@awesome.me/webawesome": "latest",
                "@bkper/web-design": "latest",
            },
        }),
    );
    await writeFixtureFile(root, ".agents/skills/webawesome/SKILL.md", "# Web Awesome\n");
    await writeFixtureFile(root, ".agents/skills/webawesome-design/SKILL.md", "# Web Awesome design\n");
    await writeFixtureFile(
        root,
        "client/src/styles.css",
        ["@import '@awesome.me/webawesome/dist/styles/themes/default.css';", "@import '@bkper/web-design';"].join("\n"),
    );
    await writeFixtureFile(
        root,
        "client/index.html",
        [
            "<!doctype html>",
            "<html>",
            "<head>",
            '<script src="https://cdn.example/theme-init.global.js"></script>',
            '<script type="module" src="/src/main.ts"></script>',
            "</head>",
            '<body><div id="app"><div class="app-shell">Loading...</div></div></body>',
            "</html>",
        ].join("\n"),
    );
    await writeFixtureFile(root, "client/src/kit/web-awesome.ts", WEB_AWESOME_KIT);

    return root;
}

afterEach(async () => {
    await Promise.all(tempRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("checkUiBaseline", () => {
    it("passes a minimal valid app fixture", async () => {
        const root = await createValidProjectFixture();

        await expect(checkUiBaseline(root)).resolves.toEqual([]);
    });

    it("fails with useful guidance when synced skills are missing", async () => {
        const root = await createValidProjectFixture();
        await rm(join(root, ".agents/skills/webawesome-design/SKILL.md"));

        const failures = await checkUiBaseline(root);

        expect(failures.join("\n")).toContain("Missing .agents/skills/webawesome-design/SKILL.md");
        expect(failures.join("\n")).toContain("npm run agent:skills");
    });

    it("fails when the theme init script does not load before the app module", async () => {
        const root = await createValidProjectFixture();
        await writeFixtureFile(
            root,
            "client/index.html",
            [
                '<script type="module" src="/src/main.ts"></script>',
                '<script src="https://cdn.example/theme-init.global.js"></script>',
            ].join("\n"),
        );

        const failures = await checkUiBaseline(root);

        expect(failures.join("\n")).toContain("client/index.html must load theme-init.global.js before /src/main.ts");
    });

    it("fails with useful guidance when #app in client/index.html is empty", async () => {
        const root = await createValidProjectFixture();
        await writeFixtureFile(
            root,
            "client/index.html",
            [
                '<script src="https://cdn.example/theme-init.global.js"></script>',
                '<script type="module" src="/src/main.ts"></script>',
                '<body><div id="app">\n    </div></body>',
            ].join("\n"),
        );

        const failures = await checkUiBaseline(root);

        expect(failures.join("\n")).toContain("#app in client/index.html is empty");
        expect(failures.join("\n")).toContain("static shell of the app's first screen");
    });

    it("fails when client/index.html has no #app", async () => {
        const root = await createValidProjectFixture();
        await writeFixtureFile(
            root,
            "client/index.html",
            [
                '<script src="https://cdn.example/theme-init.global.js"></script>',
                '<script type="module" src="/src/main.ts"></script>',
                "<body></body>",
            ].join("\n"),
        );

        const failures = await checkUiBaseline(root);

        expect(failures.join("\n")).toContain(
            'client/index.html must have the element the app mounts in, <div id="app">',
        );
    });

    it("fails when Web Awesome theme CSS or design tokens are missing", async () => {
        const root = await createValidProjectFixture();
        await writeFixtureFile(root, "client/src/styles.css", "body { margin: 0; }\n");

        const failures = await checkUiBaseline(root);

        expect(failures.join("\n")).toContain("client/src/styles.css must import Web Awesome theme CSS");
        expect(failures.join("\n")).toContain("client/src/styles.css must import @bkper/web-design");
    });

    it("fails when the Web Awesome kit module is missing", async () => {
        const root = await createValidProjectFixture();
        await rm(join(root, "client/src/kit/web-awesome.ts"));

        const failures = await checkUiBaseline(root);

        expect(failures.join("\n")).toContain("Missing client/src/kit/web-awesome.ts");
    });

    it("fails when the Web Awesome kit binds no Web Awesome component", async () => {
        const root = await createValidProjectFixture();
        await writeFixtureFile(
            root,
            "client/src/kit/web-awesome.ts",
            'import { Html } from "effect/ui/html";\nexport const Picker = Html.customElement({ tag: "hex-color-picker" });\n',
        );

        const failures = await checkUiBaseline(root);

        expect(failures.join("\n")).toContain(
            "client/src/kit/web-awesome.ts must import the Web Awesome components it binds",
        );
        expect(failures.join("\n")).toContain(
            'client/src/kit/web-awesome.ts must bind at least one Web Awesome component (tag: "wa-*")',
        );
    });
});
