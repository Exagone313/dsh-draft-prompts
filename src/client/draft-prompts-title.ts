// SPDX-FileCopyrightText: 2026 Elouan Martinet <exa@elou.world>
//
// SPDX-License-Identifier: MIT

// The chip's title: the plugin artwork the "Draft prompts" card shows on the
// Start (guide) page, followed by the live label. A tab adds a glyph to its
// chip only through the optional `sidebar.right.pane.tab.title` seat; without
// this registration the chip shows the definition's bare text. The icon is
// injected instead of imported so the title module stays free of the `./icon`
// asset resolution, which only the client bundle can perform.
import type { IconProps } from "@deepseek-ai/dsh-client-ui-primitives/client";
import type {
  PropsLocale,
  PropsRuntime,
} from "@deepseek-ai/dsh-client-ui-slots/client";
import type {} from "@deepseek-ai/dsh-client-ui-sidebar-right/client";
import {
  type ComponentType,
  createElement,
  Fragment,
  type ReactNode,
} from "react";
import { NS } from "../locales.js";

/** Class the chip applies to the glyph; the artwork carries its own ink. */
export const DRAFT_PROMPTS_TAB_TITLE_ICON_CLASS = "ddp-tab-title-icon";

/** Square edge the chip gives the glyph, matching the Start tab's compass. */
export const DRAFT_PROMPTS_TAB_TITLE_ICON_SIZE = 16;

/** Everything the title seat receives: the tab hook and the plugin's copy. */
export type DraftPromptsTitleProps =
  & PropsRuntime<"sidebar.right.pane.tab.title">
  & PropsLocale<typeof NS>;

/**
 * Build the chip's title from the same glyph the guide card renders.
 *
 * Pass the resolved `./icon` component, not path data, so the chip, the guide
 * card and the plugin inventory cannot drift to different artwork. A bundle
 * whose asset did not resolve keeps the bare label.
 * @param icon - the resolved guide-card glyph, or `undefined` without one.
 * @returns the title component the `sidebar.right.pane.tab.title` seat renders.
 */
export function draftPromptsTitle(
  icon: ComponentType<IconProps> | undefined,
): (props: DraftPromptsTitleProps) => ReactNode {
  return function DraftPromptsTitle({ t }: DraftPromptsTitleProps): ReactNode {
    const glyph = icon === undefined ? undefined : createElement(icon, {
      size: DRAFT_PROMPTS_TAB_TITLE_ICON_SIZE,
      className: DRAFT_PROMPTS_TAB_TITLE_ICON_CLASS,
    });
    return createElement(Fragment, null, glyph, t("tab.title"));
  };
}
