import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const AGENT_GUIDANCE_MARKERS = [
    "<!-- APP_STANDARDS:START -->",
    "<!-- APP_STANDARDS:END -->",
    "<!-- APP_SPECIFICS:START -->",
    "<!-- APP_SPECIFICS:END -->",
] as const;

function pathFromRoot(value: string | URL | undefined): string {
    if (value === undefined || value === "") {
        return fileURLToPath(new URL("..", import.meta.url));
    }

    return typeof value === "string" ? resolve(value) : fileURLToPath(value);
}

export function validateAgentGuidance(contents: string): Array<string> {
    const lines = contents.split(/\r?\n/).map((line) => line.trim());
    const failures: Array<string> = [];
    const malformedLines = lines.filter(
        (line) =>
            /<!--.*APP_(?:STANDARDS|SPECIFICS)/.test(line) && !AGENT_GUIDANCE_MARKERS.some((marker) => marker === line),
    );

    if (malformedLines.length > 0) {
        failures.push(`Malformed agent guidance marker: ${malformedLines.join(", ")}`);
    }

    const positions: Array<number> = [];
    for (const marker of AGENT_GUIDANCE_MARKERS) {
        const indexes = lines.flatMap((line, index) => (line === marker ? [index] : []));
        if (indexes.length === 1) {
            positions.push(...indexes);
        } else {
            failures.push(`AGENTS.md must contain exactly one ${marker}`);
        }
    }

    const ordered = positions.toSorted((a, b) => a - b);
    if (
        positions.length === AGENT_GUIDANCE_MARKERS.length &&
        positions.some((position, index) => position !== ordered[index])
    ) {
        failures.push(`AGENTS.md markers must appear in this order: ${AGENT_GUIDANCE_MARKERS.join(", ")}`);
    }

    return failures;
}

export async function checkAgentGuidance(projectRootInput?: string | URL): Promise<Array<string>> {
    const projectRoot = pathFromRoot(projectRootInput);

    let contents: string;
    try {
        contents = await readFile(resolve(projectRoot, "AGENTS.md"), "utf8");
    } catch {
        return ["Missing AGENTS.md"];
    }

    return validateAgentGuidance(contents);
}

if (import.meta.main) {
    const failures = await checkAgentGuidance();
    if (failures.length > 0) {
        console.error(failures.join("\n"));
        process.exit(1);
    }
}
