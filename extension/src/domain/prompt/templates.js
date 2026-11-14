// SPDX-License-Identifier: GPL-3.0-or-later
// The texts the extension sends to the AI, written the way a person would write them in a chat: the first message of a session,
// the reminder under a result, the answer of a command that worked, the report of one that failed, and the note that repeats the
// instructions in a long conversation.
//
// Every one of them is a template the user can rewrite in the preferences. The extension fills the placeholders and leaves out a
// paragraph whose value is empty, so an optional part (the project tree, the instruction file) simply does not appear when there
// is nothing to show. Pure: a template in, text out.

import { JSON_SPEC } from "../tools/call-format.js";

/** The placeholder the shape of a command is written at. */
export const CALL_FORMAT_PLACEHOLDER = "{{call_format}}";

/** The templates there are, in the order the preferences panel shows them. */
export const TEMPLATE_NAMES = ["start", "reminder", "result", "error", "resend", "files", "format"];

/** What each template may use. Anything else is left empty. */
export const PLACEHOLDERS = {
  start: ["project", "where", "target", "commands", "tree", "instructions", "instructions_file", "calls", "skills", "notes", "extra", "ask", "call_format"],
  reminder: ["target", "commands", "calls", "call_format"],
  result: ["command", "name", "output"],
  error: ["command", "name", "error", "example"],
  resend: ["brief", "project", "target"],
  files: ["text", "files", "left_out", "cut", "max"],
  format: [],
};

const ASK = 'If that is all clear, just reply "understood" and wait. Do not run anything yet: I will tell you what I want to do.';

export const DEFAULT_TEMPLATES = {
  start: `Hi. {{project}} is your current workspace.

{{where}}

You and I are working on it together: you look at the files, change them and run commands for me, and everything you run comes back to you here.

The instructions I keep for this project (from {{instructions_file}}):
{{instructions}}

Skills I keep in this project (reusable instructions: read a skill's SKILL.md with read_files first when a task matches one, and never run its scripts without asking me):
{{skills}}

I have an MCP server ({{target}}) running for this chat, so you can work in the project instead of only telling me what to do. Nothing of yours reaches my machine on its own, so everything you know about the project has to come from the commands below:

These are the commands you can use:
{{commands}}

This is what the project looks like (junk folders such as node_modules and .git are left out):
{{tree}}

A note about this chat site:
{{notes}}

Something more from me:
{{extra}}

{{call_format}}

It runs here in {{project}}, and what it returned comes back in my next message, each answer naming the command it came from. Use only the commands and parameters listed for you. If one you need is missing, or something is offline, say so plainly instead of claiming the task is done.

A few habits that keep this quick and cheap:
- You may write {{calls}} in one reply, each in its own block. They run in order and you get ONE message back with every result. Group commands that do not depend on each other (for example \`tree\` and a \`read_files\` of files you already know you need). If a command needs the result of an earlier one, wait for that result instead. A failing command stops the rest of the group.
- Everything sent back to you shares one size limit. Output that is too long is cut in the middle (the start and the end are kept); files or commands that do not fit are listed as not read / not run, so ask for them in your next reply. Prefer a few targeted commands over reading everything.
- A long command output reaches you as a preview: only its first and last lines, with a note in the middle that says how many lines were left out. That note has a run_id: use \`get_command_output\` with it to read the whole log, or only more of the end with a negative start_line (for example -200 when something failed), rather than running the command again.
- When my message ends with the files I tagged (each one under a \`===== path =====\` line), those are the files as they are right now, with their line numbers: use them straight away, and do not read them again unless you need more than is shown.
- To explore, start from the project tree, then \`read_files\` with several related files in one call. Do not read files one at a time when a bulk read is possible. When read_files offers a relations option, its footer (the chain of files each one calls into, with their line ranges) comes by default: use it to find what to read next, then read just the pieces you need with ranges instead of whole files, and pass \`relations: false\` when you re-read something you already have the footer for.
- Stay inside the folder and the files I ask about, and never make broad or destructive changes without asking me first.
- If a command fails, use the error to adjust the next one, and never pretend it worked.
- Write each command in the block shown above, not as a native function call.
- When you are done, sum up briefly what you did.

{{ask}}`,

  reminder: `A quick reminder, not a new task and nothing to answer: these are the commands you can use ({{target}}), with their exact names and parameters.

{{commands}}

{{call_format}}

You may write {{calls}} in one reply; they run in order and are answered in one message.`,

  result: `I ran \`{{command}}\` for you. Here is what came back:

{{output}}`,

  error: `The command \`{{command}}\` did not work:

{{error}}

Here is how that command should be written, so that it runs:

{{example}}`,

  resend: `A note from me, not a new task: there is nothing to answer here. In a long chat this can get lost, so here is how we are working together once more. The commands do run on my machine, and what they return is what you have been getting from me. Just carry on with the task; do not acknowledge this note.

{{brief}}`,

  // The files the user tagged, under the words they wrote. The placeholders hold the parts: what the user typed, the files
  // themselves, the files that did not fit and how many of a folder were left out.
  files: `{{text}}

Here are the files I tagged, exactly as they are right now (with their line numbers), so you can use them straight away and do not need to read them again:
{{files}}

These did not fit in this message, so they are not attached. Ask me for them if you need them:
{{left_out}}

Only the first {{max}} files of the folders came along. How many were left out:
{{cut}}`,

  // The shape of a command: what the model is taught, and what every other message about a command repeats. Empty means the
  // JSON envelope (the shape the extension has always read).
  format: JSON_SPEC,
};

