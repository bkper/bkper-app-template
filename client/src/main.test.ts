// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("main", () => {
    it("replaces the static shell of index.html with the mounted app", async () => {
        const html = readFileSync(join(import.meta.dirname, "..", "index.html"), "utf8");
        document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
        // Sign-in never answers, so the mounted app stays on the loading card the shell shows.
        vi.spyOn(globalThis, "fetch").mockReturnValue(Promise.withResolvers<Response>().promise);
        expect(document.querySelector("#app .app-shell")).not.toBeNull();

        // main.ts mounts the app when it is imported, so it is imported once the document holds the shell.
        await import("./main.ts");

        await vi.waitFor(() => expect(document.querySelector("#app wa-card")).not.toBeNull());
        expect(document.querySelector("#app .app-shell")).toBeNull();
        expect(document.querySelectorAll("#app .app")).toHaveLength(1);
        expect(document.querySelectorAll("#app [role=status]")).toHaveLength(1);
    });
});
