import cloudflare from "@cloudflare/oxlint-config";
import { strict as effect } from "@effect/tsgo/oxlint-presets";
import { defineConfig } from "oxlint";

export default defineConfig({
    extends: [cloudflare, effect],
    env: cloudflare.env,
    ignorePatterns: [
        ...cloudflare.ignorePatterns,
        "dist/**",
        ".agents/**",
        // Generated: `bkper app build` writes env.d.ts and `npm run api` the client API types.
        "env.d.ts",
        "client/src/api/generated/**",
    ],
    options: { typeAware: true, typeCheck: true },
    rules: {
        // `effect/http` and `effect/http-api` are used on purpose, though Effect marks them unstable.
        "effecttsgo/unstable-api-usage": "off",
    },
    overrides: [
        {
            // Command-line tools, whose output is what they print.
            files: ["scripts/**"],
            rules: { "no-console": "off" },
        },
        {
            // Hono reports an unexpected error only through the Worker's console, its log.
            files: ["server/src/index.ts", "server/src/events/routes.ts"],
            rules: { "no-console": "off" },
        },
    ],
});
