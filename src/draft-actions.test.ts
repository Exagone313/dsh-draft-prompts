// SPDX-FileCopyrightText: 2026 Elouan Martinet <exa@elou.world>
//
// SPDX-License-Identifier: MIT

import test from "node:test";
import assert from "node:assert/strict";
import {
  confirmedDraftAction,
  DRAFT_DIFF_MAX_CELLS,
  draftDeleteCopy,
  draftDiscardPreview,
  draftEditDecision,
  draftFailureReason,
  draftLineDiff,
  draftRowActions,
} from "./draft-actions.js";
import { en, zh } from "./locales.js";
import type { DraftPromptRecord } from "./draft-prompts.js";
import { DraftPromptRequestError } from "./draft-protocol.js";

const CREATED = "2026-01-01T00:00:00.000Z";
const UPDATED = "2026-01-01T00:00:01.000Z";

function storedDraft(
  over: Partial<DraftPromptRecord> = {},
): DraftPromptRecord {
  return {
    id: "d1",
    sessionId: "s1",
    workspaceId: "w1",
    text: "stored",
    sendInPlanMode: false,
    order: 0,
    status: "draft",
    createdAt: CREATED,
    updatedAt: UPDATED,
    ...over,
  };
}

test("every card state pins its control order", () => {
  const cases = [
    ["draft", false, ["send", "edit", "delete"]],
    ["draft", true, ["save", "cancel"]],
    ["sent", false, ["redraft", "delete"]],
    ["sent", true, ["save", "cancel"]],
  ] as const;
  for (const [status, editing, expected] of cases) {
    assert.deepEqual(
      draftRowActions(status, editing),
      expected,
      `${status}, editing=${editing}`,
    );
  }
});

test("editing hides send, redraft and delete, keeping save then cancel", () => {
  for (const status of ["draft", "sent"] as const) {
    const actions = draftRowActions(status, true);
    assert.deepEqual(actions, ["save", "cancel"]);
    assert.ok(!actions.includes("send"), "send must be hidden while editing");
    assert.ok(
      !actions.includes("redraft"),
      "redraft must be hidden while editing",
    );
    assert.ok(
      !actions.includes("delete"),
      "delete must be hidden while editing",
    );
  }
  // Closing the editor restores the read-only controls.
  assert.deepEqual(
    draftRowActions("draft", false),
    ["send", "edit", "delete"],
  );
  assert.deepEqual(draftRowActions("sent", false), ["redraft", "delete"]);
});

test("the delete confirmation copy follows the record status", () => {
  assert.deepEqual(draftDeleteCopy("draft"), {
    title: "confirm.deleteDraftTitle",
    description: "confirm.deleteDraftDescription",
  });
  assert.deepEqual(draftDeleteCopy("sent"), {
    title: "confirm.deleteSentTitle",
    description: "confirm.deleteSentDescription",
  });
  const sent = draftDeleteCopy("sent");
  for (const dictionary of [en, zh]) {
    assert.match(dictionary[sent.title], /sent prompt|已发送/u);
    assert.match(dictionary[sent.description], /sent prompt|已发送/u);
  }
});

test("send and delete only run once confirmed", () => {
  assert.equal(confirmedDraftAction(null, "draft", false), null);
  assert.equal(confirmedDraftAction("send", "draft", false), "send");
  assert.equal(confirmedDraftAction("delete", "draft", false), "delete");
});

test("a confirmation cannot run while editing or for a stale action", () => {
  assert.equal(confirmedDraftAction("send", "draft", true), null);
  assert.equal(confirmedDraftAction("delete", "draft", true), null);
  // A refetch may have frozen the record between opening and confirming.
  assert.equal(confirmedDraftAction("send", "sent", false), null);
  // Deleting a sent receipt is still a valid confirmed action.
  assert.equal(confirmedDraftAction("delete", "sent", false), "delete");
});

test("discarding is confirmed only while an editor is open", () => {
  assert.equal(confirmedDraftAction("discard", "draft", false), null);
  assert.equal(confirmedDraftAction("discard", "sent", false), null);
  assert.equal(confirmedDraftAction("discard", "draft", true), "discard");
});

test("cancel closes at once without a prompt when nothing changed", () => {
  assert.deepEqual(
    draftEditDecision(
      storedDraft(),
      { text: "stored", sendInPlanMode: false },
      "cancel",
    ),
    { write: null, close: true, confirmDiscard: false },
  );
});

test("cancel asks before discarding a text or plan-flag change", () => {
  for (
    const edit of [
      { text: "edited", sendInPlanMode: false },
      { text: "stored", sendInPlanMode: true },
      { text: "edited", sendInPlanMode: true },
    ]
  ) {
    assert.deepEqual(
      draftEditDecision(storedDraft(), edit, "cancel"),
      { write: null, close: false, confirmDiscard: true },
    );
  }
});

test("only Save produces a write, and it closes the editor", () => {
  const edited = { text: "edited", sendInPlanMode: true };
  // Editing state alone is local: cancel writes nothing, even when dirty.
  assert.equal(
    draftEditDecision(storedDraft(), edited, "cancel").write,
    null,
  );
  assert.deepEqual(
    draftEditDecision(storedDraft(), edited, "save"),
    { write: edited, close: true, confirmDiscard: false },
  );
  // An unchanged draft needs no write, and Save still closes the editor.
  assert.deepEqual(
    draftEditDecision(
      storedDraft(),
      { text: "stored", sendInPlanMode: false },
      "save",
    ),
    { write: null, close: true, confirmDiscard: false },
  );
  // Empty text is never a valid write, matching the store's rule.
  assert.deepEqual(
    draftEditDecision(
      storedDraft(),
      { text: "  ", sendInPlanMode: false },
      "save",
    ),
    { write: null, close: true, confirmDiscard: false },
  );
});

