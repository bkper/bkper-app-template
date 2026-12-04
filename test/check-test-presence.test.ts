import { afterEach, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { checkTestPresence } from "../scripts/check-test-presence";

const COMPONENT = 'export const BooksPage = Html.component({ name: "BooksPage" }).make({});\n';
const QUERY = 'export class ListBooks extends Query.Service<ListBooks>()("ListBooks", {}) {}\n';
const HANDLERS = 'export const ApiV1Handlers = HttpApiBuilder.group(AppApi, "v1", (handlers) => handlers);\n';
const VIEW_HELPERS = "export const Card = <M>(h: Html.H<M>) => WaCard(h);\n";
const FAKE = "export const FakeAuth = Layer.succeed(Auth, Auth.of({}));\n";

const tempRoots: Array<string> = [];

async function writeFixture(root: string, files: Record<string, string>): Promise<void> {
    await Promise.all(
        Object.entries(files).map(async ([path, contents]) => {
            const filePath = join(root, path);
            await mkdir(dirname(filePath), { recursive: true });
            await writeFile(filePath, contents);
        }),
    );
}

async function createProject(files: Record<string, string>): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "bkper-test-presence-"));
    tempRoots.push(root);
    await writeFixture(root, {
        "client/src/App.ts": COMPONENT,
        "client/src/App.play.test.ts": "",
        "client/src/pages/BooksPage.ts": COMPONENT,
        "client/src/pages/BooksPage.scene.test.ts": "",
        "client/src/queries/ListBooks.ts": QUERY,
        "client/src/queries/ListBooks.test.ts": "",
        "client/src/components/Panel.ts": VIEW_HELPERS,
        "client/src/connectors/FakeAuth.ts": FAKE,
        "server/src/api/ApiV1Handlers.ts": HANDLERS,
        "server/src/api/ApiV1Handlers.test.ts": "",
        ...files,
    });
    return root;
}

afterEach(async () => {
    await Promise.all(tempRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("checkTestPresence", () => {
    it("passes when every component, query and HttpApi group handler has a test beside it", async () => {
        const root = await createProject({});

        await expect(checkTestPresence(root)).resolves.toEqual({ checked: 4, failures: [] });
    });

    it("needs no test for view helpers or fakes, which the units using them cover", async () => {
        const root = await createProject({ "client/src/components/Layout.ts": VIEW_HELPERS });

        const { failures } = await checkTestPresence(root);

        expect(failures).toEqual([]);
    });

    it("fails a component without a Story, Scene or Play test", async () => {
        const root = await createProject({
            "client/src/components/BookRow.ts": COMPONENT,
            "client/src/components/BookRow.test.ts": "",
        });

        const { failures } = await checkTestPresence(root);

        expect(failures).toEqual(["client/src/components/BookRow.ts defines a component but has no test beside it"]);
    });

    it("fails a page whose test sits in another folder", async () => {
        const root = await createProject({
            "client/src/pages/BookBalancesPage.ts": COMPONENT,
            "client/test/BookBalancesPage.scene.test.ts": "",
        });

        const { failures } = await checkTestPresence(root);

        expect(failures).toEqual([
            "client/src/pages/BookBalancesPage.ts defines a component but has no test beside it",
        ]);
    });

    it("fails a query without a test", async () => {
        const root = await createProject({ "client/src/queries/GetBookBalances.ts": QUERY });

        const { failures } = await checkTestPresence(root);

        expect(failures).toEqual(["client/src/queries/GetBookBalances.ts defines a query but has no test beside it"]);
    });

    it("fails an HttpApi group handler without a test", async () => {
        const root = await createProject({ "server/src/api/ApiV2Handlers.ts": HANDLERS });

        const { failures } = await checkTestPresence(root);

        expect(failures).toEqual([
            "server/src/api/ApiV2Handlers.ts defines an HttpApi group handler but has no test beside it",
        ]);
    });
});