const PLACEHOLDER = /\{\{\s*([a-z_]+)\s*\}\}/g;

/**
 * The template with the shape of a command in it, whatever the user wrote.
 *
 * A template the extension shipped before the shape became a template of its own still carries the paragraph that taught the
 * JSON shape; that paragraph is replaced by the shape in use, so the two never stand next to each other. A template that
 * never mentioned the shape at all gets it before the closing question: without it the model writes commands the extension
 * does not read.
 *
 * @param {string} template
 * @returns {string}
 */
export function ensureCallFormat(template) {
  const text = String(template || "");
  if (text.includes(CALL_FORMAT_PLACEHOLDER)) return text;
  if (text.includes(JSON_SPEC)) return text.replace(JSON_SPEC, CALL_FORMAT_PLACEHOLDER);
  const blocks = text.split(/\n\s*\n/);
  const at = blocks.findIndex((block) => block.includes("{{ask}}"));
  if (at === -1) return [...blocks, CALL_FORMAT_PLACEHOLDER].join("\n\n");
  return [...blocks.slice(0, at), CALL_FORMAT_PLACEHOLDER, ...blocks.slice(at)].join("\n\n");
}

/**
 * Fill the placeholders of a template.
 * A paragraph that holds an empty value is left out, unless it still says something of its own (a label ending in a colon goes
 * with its value, so it goes too).
 * @param {string} template
 * @param {Record<string, string>} values
 * @returns {string}
 */
export function renderTemplate(template, values = {}) {
  const blocks = String(template || "").split(/\n\s*\n/);
  const kept = [];
  for (const block of blocks) {
    const rendered = renderBlock(block, values);
    if (rendered !== null) kept.push(rendered);
  }
  return kept.join("\n\n").trim();
}

function renderBlock(block, values) {
  let empty = false;
  const filled = block.replace(PLACEHOLDER, (_, key) => {
    const value = values ? values[key] : undefined;
    if (value === undefined || value === null || String(value).trim() === "") {
      empty = true;
      return "";
    }
    return String(value);
  });
  if (!empty) return filled.trim();
  const rest = filled.trim();
  if (!rest || rest.endsWith(":")) return null;
  return rest;
}

/**
 * The templates to use: the ones the user saved, and the default for every template they left empty (an empty template would
 * leave the AI without the instructions it needs).
 * @param {unknown} saved
 * @returns {Record<string, string>}
 */
export function clampTemplates(saved) {
  const given = saved && typeof saved === "object" ? saved : {};
  const out = {};
  for (const name of TEMPLATE_NAMES) {
    const value = typeof given[name] === "string" ? given[name] : "";
    out[name] = value.trim() ? value : DEFAULT_TEMPLATES[name];
  }
  return out;
}

/** The closing line of the start message: the model is asked to answer with one word and wait. */
export const askLine = () => ASK;

/** The list of placeholders a template may use, as one line for the preferences panel. */
export const placeholderList = (name) => (PLACEHOLDERS[name] || []).map((key) => `{{${key}}}`).join(" ");

/**
 * Example values for a template, so the preferences panel can show what the message looks like without running anything.
 */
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
  }[name] || {};
}
