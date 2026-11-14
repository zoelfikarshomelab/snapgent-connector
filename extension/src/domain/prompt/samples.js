// SPDX-License-Identifier: GPL-3.0-or-later
// Example values for the templates, so the preferences panel can show what a message looks like without running anything.
// Pure: the name of a template in, the values it may use out.

import { JSON_SPEC } from "../tools/call-format.js";
import { ASK } from "./templates.js";

export function sampleValues(name) {
  return {
    start: {
      project: "snapgent-connector",
      where: "It is at /home/me/snapgent-connector, and it is a git repository.",
      target: "VS Code",
      commands: "read_files(paths) - Read files as bulk text\ntree(path) - Show a filtered tree of the workspace",
      tree: "snapgent-connector\n├── extension\n└── server",
      instructions: "use pnpm, never npm",
      instructions_file: "AGENTS.md",
      calls: "at most 5 commands",
      ask: ASK,
      call_format: JSON_SPEC,
    },
    reminder: {
      target: "VS Code",
      commands: "read_files(paths) - Read files as bulk text\ntree(path) - Show a filtered tree of the workspace",
      calls: "at most 5 commands",
      call_format: JSON_SPEC,
    },
    result: {
      command: "tree .",
      name: "tree",
      output: "snapgent-connector\n├── extension\n│   └── src\n└── server",
    },
    error: {
      command: "tree .",
      name: "tree",
      error: "the folder /nope does not exist.",
      example: '{"command":"tree","params":{"path":"."}}',
    },
    resend: {
      brief: "the instructions again, in full",
      project: "snapgent-connector",
      target: "VS Code",
    },
    files: {
      text: "have a look at these",
      files: "===== src/a.js =====\n1: export const a = 1;\n===== src/b.js =====\n1: export const b = 2;",
      left_out: "src/c.js, src/d.js",
      cut: "3 files",
      max: "200",
    },
    output: {
      file: "snapgent-message.txt",
      chars: "30,000",
    },
  }[name] || {};
}
