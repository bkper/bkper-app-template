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

function builtIndexHtml(...headScripts: Array<string>): string {
    return [
        "<!doctype html>",
        "<html>",
        "<head>",
        "<script>document.documentElement.classList.add('wa-dark')</script>",
        '<script type="module" crossorigin src="/assets/index-a1b2c3.js"></script>',
        ...headScripts,
        "</head>",
        '<body><div id="app"></div></body>',
        "</html>",
    ].join("\n");
}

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
                "@bkper/web-components": "latest",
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
            '<script src="@bkper/web-components/theme-init.global.js"></script>',
            '<script type="module" src="/src/main.ts"></script>',
            "</head>",
            '<body><div id="app"><div class="app-shell">Loading...</div></div></body>',
            "</html>",
        ].join("\n"),
    );
    await writeFixtureFile(root, "client/src/kit/web-awesome.ts", WEB_AWESOME_KIT);
    await writeFixtureFile(root, "dist/client/index.html", builtIndexHtml());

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
        expect(failures.join("\n")).toContain("bun run agent:skills");
    });

    it("fails when the theme init script does not load before the app module", async () => {
        const root = await createValidProjectFixture();
        await writeFixtureFile(
            root,
            "client/index.html",
            [
                '<script type="module" src="/src/main.ts"></script>',
                '<script src="@bkper/web-components/theme-init.global.js"></script>',
            ].join("\n"),
        );

        const failures = await checkUiBaseline(root);

        expect(failures.join("\n")).toContain(
            "client/index.html must load @bkper/web-components/theme-init.global.js before /src/main.ts",
        );
    });

    it("fails when the theme init script comes from another origin", async () => {
        const root = await createValidProjectFixture();
        await writeFixtureFile(
            root,
            "client/index.html",
            [
                '<script src="https://cdn.jsdelivr.net/npm/@bkper/web-components@0.2.0/dist/theme-init.global.js"></script>',
                '<script type="module" src="/src/main.ts"></script>',
                '<body><div id="app"><div class="app-shell">Loading...</div></div></body>',
            ].join("\n"),
        );

        const failures = await checkUiBaseline(root);

        expect(failures.join("\n")).toContain(
            "client/index.html must load @bkper/web-components/theme-init.global.js before /src/main.ts",
        );
    });

    it("fails when @bkper/web-components is not a client dependency", async () => {
        const root = await createValidProjectFixture();
        await writeFixtureFile(
            root,
            "client/package.json",
            JSON.stringify({ dependencies: { "@awesome.me/webawesome": "latest", "@bkper/web-design": "latest" } }),
        );

        const failures = await checkUiBaseline(root);

        expect(failures.join("\n")).toContain("Missing client/package.json dependency @bkper/web-components");
    });

    it.each([
        ["a third-party script", '<script src="https://cdn.example/theme-init.global.js"></script>'],
        ["a protocol-relative script", '<script src="//cdn.example/theme-init.global.js"></script>'],
        ["the theme script left uninlined", '<script src="@bkper/web-components/theme-init.global.js"></script>'],
        ["a script outside Vite's hashed assets", '<script src="/theme-init.global.js"></script>'],
    ])("fails when the built index.html loads %s", async (_, script) => {
        const root = await createValidProjectFixture();
        await writeFixtureFile(root, "dist/client/index.html", builtIndexHtml(script));

        const failures = await checkUiBaseline(root);

        expect(failures.join("\n")).toContain(
            "dist/client/index.html must load only scripts Vite built under /assets/",
        );
    });

    it("fails when the client is not built", async () => {
        const root = await createValidProjectFixture();
        await rm(join(root, "dist"), { recursive: true });

        const failures = await checkUiBaseline(root);

        expect(failures.join("\n")).toContain("Missing dist/client/index.html: run bun run build:client first");
    });

    it("fails with useful guidance when #app in client/index.html is empty", async () => {
        const root = await createValidProjectFixture();
        await writeFixtureFile(
            root,
            "client/index.html",
            [
                '<script src="@bkper/web-components/theme-init.global.js"></script>',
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
                '<script src="@bkper/web-components/theme-init.global.js"></script>',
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
