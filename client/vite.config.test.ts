import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Window } from "happy-dom";
import { createServer } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";
import viteConfig, { bkperThemeInit } from "./vite.config.ts";

const serve = () => viteConfig({ command: "serve", mode: "development" });

const pluginNames = () =>
    (serve().plugins ?? []).flatMap((plugin) =>
        typeof plugin === "object" && plugin !== null && "name" in plugin ? [plugin.name] : [],
    );

describe("vite config", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it("serves HMR on localhost by default", () => {
        vi.stubEnv("BKPER_LIVE_HOST", "");

        const server = serve().server;

        expect(server?.allowedHosts).toBeUndefined();
        expect(server?.hmr).toEqual({ host: "localhost", port: 5173, clientPort: 5173 });
    });

    it("accepts the live host and keeps HMR on the page origin when BKPER_LIVE_HOST is set", () => {
        vi.stubEnv("BKPER_LIVE_HOST", "live.bkper.app");

        const server = serve().server;

        expect(server?.allowedHosts).toEqual(["live.bkper.app"]);
        expect(server?.hmr).toBeUndefined();
    });

    it("adds Effect UI DevTools to the local dev server", () => {
        vi.stubEnv("BKPER_LIVE_HOST", "");

        expect(pluginNames()).toContain("effect-ui-devtools");
    });

    it("leaves Effect UI DevTools out when BKPER_LIVE_HOST is set, since the live page cannot reach it", () => {
        vi.stubEnv("BKPER_LIVE_HOST", "live.bkper.app");

        expect(pluginNames()).not.toContain("effect-ui-devtools");
    });

    it("adds the theme init plugin to the client", () => {
        expect(pluginNames()).toContain("bkper-theme-init");
    });
});

const transformIndexHtml = async (html?: string) => {
    const server = await createServer({
        configFile: false,
        root: import.meta.dirname,
        logLevel: "silent",
        plugins: [bkperThemeInit()],
        server: { middlewareMode: true, hmr: false, ws: false },
    });
    try {
        return await server.transformIndexHtml(
            "/",
            html ?? (await readFile(join(import.meta.dirname, "index.html"), "utf8")),
        );
    } finally {
        await server.close();
    }
};

const scriptsOf = (html: string) =>
    Array.from(
        new new Window().DOMParser().parseFromString(html, "text/html").querySelectorAll("head script"),
        (script) => ({ src: script.getAttribute("src"), text: script.textContent }),
    );

const renderWithTheme = async (html: string, theme: "light" | "dark") => {
    const window = new Window({ url: "https://app.bkper.app/", settings: { enableJavaScriptEvaluation: true } });
    window.document.cookie = `bkper_theme=${theme}; Path=/`;
    window.document.write(html.replaceAll(/<script type="module"[^>]*><\/script>/g, ""));
    const root = window.document.documentElement;
    const result = { dark: root.classList.contains("wa-dark"), colorScheme: root.style.colorScheme };
    await window.happyDOM.close();
    return result;
};

describe("bkperThemeInit", () => {
    it("inlines the installed theme script in place of its tag, before the app entry", async () => {
        const scripts = scriptsOf(await transformIndexHtml());

        const themeIndex = scripts.findIndex((script) => script.src === null && script.text.trim() !== "");
        const appIndex = scripts.findIndex((script) => script.src === "/src/main.ts");

        expect(scripts.filter((script) => script.src?.includes("theme-init") === true)).toEqual([]);
        expect(themeIndex).toBeGreaterThanOrEqual(0);
        expect(themeIndex).toBeLessThan(appIndex);
    });

    it("applies the user's theme while the page is parsed", async () => {
        const html = await transformIndexHtml();

        await expect(renderWithTheme(html, "light")).resolves.toEqual({ dark: false, colorScheme: "light" });
        await expect(renderWithTheme(html, "dark")).resolves.toEqual({ dark: true, colorScheme: "dark" });
    });

    it("fails when index.html no longer loads the theme script", async () => {
        await expect(transformIndexHtml('<script type="module" src="/src/main.ts"></script>')).rejects.toThrow(
            "@bkper/web-components/theme-init.global.js",
        );
    });
});
