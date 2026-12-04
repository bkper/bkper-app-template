import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect, Exit } from "effect";
import { HttpServerRespondable } from "effect/http";
import {
    ApiBadRequest,
    ApiForbidden,
    ApiInternalError,
    ApiNotFound,
    ApiStatusError,
    ApiUnauthorized,
    failWithStatus,
} from "./ApiError.ts";

const detail = { code: "CODE", message: "Message" };
const body = { success: false, error: detail } as const;

const exitOf = (status: number) => Effect.runSyncExit(failWithStatus(status, detail));

describe("failWithStatus", () => {
    it.each([
        [400, ApiBadRequest],
        [401, ApiUnauthorized],
        [403, ApiForbidden],
        [404, ApiNotFound],
        [500, ApiInternalError],
    ])("fails a %i with the error declared for it", (status, ErrorClass) => {
        expect(exitOf(status)).toEqual(Exit.fail(new ErrorClass(body)));
    });

    it.each([402, 409, 429, 502, 503, 599])("dies with an undeclared %i, which keeps its status", (status) => {
        const exit = exitOf(status);

        expect(Exit.isFailure(exit) && Cause.squash(exit.cause)).toEqual(new ApiStatusError({ status, ...body }));
    });

    it.each([0, 200, 302, 600, 404.5])("fails %s, which is not an HTTP error status, as a 500", (status) => {
        expect(exitOf(status)).toEqual(Exit.fail(new ApiInternalError(body)));
    });
});

describe("API errors", () => {
    it.each([
        [new ApiBadRequest(body), 400],
        [new ApiUnauthorized(body), 401],
        [new ApiForbidden(body), 403],
        [new ApiNotFound(body), 404],
        [new ApiInternalError(body), 500],
        [new ApiStatusError({ status: 429, ...body }), 429],
    ])("%s answers by itself with its status", (error, status) => {
        const response = Effect.runSync(HttpServerRespondable.toResponse(error));

        expect(response.status).toBe(status);
    });

    it("accepts only HTTP error statuses for an undeclared status", () => {
        expect(() => new ApiStatusError({ status: 302, ...body })).toThrow();
        expect(() => new ApiStatusError({ status: 600, ...body })).toThrow();
    });
});
