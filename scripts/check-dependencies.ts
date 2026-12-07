import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

export interface DependencyCheckOptions {
    projectRoot?: string | URL;
}

export interface DependencyCheckResult {
    ok: boolean;
    message?: string;
}

interface LockedWorkspace {
    readonly path: string;
    readonly name: string;
    readonly dependencies: ReadonlyArray<string>;
}

interface BunLock {
    readonly workspaces: ReadonlyArray<LockedWorkspace>;
    readonly resolutions: ReadonlyMap<string, string>;
}

function pathFromRoot(value: string | URL | undefined): string {
    return typeof value === "object" ? fileURLToPath(value) : resolve(value ?? process.cwd());
}

function entries(value: unknown): Array<[string, unknown]> {
    return typeof value === "object" && value !== null && !Array.isArray(value) ? Object.entries(value) : [];
}

function readJsonFields(path: string): Map<string, unknown> {
    try {
        // bun.lock is JSON with trailing commas.
        return new Map(entries(JSON.parse(readFileSync(path, "utf8").replaceAll(/,(\s*[}\]])/g, "$1"))));
    } catch {
        return new Map();
    }
}

function readBunLock(projectRoot: string): BunLock | undefined {
    const lock = readJsonFields(join(projectRoot, "bun.lock"));
    if (!lock.has("workspaces") || !lock.has("packages")) {
        return undefined;
    }

    const workspaces = entries(lock.get("workspaces")).map(([path, workspace]): LockedWorkspace => {
        const fields = new Map(entries(workspace));
        const name = fields.get("name");
        return {
            path,
            name: typeof name === "string" ? name : "",
            dependencies: ["dependencies", "devDependencies"].flatMap((field) =>
                entries(fields.get(field)).map(([dependency]) => dependency),
            ),
        };
    });
    const resolutions = new Map(
        entries(lock.get("packages")).flatMap(([key, entry]): Array<[string, string]> =>
            Array.isArray(entry) && typeof entry[0] === "string" ? [[key, entry[0]]] : [],
        ),
    );
    return { workspaces, resolutions };
}

function lockfileMatchesManifests(projectRoot: string): boolean {
    // Through a shell, so Windows also finds the bun.cmd that `npm install -g bun` creates.
    const result = spawnSync("bun install --frozen-lockfile --dry-run", {
        cwd: projectRoot,
        stdio: "ignore",
        shell: true,
    });

    return result.status === 0;
}

function installedVersion(packageJsonPath: string): string | undefined {
    const version = readJsonFields(packageJsonPath).get("version");
    return typeof version === "string" ? version : undefined;
}

function isInstalledAsLocked(projectRoot: string, lock: BunLock, workspace: LockedWorkspace, name: string): boolean {
    const resolution = lock.resolutions.get(`${workspace.name}/${name}`) ?? lock.resolutions.get(name);
    const installed = [join(projectRoot, workspace.path, "node_modules", name), join(projectRoot, "node_modules", name)]
        .map((path) => join(path, "package.json"))
        .find((path) => existsSync(path));
    if (resolution === undefined || installed === undefined) {
        return false;
    }

    const version = resolution.slice(resolution.lastIndexOf("@") + 1);
    // Only registry resolutions are plain versions; workspace, file and git ones only need to be present.
    return !/^\d/.test(version) || installedVersion(installed) === version;
}

function installedDependenciesMatchLock(projectRoot: string, lock: BunLock): boolean {
    return lock.workspaces.every((workspace) =>
        workspace.dependencies.every((name) => isInstalledAsLocked(projectRoot, lock, workspace, name)),
    );
}

function setupRequired(): DependencyCheckResult {
    return {
        ok: false,
        message: ["Dependencies are missing or out of date.", "", "Run: bun install", "Then: bun run dev"].join("\n"),
    };
}

export function checkDependencies(options: DependencyCheckOptions = {}): DependencyCheckResult {
    const projectRoot = pathFromRoot(options.projectRoot);
    if (!existsSync(resolve(projectRoot, "node_modules"))) {
        return setupRequired();
    }

    const lock = readBunLock(projectRoot);
    const ok =
        lock !== undefined &&
        lockfileMatchesManifests(projectRoot) &&
        installedDependenciesMatchLock(projectRoot, lock);
    return ok ? { ok: true } : setupRequired();
}

if (import.meta.main) {
    const result = checkDependencies();
    if (!result.ok) {
        console.error(result.message);
        process.exit(1);
    }
}
