// SPDX-FileCopyrightText: 2026 Elouan Martinet <exa@elou.world>
//
// SPDX-License-Identifier: MIT

// The confirmation dialog a draft's Send, Delete or Cancel button opens.
// Sending a draft appends a turn, deleting it cannot be undone, and canceling
// an edited draft throws its local changes away, so all three go through the
// same harness Modal the sibling plugin uses, with what each action will affect
// shown and Cancel as the initial focus: a stray Enter dismisses the dialog
// instead of confirming it. A send or delete shows the draft's complete text in
// a scrollable block. A discard shows a line diff from the unsaved edit to the
// stored version, so the user sees exactly what will be thrown away and what
// will be restored.
import type { TranslateNS } from "@deepseek-ai/dsh-client-locale/client";
import { Button, Modal } from "@deepseek-ai/dsh-client-ui-primitives/client";
import type { ReactNode } from "react";
import {
  type DraftConfirmedAction,
  draftDeleteCopy,
  type DraftDiffRow,
  type DraftDiscardPreview,
} from "../draft-actions.js";
import type { DraftPromptStatus } from "../draft-prompts.js";
import { NS } from "../locales.js";
import { PlanModeIndicator } from "./plan-mode-indicator.js";

/** One open confirmation: the action, what it affects, and the two outcomes. */
export interface DraftConfirmDialogProps {
  readonly action: DraftConfirmedAction;
  /** The complete text of the sent or deleted draft. */
  readonly text: string;
  /** Whether the sent or deleted draft is in plan mode. */
  readonly planMode: boolean;
  /** The record's status, which the delete copy follows. */
  readonly status: DraftPromptStatus;
  /** Both versions when discarding, or null for the other actions. */
  readonly discardPreview: DraftDiscardPreview | null;
  readonly t: TranslateNS<typeof NS>;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

/**
 * The plan-mode chip, or an explicit "off" so a flag-only change stays visible.
 * @param props - the flag and the translator.
 * @returns the chip or its off label.
 */
function PlanModeFlag(
  props: { readonly on: boolean; readonly t: TranslateNS<typeof NS> },
): ReactNode {
  if (props.on) return <PlanModeIndicator t={props.t} />;
  return (
    <span className="ddp-confirm-plan-off">{props.t("confirm.planOff")}</span>
  );
}

/**
 * The explicit comparison of the two versions' plan-mode flags, used whenever
 * the flag itself changes.
 * @param props - the discard preview and the translator.
 * @returns the discarded-to-stored flag row.
 */
function DraftPlanChange(
  props: {
    readonly preview: DraftDiscardPreview;
    readonly t: TranslateNS<typeof NS>;
  },
): ReactNode {
  const { preview, t } = props;
  return (
    <div className="ddp-confirm-plan-change">
      <div className="ddp-confirm-side">
        <span className="ddp-confirm-label">
          {t("confirm.discardedLabel")}
        </span>
        <PlanModeFlag on={preview.discarded.sendInPlanMode} t={t} />
      </div>
      <span className="ddp-confirm-arrow" aria-hidden="true">→</span>
      <div className="ddp-confirm-side">
        <span className="ddp-confirm-label">{t("confirm.storedLabel")}</span>
        <PlanModeFlag on={preview.stored.sendInPlanMode} t={t} />
      </div>
    </div>
  );
}

/**
 * One row of the discard diff: its sign and line, or the ellipsis that marks
 * omitted unchanged lines.
 * @param props - the diff row.
 * @returns the rendered row.
 */
function DraftDiffLine(props: { readonly row: DraftDiffRow }): ReactNode {
  const { row } = props;
  if (row.kind === "gap") {
    return (
      <div
        className="ddp-confirm-diff-line ddp-confirm-diff-gap"
        aria-hidden="true"
      >
        ⋯
      </div>
    );
  }
  return (
    <div className={`ddp-confirm-diff-line ddp-confirm-diff-${row.kind}`}>
      <span
        className="ddp-confirm-diff-sign"
        aria-hidden={row.kind === "context" ? "true" : undefined}
      >
        {row.kind === "added" ? "+" : row.kind === "removed" ? "-" : " "}
      </span>
      <span className="ddp-confirm-diff-text">{row.text}</span>
    </div>
  );
}

/**
 * The discard confirmation's body. A text change becomes a line diff from the
 * unsaved version to the stored one, with a plan comparison when that flag
 * changes too; when only the plan flag changed, the shared text appears once
 * and an explicit comparison shows the two flags.
 * @param props - the computed discard preview and the translator.
 * @returns the versions to compare.
 */
function DraftDiscardBody(
  props: {
    readonly preview: DraftDiscardPreview;
    readonly t: TranslateNS<typeof NS>;
  },
): ReactNode {
  const { preview, t } = props;
  if (preview.sameText) {
    return (
      <div className="ddp-confirm-sides">
        <div className="ddp-confirm-side">
          <div className="ddp-confirm-side-head">
            <span className="ddp-confirm-label">
              {t("confirm.unchangedLabel")}
            </span>
          </div>
          <div className="ddp-confirm-text">{preview.discarded.text}</div>
        </div>
        <div className="ddp-confirm-side">
          <div className="ddp-confirm-side-head">
            <span className="ddp-confirm-label">{t("confirm.planOnly")}</span>
          </div>
          <DraftPlanChange preview={preview} t={t} />
        </div>
      </div>
    );
  }
  const planChanged = preview.discarded.sendInPlanMode !==
    preview.stored.sendInPlanMode;
  return (
    <div className="ddp-confirm-sides">
      <div className="ddp-confirm-side">
        <div className="ddp-confirm-side-head">
          <span className="ddp-confirm-diff-legend">
            <span className="ddp-confirm-diff-legend-removed">
              - {t("confirm.discardedLabel")}
            </span>
            <span className="ddp-confirm-diff-legend-added">
              + {t("confirm.storedLabel")}
            </span>
          </span>
        </div>
        <div className="ddp-confirm-diff">
          {preview.diff.map((row, index) => (
            <DraftDiffLine key={index} row={row} />
          ))}
        </div>
        {planChanged ? <DraftPlanChange preview={preview} t={t} /> : null}
      </div>
    </div>
  );
}

/**
 * Draw the confirmation dialog for one draft action.
 * @param props - action, full text, discard preview, copy, and the cancel and
 * confirm callbacks.
 * @returns the portaled dialog.
 */
export function DraftConfirmDialog(props: DraftConfirmDialogProps): ReactNode {
  const {
    action,
    text,
    planMode,
    status,
    discardPreview,
    t,
    onCancel,
    onConfirm,
  } = props;
  const send = action === "send";
  const discard = action === "discard";
  const deleteCopy = draftDeleteCopy(status);
  const title = discard
    ? "confirm.discardTitle"
    : send
    ? "confirm.sendTitle"
    : deleteCopy.title;
  const description = discard
    ? "confirm.discardDescription"
    : send
    ? "confirm.sendDescription"
    : deleteCopy.description;
  const confirmLabel = discard
    ? t("draft.discard")
    : send
    ? t("draft.send")
    : t("draft.delete");
  let body: ReactNode = null;
  if (discard) {
    body = discardPreview === null
      ? null
      : <DraftDiscardBody preview={discardPreview} t={t} />;
  } else if (text !== "" || planMode) {
    body = (
      <div className="ddp-confirm-preview-block">
        {text === "" ? null : <div className="ddp-confirm-text">{text}</div>}
        {planMode
          ? (
            <div className="ddp-composer-row">
              <PlanModeIndicator t={t} />
            </div>
          )
          : null}
      </div>
    );
  }
  return (
    <Modal
      open
      onClose={onCancel}
      title={t(title)}
      description={t(description)}
      closeLabel={t("cancel")}
      footer={
        <>
          <Button variant="primary" size="sm" onClick={onConfirm}>
            {confirmLabel}
          </Button>
          <Button
            variant="outline"
            size="sm"
            data-modal-autofocus=""
            onClick={onCancel}
          >
            {t("cancel")}
          </Button>
        </>
      }
    >
      {body}
    </Modal>
  );
}
