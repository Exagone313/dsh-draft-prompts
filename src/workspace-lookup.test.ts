// SPDX-FileCopyrightText: 2026 Elouan Martinet <exa@elou.world>
//
// SPDX-License-Identifier: MIT

import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveWorkspaceId,
  type WorkspaceLookupContext,
} from "./workspace-lookup.js";

function context(
  resolve: (
    sessionId: string,
  ) => { readonly id: string } | undefined,
): WorkspaceLookupContext {
  return {
    workspaceRegistry: { resolveBySession: resolve },
  };
}

test("a session resolves through its workspace account", async () => {
  const looked: string[] = [];
  const value = await resolveWorkspaceId(
    context((sessionId) => {
      looked.push(sessionId);
      return { id: "w1" };
    }),
    "s1",
  );
  assert.equal(value, "w1");
  assert.deepEqual(looked, ["s1"]);
});

test("an ungrouped session or unavailable registry yields no workspace", async () => {
  assert.equal(
    await resolveWorkspaceId(context(() => undefined), "s1"),
    "",
  );
  assert.equal(
    await resolveWorkspaceId({}, "s1"),
    "",
  );
  assert.equal(
    await resolveWorkspaceId(
      context(() => {
        throw new Error("registry not ready");
      }),
      "s1",
    ),
    "",
  );
});
