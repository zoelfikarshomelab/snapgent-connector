// SPDX-License-Identifier: GPL-3.0-or-later
// The message that carries the files the user tagged: their own words, and under them the files themselves.
//
// The wording is the voice of the start message and the reminder: a person talking to the model, not the output of a program.
// The model reads a message from the user, so it takes it as one (and does not answer it with a plan instead of doing the work).
// Pure: the text in, the text out.

/** The line that introduces the files, under the words the user wrote. */
export const FILES_HEADING =
  "Here are the files I tagged, exactly as they are right now (with their line numbers), so you can use them straight away and do not need to read them again:";

/**
 * The files that did not fit in the message: named, so the model knows they exist and can ask for them.
 * @param {string[]} paths
 */
export const filesLeftOut = (paths) =>
  `These did not fit in this message, so they are not attached: ${paths.join(", ")}. Ask me for them if you need them.`;

/**
 * The files of a folder that were left out because there were too many of them.
 * @param {number} count how many were left out
 * @param {number} max how many came along
 */
export const filesCut = (count, max) => `Only the first ${max} files of the folders came along; ${count} more were left out.`;

/**
 * The message to send: what the user wrote, and the files under it.
 * @param {{ text?: string, body?: string, notes?: string[] }} parts
 *   `text` is what the user typed, `body` the files as they were read, `notes` what did not fit.
 */
export function attachedFilesMessage({ text = "", body = "", notes = [] } = {}) {
  const blocks = [];
  const head = String(text || "").trim();
  const files = String(body || "").trim();
  const tail = (notes || []).map((note) => String(note || "").trim()).filter(Boolean);
  if (head) blocks.push(head);
  if (files) blocks.push(FILES_HEADING, files);
  if (tail.length) blocks.push(tail.join("\n"));
  return blocks.join("\n\n");
}
