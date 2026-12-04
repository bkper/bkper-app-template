import { Effect, Layer } from "effect";
import { BkperApi } from "./BkperApi.ts";

const unexpected = (operation: string) => () => Effect.die(new Error(`Unexpected BkperApi.${operation} call`));

/** A `BkperApi` for tests: each operation the test does not give dies when called. */
export const FakeBkperApi = (operations: Partial<BkperApi["Service"]>): Layer.Layer<BkperApi> =>
    Layer.succeed(
        BkperApi,
        BkperApi.of({
            getBook: unexpected("getBook"),
            getBalances: unexpected("getBalances"),
            createTransaction: unexpected("createTransaction"),
            ...operations,
        }),
    );
