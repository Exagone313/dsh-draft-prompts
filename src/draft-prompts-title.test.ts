// SPDX-FileCopyrightText: 2026 Elouan Martinet <exa@elou.world>
//
// SPDX-License-Identifier: MIT

import test from "node:test";
import assert from "node:assert/strict";
import type { IconProps } from "@deepseek-ai/dsh-client-ui-primitives/client";
import type { TranslateNS } from "@deepseek-ai/dsh-client-locale/client";
import type { ReactElement } from "react";
import {
  DRAFT_PROMPTS_TAB_TITLE_ICON_CLASS,
  DRAFT_PROMPTS_TAB_TITLE_ICON_SIZE,
  draftPromptsTitle,
  type DraftPromptsTitleProps,
} from "./client/draft-prompts-title.js";
import { draftPromptsGuideIcon } from "./client/guide-icon.js";
import { NS } from "./locales.js";

// The chip must wear the same artwork as the "Draft prompts" card on the
// Start page, not a second glyph that only looks similar. These checks pass the
// card's resolved icon through the title factory and assert the factory renders
// that exact component at the chip's size, with the bare label as fallback.

const SVG_URL =
  "data:image/svg+xml,%3Csvg%20viewBox%3D%220%200%2064%2064%22%2F%3E";

/** A translate stub: the factory must read the label through the seat. */
const t = ((key: string) => key) as unknown as TranslateNS<typeof NS>;

/** The framework share is irrelevant here; only the locale seat is read. */
const props = { t } as unknown as DraftPromptsTitleProps;

test("the chip reuses the guide card's icon at the chip's size", () => {
  const icon = draftPromptsGuideIcon(SVG_URL);
  assert.ok(icon, "the guide card's icon must exist for this check");

  const element = draftPromptsTitle(icon)(props) as ReactElement<{
    children: [ReactElement<IconProps>, string];
  }>;
  const [glyph, label] = element.props.children;

  assert.equal(glyph.type, icon, "the title must render the same component");
  assert.equal(glyph.props.size, DRAFT_PROMPTS_TAB_TITLE_ICON_SIZE);
  assert.equal(glyph.props.className, DRAFT_PROMPTS_TAB_TITLE_ICON_CLASS);
  assert.equal(label, "tab.title", "the label comes from the locale seat");

  const artwork = (icon as (props: IconProps) => unknown)(
    glyph.props,
  ) as ReactElement<{ src: string; width: number; height: number }>;
  assert.equal(artwork.props.src, SVG_URL);
  assert.equal(artwork.props.width, DRAFT_PROMPTS_TAB_TITLE_ICON_SIZE);
  assert.equal(artwork.props.height, DRAFT_PROMPTS_TAB_TITLE_ICON_SIZE);
});

test("an unresolved artwork keeps the bare label on the chip", () => {
  const element = draftPromptsTitle(undefined)(props) as ReactElement<{
    children: [undefined, string];
  }>;

  assert.equal(element.props.children[0], undefined);
  assert.equal(element.props.children[1], "tab.title");
});
