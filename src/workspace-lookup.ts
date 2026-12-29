// SPDX-FileCopyrightText: 2026 Elouan Martinet <exa@elou.world>
//
// SPDX-License-Identifier: MIT

// Resolve the workspace that accounts a session, eagerly and at creation time.
// DSH groups sessions by explicit workspace account rather than by the
// session's working directory; the workspace registry is the authority on which
// workspace owns a session id. A session no workspace accounts for yields the
// empty id: the draft stays session-scoped and never leaks into another
// workspace's view.

/** Structural slice of the host workspace registry this resolver needs. */
export interface WorkspaceLookupRegistry {
  resolveBySession(
    sessionId: string,
  ): { readonly id: string | { toString(): string } } | undefined;
}

/** Host services the lookup reads. */
export interface WorkspaceLookupContext {
  readonly workspaceRegistry?: WorkspaceLookupRegistry;
}

/**
 * Resolve the workspace id that accounts a session.
 * @param ctx - host context carrying the workspace registry.
 * @param sessionId - session the draft belongs to.
 * @returns the workspace id, or the empty string when no workspace owns it.
 */
export async function resolveWorkspaceId(
  ctx: WorkspaceLookupContext,
  sessionId: string,
): Promise<string> {
  try {
    const workspace = ctx.workspaceRegistry?.resolveBySession(sessionId);
    if (workspace === undefined) return "";
    return String(workspace.id);
  } catch {
    // A registry that is not ready is not an error for the draft: it only
    // means no workspace currently accounts for the session.
    return "";
  }
}
