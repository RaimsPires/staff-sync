/**
 * Optimistic locking. The API stamps employees, sites and attendance records with a `version`; sending the one we
 * last saw as `If-Match` makes the server refuse (409 VERSION_CONFLICT) an edit made on stale data instead of
 * silently overwriting someone else's change. Without a known version no header is sent and the server skips the check.
 */
import { ApiError } from "./api-client";

export type VersionedKind = "employee" | "site" | "attendance";

const seen = new Map<string, number>();
const keyOf = (kind: VersionedKind, id: string) => `${kind}:${id}`;

/** Record the version of something just read from or written to the API. */
export function rememberVersion(kind: VersionedKind, id: string, version: number | null | undefined): void {
  if (typeof version === "number") seen.set(keyOf(kind, id), version);
}

/** Request headers for an edit: `If-Match` with the last seen version, when there is one. */
export function ifMatch(kind: VersionedKind, id: string): { headers?: Record<string, string> } {
  const v = seen.get(keyOf(kind, id));
  return v === undefined ? {} : { headers: { "If-Match": `"${v}"` } };
}

/** The server refused an edit because the record changed since it was read. */
export function isVersionConflict(e: unknown): boolean {
  return e instanceof ApiError && e.code === "VERSION_CONFLICT";
}

/**
 * Runs an edit; on a version conflict reloads first (so the screen shows the other person's change and the next save
 * carries the new version), then rethrows so the caller still shows the server's "changed by someone else" message.
 */
export async function reloadOnConflict<T>(edit: () => Promise<T>, reload: () => Promise<unknown>): Promise<T> {
  try {
    return await edit();
  } catch (e) {
    if (isVersionConflict(e)) await reload().catch(() => undefined);
    throw e;
  }
}

/** Test helper: forget everything. */
export function forgetVersions(): void {
  seen.clear();
}
