// SPDX-FileCopyrightText: 2026 Elouan Martinet <exa@elou.world>
//
// SPDX-License-Identifier: MIT

// The pure action rules of one draft card: which controls the row offers, the
// confirmation gate a send, delete or discard has to pass, and the text and
// diff the confirmation dialog shows. Keeping them free of React and the DOM
// lets the browser half and the tests share one source of truth.
import {
  draftEditDirty,
  type DraftEditState,
  type DraftPromptRecord,
  type DraftPromptStatus,
} from "./draft-prompts.js";
import type { DraftPromptsKey } from "./locales.js";

/**
 * The reason a list read failed, for the tab's error line. The client's request
 * error already carries the route's message and status (or the parse failure),
 * so surfacing its message keeps the line actionable instead of generic.
 * @param error - the caught failure.
 * @returns the detail to show after the generic sentence; empty when there is none.
 */
export function draftFailureReason(error: unknown): string {
  if (error instanceof Error) return error.message.trim();
  return String(error).trim();
}

/** One control a pending or sent draft card can offer. */
export type DraftRowAction =
  | "edit"
  | "save"
  | "cancel"
  | "send"
  | "redraft"
  | "delete";

/** The actions a confirmation dialog can authorize. */
export type DraftConfirmedAction = "send" | "delete" | "discard";

/**
 * The controls a card offers, in the order they render: the confirming or
 * primary action first, then the other non-destructive ones, and Cancel or the
 * destructive action last. While the inline editor is open only Save and Cancel
 * remain, Save first; a half-edited draft must not be sent, redrafted or
 * deleted, so those controls disappear until editing ends.
 * @param status - whether the draft is still pending or already sent.
 * @param editing - whether the row's inline editor is open.
 * @returns the actions to render, in display order.
 */
export function draftRowActions(
  status: DraftPromptStatus,
  editing: boolean,
): readonly DraftRowAction[] {
  if (editing) return ["save", "cancel"];
  return status === "sent" ? ["redraft", "delete"] : ["send", "edit", "delete"];
}

/**
 * Resolve the action a confirmation dialog may run. A send or a delete reaches
 * the host only through this gate: no request means no action, an open editor
 * refuses both, and a sent record can no longer be sent (only resent). A
 * discard is the exception: it only makes sense while an editor is open.
 * @param request - the action the dialog was opened for, or null when closed.
 * @param status - the record's current status, which a refetch may have changed.
 * @param editing - whether the row's inline editor is open.
 * @returns the action to run now, or null when the dialog may not run one.
 */
export function confirmedDraftAction(
  request: DraftConfirmedAction | null,
  status: DraftPromptStatus,
  editing: boolean,
): DraftConfirmedAction | null {
  if (request === null) return null;
  if (request === "discard") return editing ? "discard" : null;
  if (editing) return null;
  if (request === "send" && status !== "draft") return null;
  return request;
}

/** The title and description the delete confirmation shows. */
export interface DraftDeleteCopy {
  /** The modal title, naming the kind of record being deleted. */
  readonly title: DraftPromptsKey;
  /** The modal description, naming what will be removed. */
  readonly description: DraftPromptsKey;
}

/**
 * Name the record being deleted the way the list does: a pending record is a
 * draft, while a sent record is a sent prompt, so the dialog never calls a
 * receipt a draft. Only Delete is status-dependent; sending and discarding can
 * only ever affect a pending draft.
 * @param status - the record's current status.
 * @returns the copy keys for that record's delete confirmation.
 */
export function draftDeleteCopy(status: DraftPromptStatus): DraftDeleteCopy {
  return status === "sent"
    ? {
      title: "confirm.deleteSentTitle",
      description: "confirm.deleteSentDescription",
    }
    : {
      title: "confirm.deleteDraftTitle",
      description: "confirm.deleteDraftDescription",
    };
}

/** What the inline editor does when it handles Save or Cancel. */
export type DraftEditIntent = "save" | "cancel";

/** The pure outcome of one explicit editor action. */
export interface DraftEditDecision {
  /**
   * The text and plan flag to persist, or null when this action writes
   * nothing. Cancel never writes; Save only writes a dirty, non-empty edit.
   */
  readonly write: DraftEditState | null;
  /** Whether the editor closes after this action. */
  readonly close: boolean;
  /** Whether Cancel has to confirm that the local edit will be discarded. */
  readonly confirmDiscard: boolean;
}

/**
 * Decide what an explicit Save or Cancel does, without touching React. A
 * changed text or plan flag is still only local state: nothing reaches the
 * host until Save asks for the write, and Cancel asks before throwing the
 * local state away only when there is something to discard.
 * @param draft - the stored record the editor is open against.
 * @param edit - the editor's current text and plan flag.
 * @param intent - the explicit action the user took.
 * @returns the write, close, and discard-confirmation outcome.
 */
