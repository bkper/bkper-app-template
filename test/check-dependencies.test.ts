import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkDependencies } from "../scripts/check-dependencies";

const roots: Array<string> = [];

const BUN_LOCK = `{
  "lockfileVersion": 1,
  "configVersion": 1,
  "workspaces": {
    "": {
      "name": "fixture",
      "dependencies": {
        "fixture-lib": "*",
        "left-pad": "1.3.0",
      },
    },
    "lib": {
      "name": "fixture-lib",
    },
  },
  "packages": {
    "fixture-lib": ["fixture-lib@workspace:lib"],

    "left-pad": ["left-pad@1.3.0", "", {}, "sha512-XI5MPzVNApjAyhQzphX8BkmKsKUxD4LdyK24iZeQGinBN9yTQT3bFlCBy/aVx2HrNcqQGsdot8ghrjyrvMCoEA=="],
  }
}
`;

async function writeJson(root: string, path: string, value: unknown): Promise<void> {
    const filePath = join(root, path);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, `${JSON.stringify(value, null, 4)}\n`);
}

async function createProject(dependencies: Record<string, string> = { "fixture-lib": "*", "left-pad": "1.3.0" }) {
    const root = await mkdtemp(join(tmpdir(), "bkper-dependencies-"));
    roots.push(root);
    await writeJson(root, "package.json", { name: "fixture", private: true, workspaces: ["lib"], dependencies });
    await writeJson(root, "lib/package.json", { name: "fixture-lib", private: true });
    await writeFile(join(root, "bun.lock"), BUN_LOCK);
    return root;
}

async function install(root: string, leftPadVersion = "1.3.0"): Promise<void> {
    await writeJson(root, "node_modules/left-pad/package.json", { name: "left-pad", version: leftPadVersion });
    await symlink("../lib", join(root, "node_modules/fixture-lib"));
}

afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("dependency preflight", () => {
    it("directs developers to install dependencies with Bun when node_modules is missing", async () => {
        const root = await createProject();

        const result = checkDependencies({ projectRoot: root });

        expect(result.ok).toBe(false);
        expect(result.message).toContain("bun install");
        expect(result.message).toContain("bun run dev");
    });

    it("accepts dependencies installed as bun.lock records them", async () => {
        const root = await createProject();
        await install(root);

        expect(checkDependencies({ projectRoot: root })).toEqual({ ok: true });
    });

    it("rejects a locked dependency missing from node_modules", async () => {
        const root = await createProject();
        await install(root);
        await rm(join(root, "node_modules/left-pad"), { recursive: true });

        expect(checkDependencies({ projectRoot: root }).ok).toBe(false);
    });

    it("rejects an installed version that differs from bun.lock", async () => {
        const root = await createProject();
        await install(root, "1.2.0");

        expect(checkDependencies({ projectRoot: root }).ok).toBe(false);
    });

    it("rejects a package.json that bun.lock no longer matches", async () => {
        const root = await createProject({ "fixture-lib": "*" });
        await install(root);

        expect(checkDependencies({ projectRoot: root }).ok).toBe(false);
    });

    it("rejects a project without bun.lock", async () => {
        const root = await createProject();
        await install(root);
        await rm(join(root, "bun.lock"));

        expect(checkDependencies({ projectRoot: root }).ok).toBe(false);
    });
});
