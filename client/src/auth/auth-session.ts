import { BkperAuth } from "@bkper/web-auth";
import type { BkperAuthConfig } from "@bkper/web-auth";

export type AuthProvider = Pick<BkperAuth, "authenticatedFetch" | "getAccessToken" | "refresh">;

export type AuthSession = AuthProvider & Pick<BkperAuth, "init" | "login">;

export interface AuthSessionCallbacks {
    onLoginSuccess?: () => void | Promise<void>;
    onError?: (error: unknown) => void;
}

// @bkper/web-auth owns OAuth, token refresh, and redirects.
export function createAuthSession(callbacks: AuthSessionCallbacks = {}): AuthSession {
    const config: BkperAuthConfig = {
        onLoginSuccess: () => {
            void callbacks.onLoginSuccess?.();
        },
        onLoginRequired: () => auth.login(),
        onError: (error) => callbacks.onError?.(error),
    };
    if (isLocalDevelopmentHost(window.location.hostname)) {
        config.baseUrl = window.location.origin;
    }
    const auth = new BkperAuth(config);
    return auth;
}

export function isLocalDevelopmentHost(hostname: string): boolean {
    return hostname === "localhost" || hostname === "127.0.0.1";
}