test("a discard diff removes the unsaved edit and restores the saved text", () => {
  const preview = draftDiscardPreview(
    storedDraft(),
    { text: "edited", sendInPlanMode: false },
  );
  assert.equal(preview.sameText, false);
  assert.deepEqual(preview.diff, [
    { kind: "removed", text: "edited" },
    { kind: "added", text: "stored" },
  ]);
});

test("each discard side keeps its own plan flag", () => {
  for (const [storedPlan, editPlan] of [[false, true], [true, false]]) {
    const preview = draftDiscardPreview(
      storedDraft({ sendInPlanMode: storedPlan }),
      { text: "edited", sendInPlanMode: editPlan },
    );
    assert.equal(preview.discarded.role, "discarded");
    assert.equal(preview.discarded.text, "edited");
    assert.equal(preview.discarded.sendInPlanMode, editPlan);
    assert.equal(preview.stored.role, "stored");
    assert.equal(preview.stored.text, "stored");
    assert.equal(preview.stored.sendInPlanMode, storedPlan);
  }
});

test("an identical text has no diff and both plan flags", () => {
  const preview = draftDiscardPreview(
    storedDraft({ text: "stored", sendInPlanMode: false }),
    { text: "stored", sendInPlanMode: true },
  );
  assert.equal(preview.sameText, true);
  assert.deepEqual(preview.diff, [], "a plan-only change has no text diff");
  assert.equal(preview.discarded.text, "stored");
  assert.equal(preview.discarded.sendInPlanMode, true);
  assert.equal(preview.stored.sendInPlanMode, false);
});

test("a line diff keeps context around an insertion", () => {
  assert.deepEqual(draftLineDiff("one\nthree", "one\ntwo\nthree"), [
    { kind: "context", text: "one" },
    { kind: "added", text: "two" },
    { kind: "context", text: "three" },
  ]);
});

test("a line diff keeps context around a deletion", () => {
  assert.deepEqual(draftLineDiff("one\ntwo\nthree", "one\nthree"), [
    { kind: "context", text: "one" },
    { kind: "removed", text: "two" },
    { kind: "context", text: "three" },
  ]);
});

test("a line diff removes the old line before adding the new one", () => {
  assert.deepEqual(draftLineDiff("old", "new"), [
    { kind: "removed", text: "old" },
    { kind: "added", text: "new" },
  ]);
});

test("identical texts need no diff", () => {
  assert.deepEqual(draftLineDiff("same\ntext", "same\ntext"), []);
});

test("a line diff handles an empty side", () => {
  assert.deepEqual(draftLineDiff("", "saved"), [
    { kind: "added", text: "saved" },
  ]);
  assert.deepEqual(draftLineDiff("unsaved", ""), [
    { kind: "removed", text: "unsaved" },
  ]);
});

test("a trailing newline is a visible change", () => {
  assert.deepEqual(draftLineDiff("line", "line\n"), [
    { kind: "context", text: "line" },
    { kind: "added", text: "" },
  ]);
  assert.deepEqual(draftLineDiff("line\n", "line"), [
    { kind: "context", text: "line" },
    { kind: "removed", text: "" },
  ]);
});

test("line-ending changes are not silently equal", () => {
  assert.deepEqual(draftLineDiff("a\r\nb", "a\nb"), [
    { kind: "removed", text: "a\r" },
    { kind: "added", text: "a" },
    { kind: "context", text: "b" },
  ]);
});

test("long unchanged runs collapse to a gap", () => {
  const oldLines = Array.from({ length: 20 }, (_, index) => `line ${index}`);
  const newLines = [...oldLines];
  newLines[2] = "changed 2";
  newLines[17] = "changed 17";
  const rows = draftLineDiff(oldLines.join("\n"), newLines.join("\n"));
  assert.deepEqual(
    rows.map((row) => row.kind),
    [
      "context",
      "context",
      "removed",
      "added",
      "context",
      "context",
      "context",
      "gap",
      "context",
      "context",
      "context",
      "removed",
      "added",
      "context",
      "context",
    ],
  );
  assert.deepEqual(
    rows.filter((row) => row.kind === "context").map((row) => row.text),
    [
      "line 0",
      "line 1",
      "line 3",
      "line 4",
      "line 5",
      "line 14",
      "line 15",
      "line 16",
      "line 18",
      "line 19",
    ],
  );
});

test("a diff over the table cap replaces the whole fragment", () => {
  const size = Math.ceil(Math.sqrt(DRAFT_DIFF_MAX_CELLS)) + 1;
  const oldText = Array.from({ length: size }, (_, index) => `old ${index}`)
    .join("\n");
  const newText = Array.from({ length: size }, (_, index) => `new ${index}`)
    .join("\n");
  const rows = draftLineDiff(oldText, newText);
  assert.equal(rows.length, size * 2);
  assert.deepEqual(
    rows.slice(0, size).map((row) => row.kind),
    Array.from({ length: size }, () => "removed"),
  );
  assert.deepEqual(
    rows.slice(size).map((row) => row.kind),
    Array.from({ length: size }, () => "added"),
  );
  assert.equal(rows[0].text, "old 0");
  assert.equal(rows[rows.length - 1].text, `new ${size - 1}`);
});

test("a load failure keeps the underlying reason", () => {
  assert.equal(
    draftFailureReason(
      new DraftPromptRequestError("internal", "store open failed (status 500)"),
    ),
    "store open failed (status 500)",
  );
  assert.equal(draftFailureReason(new Error("network down")), "network down");
  assert.equal(draftFailureReason(new Error("  ")), "");
  assert.equal(draftFailureReason("plain failure"), "plain failure");
});