export function draftEditDecision(
  draft: DraftPromptRecord,
  edit: DraftEditState,
  intent: DraftEditIntent,
): DraftEditDecision {
  const dirty = draftEditDirty(draft, edit);
  if (intent === "cancel") {
    return dirty
      ? { write: null, close: false, confirmDiscard: true }
      : { write: null, close: true, confirmDiscard: false };
  }
  return {
    write: dirty && edit.text.trim() !== "" ? edit : null,
    close: true,
    confirmDiscard: false,
  };
}

/** One version of a draft that the discard confirmation compares. */
export interface DraftConfirmSide {
  /** Which version this is: the editor's local state or the stored record. */
  readonly role: "discarded" | "stored";
  /** Full text of this version. */
  readonly text: string;
  /** Whether this version would send in plan mode. */
  readonly sendInPlanMode: boolean;
}

/** One row of the line diff a discard confirmation shows. */
export type DraftDiffRowKind = "context" | "added" | "removed" | "gap";

/** One line of a discard diff, or the gap that hides unchanged lines. */
export interface DraftDiffRow {
  /** Added restores the saved version; removed discards the unsaved one. */
  readonly kind: DraftDiffRowKind;
  /** Source line; empty for a gap row. */
  readonly text: string;
}

/** Unchanged lines kept on each side of a change before a gap collapses them. */
const DRAFT_DIFF_CONTEXT_LINES = 3;

/**
 * Largest line-pair table the diff searches before falling back to replacing
 * the whole changed fragment. The cap keeps a huge draft from allocating a
 * quadratic table or blocking the dialog.
 */
export const DRAFT_DIFF_MAX_CELLS = 250_000;

/**
 * Split a draft into its lines, keeping an empty final line so a trailing
 * newline is a real change instead of being silently ignored.
 * @param text - the draft text.
 * @returns the lines, or no lines for empty text.
 */
function draftDiffLines(text: string): readonly string[] {
  return text === "" ? [] : text.split("\n");
}

/**
 * Compare the old and new middle fragments with a longest-common-subsequence
 * table and append one row per line. A table over the cap falls back to
 * removing every old line and adding every new one.
 * @param oldLines - lines only in the old text.
 * @param newLines - lines only in the new text.
 * @returns the change rows, without the surrounding shared context.
 */
function draftDiffMiddle(
  oldLines: readonly string[],
  newLines: readonly string[],
): readonly DraftDiffRow[] {
  const rows: DraftDiffRow[] = [];
  if (oldLines.length === 0) {
    return newLines.map((text): DraftDiffRow => ({ kind: "added", text }));
  }
  if (newLines.length === 0) {
    return oldLines.map((text): DraftDiffRow => ({ kind: "removed", text }));
  }
  if (oldLines.length * newLines.length > DRAFT_DIFF_MAX_CELLS) {
    for (const text of oldLines) rows.push({ kind: "removed", text });
    for (const text of newLines) rows.push({ kind: "added", text });
    return rows;
  }
  const width = newLines.length + 1;
  const table = new Uint32Array((oldLines.length + 1) * width);
  for (let oldIndex = oldLines.length - 1; oldIndex >= 0; oldIndex--) {
    for (let newIndex = newLines.length - 1; newIndex >= 0; newIndex--) {
      table[oldIndex * width + newIndex] = oldLines[oldIndex] ===
          newLines[newIndex]
        ? table[(oldIndex + 1) * width + newIndex + 1] + 1
        : Math.max(
          table[(oldIndex + 1) * width + newIndex],
          table[oldIndex * width + newIndex + 1],
        );
    }
  }
  let oldIndex = 0;
  let newIndex = 0;
  while (oldIndex < oldLines.length && newIndex < newLines.length) {
    if (oldLines[oldIndex] === newLines[newIndex]) {
      rows.push({ kind: "context", text: oldLines[oldIndex] });
      oldIndex++;
      newIndex++;
    } else if (
      table[(oldIndex + 1) * width + newIndex] >=
        table[oldIndex * width + newIndex + 1]
    ) {
      rows.push({ kind: "removed", text: oldLines[oldIndex] });
      oldIndex++;
    } else {
      rows.push({ kind: "added", text: newLines[newIndex] });
      newIndex++;
    }
  }
  while (oldIndex < oldLines.length) {
    rows.push({ kind: "removed", text: oldLines[oldIndex] });
    oldIndex++;
  }
  while (newIndex < newLines.length) {
    rows.push({ kind: "added", text: newLines[newIndex] });
    newIndex++;
  }
  return rows;
}

