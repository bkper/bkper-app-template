// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function loadIndexDocument(): Document {
    const html = readFileSync(join(import.meta.dirname, "index.html"), "utf8");
    return new DOMParser().parseFromString(html, "text/html");
}

describe("theme initialization", () => {
    it("loads the shared first-paint theme script before the app module", () => {
        const doc = loadIndexDocument();
        const scripts = Array.from(doc.querySelectorAll("head script"));

        const themeScriptIndex = scripts.findIndex((script) =>
            script.getAttribute("src")?.includes("@bkper/web-components@0.2.0/dist/theme-init.global.js"),
        );
        const appModuleIndex = scripts.findIndex(
            (script) => script.getAttribute("type") === "module" && script.getAttribute("src") === "/src/main.ts",
        );

        expect(themeScriptIndex).toBe(0);
        expect(appModuleIndex).toBeGreaterThanOrEqual(0);
        expect(themeScriptIndex).toBeLessThan(appModuleIndex);
        expect(scripts[themeScriptIndex]?.getAttribute("crossorigin")).toBe("anonymous");
    });

    it("has the element the app mounts in", () => {
        expect(loadIndexDocument().querySelector("body > #app")).not.toBeNull();
    });
});
