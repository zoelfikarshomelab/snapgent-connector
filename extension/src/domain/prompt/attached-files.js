// SPDX-License-Identifier: GPL-3.0-or-later
// The message that carries the files the user tagged: their own words, and under them the files themselves.
//
// The wording is the user's (see domain/prompt/templates.js), in the voice of the start message and the reminder: a person
// talking to the model, not the output of a program. Pure: the text in, the text out.

import { DEFAULT_TEMPLATES, renderTemplate } from "./templates.js";

/**
 * The message to send: what the user wrote, and the files under it.
 *
 * A part whose value is empty is left out of the message (the wording of the template says so too), so the files that did not
 * fit are only mentioned when there are any.
 *
 * @param {{ template?: string, text?: string, files?: string, leftOut?: string[], cut?: number, max?: number }} parts
 *   `text` is what the user typed, `files` the files as they were read, `leftOut` the files that did not fit in the message,
 *   `cut` how many files of a folder were left out, `max` how many files come along in one message.
 */
export function attachedFilesMessage({ template = "", text = "", files = "", leftOut = [], cut = 0, max = 0 } = {}) {
  return renderTemplate(template || DEFAULT_TEMPLATES.files, {
    text: String(text || "").trim(),
    files: String(files || "").trim(),
    left_out: leftOut.length ? leftOut.join(", ") : "",
    cut: cut > 0 ? `${cut} file${cut === 1 ? "" : "s"}` : "",
    max: max > 0 ? String(max) : "",
  });
}
