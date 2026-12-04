import { Permission } from "bkper-js";
import type { Book } from "bkper-js";
import { HTTPException } from "hono/http-exception";

const VIEW_PERMISSIONS: ReadonlySet<Permission> = new Set([
    Permission.VIEWER,
    Permission.POSTER,
    Permission.EDITOR,
    Permission.OWNER,
]);

export function requireViewPermission(book: Book): void {
    const permission = book.getPermission();
    if (!VIEW_PERMISSIONS.has(permission)) {
        throw new HTTPException(403, {
            message: `Required Book permission: VIEWER, POSTER, EDITOR, or OWNER. Current: ${permission ?? "unavailable"}.`,
        });
    }
}
