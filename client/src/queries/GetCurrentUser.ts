import { LoadFailed } from "#domain/LoadFailed";
import { UserProfile } from "#domain/UserProfile";
import { Effect } from "effect";
import { Query } from "effect/ui";
import { BkperApi } from "../connectors/BkperApi.ts";

export class GetCurrentUser extends Query.Service<GetCurrentUser>()("my-bkper-app-client/queries/GetCurrentUser", {
    success: UserProfile,
    error: LoadFailed,
    staleTime: "10 minutes",
}) {
    static readonly layer = this.toLayer(
        Effect.gen(function* () {
            const bkper = yield* BkperApi;
            return () =>
                bkper.getUserProfile.pipe(
                    Effect.tapError((error) => Effect.logError("Could not load the signed-in person", error)),
                    Effect.mapError(LoadFailed.bkperData),
                );
        }),
    );
}
