import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { DevToolsVite } from "@effect/ui-devtools/node";
import { createBkperAuthMiddleware } from "bkper/dev";
import type { Plugin } from "vite";
import { defineConfig, minifySync } from "vite";

const THEME_INIT = "@bkper/web-components/theme-init.global.js";
const THEME_INIT_TAG = `<script src="${THEME_INIT}"></script>`;

// The theme must apply while index.html is parsed, before the first paint, so its script is classic and inline:
// it costs no request and is never cached stale. Vite neither bundles classic scripts nor resolves package names in them.
export function bkperThemeInit(): Plugin {
    const themeInitPath = createRequire(import.meta.url).resolve(THEME_INIT);

    return {
        name: "bkper-theme-init",
        transformIndexHtml: {
            order: "pre",
            handler: async (html) => {
                if (!html.includes(THEME_INIT_TAG)) {
                    throw new Error(`index.html must load ${THEME_INIT_TAG} before the app entry`);
                }
                const script = minifySync(THEME_INIT, await readFile(themeInitPath, "utf8")).code.trim();
                return html.replace(THEME_INIT_TAG, () => `<script>${script}</script>`);
            },
        },
    };
}

// BKPER_LIVE_HOST: the host that shows this dev server live (set by the Bkper Agent's sandbox).
// When set, Vite accepts that host and HMR goes through the page's own origin. Effect UI DevTools (dev server only)
// stays off there: its overlay and MCP server talk to 127.0.0.1, which the live page's browser cannot reach.
export default defineConfig(() => {
    const liveHost = process.env.BKPER_LIVE_HOST;

    return {
        build: {
            outDir: "../dist/client",
            emptyOutDir: true,
        },
        plugins: [
            bkperThemeInit(),
            ...(liveHost ? [] : [DevToolsVite.plugin()]),
            {
                name: "bkper-auth",
                configureServer(server) {
                    server.middlewares.use(createBkperAuthMiddleware());
                },
            },
        ],
        server: {
            host: "::",
            port: 5173,
            strictPort: true,
            proxy: {
                "/api": "http://127.0.0.1:8787",
                "/openapi.json": "http://127.0.0.1:8787",
            },
            ...(liveHost ? { allowedHosts: [liveHost] } : { hmr: { host: "localhost", port: 5173, clientPort: 5173 } }),
        },
    };
});
