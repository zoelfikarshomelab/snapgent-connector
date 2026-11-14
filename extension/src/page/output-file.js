// SPDX-License-Identifier: GPL-3.0-or-later
// "Output as file": a message longer than the message size goes to the chat as a .txt file instead of in parts. The file is given to the
// page through its file input, the same way the Preferences' test button does (provider.attachFile); the composer then only holds a short
// note that points at it. Off by default, because not every AI reads attached files. The start message never comes through here (see
// `submitInline` in page/chat.js): a session is recognised by its words on the page. Nothing is decided by looking for those words in the
// text, because a file the user tags may quote them too, and such a message would then be typed whole and refused by the site.
//
// The wording of the note is the user's (see domain/prompt/templates.js): it says, as a person would, that the message was too long
// and is therefore in the attached file.

import { trimMiddle } from "../domain/prompt/budget.js";
import { DEFAULT_TEMPLATES, renderTemplate } from "../domain/prompt/templates.js";

export const FILE_NAME = "snapgent-message.txt";
// The page shows the attachment a moment after the input fires; sending before that would send the note alone.
const UPLOAD_WAIT_MS = 1500;

/**
 * The note the composer holds instead of the message: it points at the file.
 * @param {number} chars how big the message was
 * @param {string} [template] the user's wording
 */
export const fileNote = (chars, template = "") =>
  renderTemplate(template || DEFAULT_TEMPLATES.output, { file: FILE_NAME, chars: chars.toLocaleString("en-US") });

/** @param {{ provider: object, budget?: object|null, diag?: Function, sleep?: (ms: number) => Promise<void>, makeFile?: (text: string) => File, templates?: () => Record<string, string> }} deps */
export function createOutputFile({ provider, budget = null, diag = () => {}, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), makeFile = (text) => new File([text], FILE_NAME, { type: "text/plain" }), templates = () => ({}) }) {
  /** The wording of the note, the user's own when they wrote one. */
  const note = (chars) => {
    const saved = templates() || {};
    return fileNote(chars, saved.output || "");
  };
  return {
    /** The text to type into the composer: `text` itself, or the note after the file was attached. */
    async prepare(text) {
      if (!budget || typeof budget.asFile !== "function" || !budget.asFile()) return text;
      const limit = budget.limit();
      if (text.length <= limit || typeof provider.attachFile !== "function") return text;
      try {
        await provider.attachFile(makeFile(text), "input");
        await sleep(UPLOAD_WAIT_MS);
        diag("outputFile.attached", { chars: text.length });
        // A note the user made longer than the site accepts would be refused, and the file would be there without a word about it.
        const written = note(text.length);
        return written.length <= limit ? written : trimMiddle(written, limit, "this note");
      } catch (error) {
        // No file input right now: better a message that fits, with its middle cut, than one the site refuses.
        diag("outputFile.failed", { msg: String((error && error.message) || error) });
        return trimMiddle(text, limit, "this message");
      }
    },
  };
}