/**
 * Keep a little context around each change and replace longer unchanged runs
 * with one gap row, so the dialog opens on the changes instead of the whole
 * prompt.
 * @param rows - the raw context and change rows.
 * @returns the rows to render.
 */
function draftDiffCollapse(
  rows: readonly DraftDiffRow[],
): readonly DraftDiffRow[] {
  const collapsed: DraftDiffRow[] = [];
  let index = 0;
  while (index < rows.length) {
    if (rows[index].kind !== "context") {
      collapsed.push(rows[index]);
      index++;
      continue;
    }
    let end = index + 1;
    while (end < rows.length && rows[end].kind === "context") end++;
    const run = rows.slice(index, end);
    if (index === 0) {
      collapsed.push(
        ...run.slice(Math.max(0, run.length - DRAFT_DIFF_CONTEXT_LINES)),
      );
    } else if (end === rows.length) {
      collapsed.push(...run.slice(0, DRAFT_DIFF_CONTEXT_LINES));
    } else if (run.length > DRAFT_DIFF_CONTEXT_LINES * 2) {
      collapsed.push(...run.slice(0, DRAFT_DIFF_CONTEXT_LINES));
      collapsed.push({ kind: "gap", text: "" });
      collapsed.push(...run.slice(run.length - DRAFT_DIFF_CONTEXT_LINES));
    } else {
      collapsed.push(...run);
    }
    index = end;
  }
  return collapsed;
}

/**
 * Diff two draft texts line by line for Cancel's confirmation. Removed rows are
 * the discarded text, added rows the stored text it reverts to; unchanged runs
 * keep a little context and collapse to a gap.
 * @param oldText - the discarded (unsaved) text.
 * @param newText - the stored text the draft reverts to.
 * @returns the rows to render; empty when both texts are equal.
 */
export function draftLineDiff(
  oldText: string,
  newText: string,
): readonly DraftDiffRow[] {
  if (oldText === newText) return [];
  const oldLines = draftDiffLines(oldText);
  const newLines = draftDiffLines(newText);
  let prefix = 0;
  while (
    prefix < oldLines.length && prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < oldLines.length - prefix && suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] ===
      newLines[newLines.length - 1 - suffix]
  ) {
    suffix++;
  }
  const rows: DraftDiffRow[] = [];
  for (let index = 0; index < prefix; index++) {
    rows.push({ kind: "context", text: oldLines[index] });
  }
  rows.push(
    ...draftDiffMiddle(
      oldLines.slice(prefix, oldLines.length - suffix),
      newLines.slice(prefix, newLines.length - suffix),
    ),
  );
  for (let index = oldLines.length - suffix; index < oldLines.length; index++) {
    rows.push({ kind: "context", text: oldLines[index] });
  }
  if (rows.every((row) => row.kind === "context")) return [];
  return draftDiffCollapse(rows);
}

/** The two sides a discard confirmation compares, and the diff to render. */
export interface DraftDiscardPreview {
  /** The editor's version, which Cancel throws away. */
  readonly discarded: DraftConfirmSide;
  /** The stored version Cancel reverts to. */
  readonly stored: DraftConfirmSide;
  /**
   * The line diff from the discarded version to the stored one, so removed
   * rows are the unsaved changes and added rows the restored saved text.
   */
  readonly diff: readonly DraftDiffRow[];
  /** Whether both versions share their text, so only the plan flag differs. */
  readonly sameText: boolean;
}

/**
 * Compare the editor's local state with the stored record for Cancel's
 * confirmation: what the user would lose, what the draft would revert to, and
 * the line diff between them. The discarded side uses the editor's current
 * plan toggle, the stored side the record's flag; neither side stands in for
 * the other.
 * @param draft - the stored record the editor is open against.
 * @param edit - the editor's current text and plan flag.
 * @returns the sides and diff to show, each keeping its own plan flag.
 */
export function draftDiscardPreview(
  draft: DraftPromptRecord,
  edit: DraftEditState,
): DraftDiscardPreview {
  const discarded: DraftConfirmSide = {
    role: "discarded",
    text: edit.text,
    sendInPlanMode: edit.sendInPlanMode,
  };
  const stored: DraftConfirmSide = {
    role: "stored",
    text: draft.text,
    sendInPlanMode: draft.sendInPlanMode,
  };
  const sameText = edit.text === draft.text;
  return {
    discarded,
    stored,
    diff: sameText ? [] : draftLineDiff(discarded.text, stored.text),
    sameText,
  };
}
