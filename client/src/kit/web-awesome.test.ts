// @vitest-environment happy-dom
import { assert, describe, it } from "@effect/vitest";
import "./web-awesome.ts";

describe("web-awesome", () => {
    it("registers every Web Awesome element it binds", () => {
        for (const tag of ["wa-button", "wa-callout", "wa-card", "wa-spinner"]) {
            assert.isDefined(customElements.get(tag), tag);
        }
    });
});
