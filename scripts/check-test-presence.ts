import { readdir, readFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_ROOTS = ["client/src", "server/src"] as const;

interface Unit {
    readonly label: string;
    readonly defines: RegExp;
    readonly testKinds: ReadonlyArray<string>;
}

const UNITS: ReadonlyArray<Unit> = [
    {
        label: "a component",
        defines: /\b(?:Html\.component|Component\.define)\s*\(/,
        testKinds: ["story", "scene", "play"],
    },
    { label: "a query", defines: /\bQuery\.(?:Service|StreamService|Tag)\b/, testKinds: [] },
    { label: "an HttpApi group handler", defines: /\bHttpApiBuilder\.group\s*\(/, testKinds: [] },
];

export const RULE = [
    "Each module that defines a unit has a test beside it, named after the module:",
    "  component (Html.component, Component.define) → Name.story.test.ts, Name.scene.test.ts or Name.play.test.ts",
    "  query (Query.Service, Query.StreamService, Query.Tag) → Name.test.ts or Name.<kind>.test.ts",
    "  HttpApi group handler (HttpApiBuilder.group) → Name.test.ts or Name.<kind>.test.ts",
    "Modules that define none of these, such as view helpers in components/ or Fake* test Layers, are tested through the units that use them.",
].join("\n");

export interface TestPresence {
    readonly checked: number;
    readonly failures: ReadonlyArray<string>;
}

function pathFromRoot(value: string | URL | undefined): string {
    if (value === undefined || value === "") {
        return fileURLToPath(new URL("..", import.meta.url));
    }

    return typeof value === "string" ? resolve(value) : fileURLToPath(value);
}

async function listFiles(directory: string): Promise<Array<string>> {
    const entries = await readdir(directory, { recursive: true, withFileTypes: true }).catch(() => []);
    return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}

const isTest = (file: string) => file.endsWith(".test.ts");

function hasTest(module: string, testKinds: ReadonlyArray<string>, files: ReadonlySet<string>): boolean {
    const name = basename(module, ".ts");
    const tests = [...files].filter((file) => dirname(file) === dirname(module) && isTest(file));
    return tests.some((test) => {
        const testName = basename(test, ".test.ts");
        if (testKinds.length > 0) {
            return testKinds.some((kind) => testName === `${name}.${kind}`);
        }
        return testName === name || testName.startsWith(`${name}.`);
    });
}

export async function checkTestPresence(projectRootInput?: string | URL): Promise<TestPresence> {
    const projectRoot = pathFromRoot(projectRootInput);
    const files = (await Promise.all(SOURCE_ROOTS.map((root) => listFiles(join(projectRoot, root))))).flat();
    const fileSet = new Set(files);
    const failures: Array<string> = [];
    let checked = 0;

    const modules = await Promise.all(
        files
            .filter((file) => file.endsWith(".ts") && !isTest(file))
            .map(async (module) => ({ module, source: await readFile(module, "utf8") })),
    );

    for (const { module, source } of modules) {
        for (const unit of UNITS.filter(({ defines }) => defines.test(source))) {
            checked += 1;
            if (!hasTest(module, unit.testKinds, fileSet)) {
                failures.push(`${relative(projectRoot, module)} defines ${unit.label} but has no test beside it`);
            }
        }
    }

    return { checked, failures: failures.toSorted() };
}

if (import.meta.main) {
    const { checked, failures } = await checkTestPresence();
    if (failures.length > 0) {
        console.error([...failures, "", RULE].join("\n"));
        process.exit(1);
    }
    console.log(`Test presence: ${checked} units have a test beside them.\n${RULE}`);
}
