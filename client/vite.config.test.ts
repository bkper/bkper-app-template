import { afterEach, describe, expect, it, vi } from "vitest";
import viteConfig from "./vite.config.ts";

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
});
