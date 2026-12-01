// SPDX-License-Identifier: GPL-3.0-or-later
// Commands the user switched off for the AI. Pure: names in, a verdict or a shorter list out.

import { bareToolName } from "./names.js";

/** Whether `name` is in the user's list of switched-off commands (a server prefix is ignored on both sides). */
export function isDisabled(name, disabled) {
  const bare = bareToolName(name);
  return (disabled || []).some((item) => bareToolName(item) === bare);
}

/** The tools the AI may be offered: everything but the switched-off ones. */
export function withoutDisabled(tools, disabled) {
  return tools.filter((tool) => !isDisabled(tool.name, disabled));
}
