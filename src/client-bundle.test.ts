// SPDX-FileCopyrightText: 2026 Elouan Martinet <exa@elou.world>
//
// SPDX-License-Identifier: MIT

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The host page supplies React and the immediate Client UI packages through
// the browser module table. The bundle must require the canonical `/client`
// spellings instead of inlining a second copy of those modules.

const bundle = readFileSync(
  new URL("../dist/client/index.js", import.meta.url),
  "utf8",
);

test("the client bundle keeps harness UI primitives external at /client", () => {
  assert.match(
    bundle,
    /require\("@deepseek-ai\/dsh-client-ui-primitives\/client"\)/u,
  );
  assert.doesNotMatch(
    bundle,
    /require\("@deepseek-ai\/dsh-client-ui-primitives"\)/u,
  );
});

test("the client bundle keeps React and the JSX runtime external", () => {
  assert.match(bundle, /require\("react"\)/u);
  assert.match(bundle, /require\("react\/jsx-runtime"\)/u);
});
