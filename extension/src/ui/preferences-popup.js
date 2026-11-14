// SPDX-License-Identifier: GPL-3.0-or-later
// The preferences panel: message size, commands per reply, the pauses of the agent, the wording of the messages the extension
// sends to the AI, the folders left out of the attachable files, and the project instruction files the agent reads at a start.
// Each change is saved as it is made. Opened from the menu behind the "switch AI" pill.

import { MAX_BATCH_CALLS, MAX_PROMPT_CHARS, MIN_BATCH_CALLS, MIN_PROMPT_CHARS } from "../domain/prompt/budget.js";
import { DEFAULT_CONTEXT_FILES } from "../domain/prompt/context-file.js";
import { parseFolderNames } from "../domain/prompt/excluded-folders.js";
import { DEFAULT_TEMPLATES, TEMPLATE_NAMES, placeholderList } from "../domain/prompt/templates.js";
import { escapeHtml as esc, setHtml } from "./html.js";
import { closeButton, mountPopup } from "./popup.js";
import { bindSlider, slider } from "./preference-controls.js";
import { bindDelays, delayFields, resetDelays } from "./preference-delays.js";
import { bindFormatButtons, formatButtons } from "./preference-formats.js";

const CHARS_STEP = 10000;
const BOX = "border:1px solid rgba(128,128,128,.4);border-radius:6px";
const MONO = "font:11px ui-monospace,Consolas,monospace";

const charsText = (chars) => `${Math.round(chars / 1000)}k chars (~${Math.round(chars / 4000)}k tokens)`;
const callsText = (count) => `${count} command${count === 1 ? "" : "s"}`;

// What each template is for, and what the user may put in it.
const TEMPLATE_NOTES = {
  start: ["Start message", "The first message of a session: how we work together, the commands you may use, the project tree and the instructions of the project. It ends with the question that asks the AI to answer with one word and wait."],
  reminder: ["Reminder", "A short note under a result now and then, so a long chat does not lose the exact command names. It is a note for the AI, not one of your messages."],
  result: ["A command that worked", "What the AI reads when a command ran fine: the command as it would be typed, and what it returned."],
  error: ["A command that failed", "What the AI reads when a command did not work: the command, what went wrong, and the call as it should be written."],
  resend: ["Reminder in a long chat", "The instructions again, sent to the AI in a long conversation when it starts to forget how we work. It rides along under a result."],
  files: ["The files you tagged", "What the AI reads when you attach files to your message: your own words, the files themselves, and what did not fit."],
  output: ["A message that goes out as a file", "What the AI reads when a message is too long to type and is attached to the chat as a file instead: the note that points at the file."],
  format: ["Command format", "How the AI writes a command: the shape it is taught, which the start message, the reminder and the example of a command that failed all repeat. Empty means the JSON shape. The extension reads both shapes whatever you write here."],
};

/**
 * @param {{ document: Document,
 *           values: { chars: number, calls: number, folders: string[], contextFiles?: string[], templates?: Record<string, string> },
 *           defaults: { folders: string[], contextFiles?: string[], templates?: Record<string, string> },
 *           save: { chars: (value: number) => void, calls: (value: number) => void, folders: (list: string[]) => void, contextFiles?: (list: string[]) => void, templates?: (all: Record<string, string>) => void } }} deps
 */
export function openPreferences({ document, values, defaults, save, actions = {} }) {
  const contextFiles = values.contextFiles || [];
  const defaultContextFiles = defaults.contextFiles || DEFAULT_CONTEXT_FILES;
  const templates = { ...DEFAULT_TEMPLATES, ...(values.templates || {}) };
  const defaultTemplates = { ...DEFAULT_TEMPLATES, ...(defaults.templates || {}) };
  const { pop, close } = mountPopup(document);
  const row = (id, title, note = "") =>
    `<button class="zs-site-opt" id="${id}" type="button"><span class="zs-site-name"><span>${title}</span>` +
    (note ? `<span class="zs-site-host">${note}</span>` : "") + `</span></button>`;
  // Only offered on a calibrated site (`values.site` is undefined otherwise); null means it has no values of its own yet.
  const siteBox = values.site !== undefined && save.site
    ? `<label class="zs-pref" style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="zs-pref-site" style="margin-top:3px"><span><b>Only for this site</b>` +
      `<span class="zs-mcp-pop-note" style="display:block">Keep these two values in this AI's calibration: they go with Export calibration, and other sites keep the general values.</span></span></label>`
    : "";
  const asFileBox = `<label class="zs-pref" style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="zs-pref-asfile" style="margin-top:3px"><span><b>Output as file</b>` +
    `<span class="zs-mcp-pop-note" style="display:block">A message longer than the message size is attached to the chat as a .txt file instead of being sent in parts (up to 5, the rest cut). Turn it on only for an AI that reads attached files.</span></span></label>`;
  const tick = (id, title, note) => `<label class="zs-pref" style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="${id}" style="margin-top:3px"><span><b>${title}</b>` +
    `<span class="zs-mcp-pop-note" style="display:block">${note}</span></span></label>`;
  const startBoxes = tick("zs-pref-start-tree", "Send the project tree at the start",
    "The list of the project's files and folders goes in the first message, within a share of the message size. The folders left out of attachments (below) are left out of it too. Turn it off to save tokens: the AI can still run the tree command.") +
    tick("zs-pref-start-context", "Send the project instruction files at the start",
      "The first file found in the list below (usually AGENTS.md) goes in the first message. Turn it off and the AI will not see these instructions unless you point it to the file.");
  const siteSection = actions.onCalibrate
    ? `<section class="zs-menu-sec"><div class="zs-sec-label"><span>This site</span></div>` +
      row("zs-cal-start", "Calibrate this site", "teach it where the text box, send button and replies are") +
      row("zs-cal-captcha", "Calibrate bot check alert", "while the puzzle is on screen, click it: a sound then plays whenever it appears") +
      row("zs-cal-captcha-sound", "Test bot check sound", "plays the alert sound now, no calibration or puzzle needed") +
      row("zs-cal-export", "Export calibration") + row("zs-cal-import", "Import calibration") +
      row("zs-cal-diag", "Copy diagnostics", "what it finds on this page, no text of the chat") +
      row("zs-cal-remove", "Remove calibration") + `</section>` +
      `<section class="zs-menu-sec"><div class="zs-sec-label"><span>All sites</span></div>` +
      row("zs-cal-export-all", "Export all calibrations", "one file, kept apart per AI") +
      row("zs-cal-import-all", "Import calibrations…", "choose which AIs to take from the files") + `</section>`
    : "";
  // One field per template, each with the button that writes it into the text box, right under it.
  const templateField = (name) => {
    const [title, note] = TEMPLATE_NOTES[name] || [name, ""];
    const fill = actions.onFillTemplate
      ? `<button id="zs-pref-tpl-${name}-fill" type="button" class="zs-mcp-pop-btn zs-mcp-pop-btn-block" style="margin-top:6px">Fill the text box with an example</button>`
      : "";
    return `<div class="zs-pref"><div style="font-weight:600">${title}</div>` +
      `<div class="zs-mcp-pop-note">${note}</div>` +
      `<textarea id="zs-pref-tpl-${name}" rows="8" spellcheck="false" style="width:100%;box-sizing:border-box;margin-top:8px;${MONO};background:transparent;color:inherit;${BOX};padding:6px" ` +
      `aria-label="${title}">${esc(templates[name] || "")}</textarea>` +
      (placeholderList(name) ? `<div class="zs-mcp-pop-note">You may use ${placeholderList(name)}. A paragraph whose value is empty is left out of the message.</div>` : "") +
      (name === "format" ? formatButtons() : "") +
      fill + `</div>`;
  };
  const templateSection =
    `<div class="zs-pref"><div style="font-weight:600">The wording of the messages the AI reads</div>` +
    `<div class="zs-mcp-pop-note">These are the messages the extension sends to the AI: the start of a session, the reminder, what a command returns, the files you attach, and the note that points at a file when a message is too long. Write them as you would say it in a chat. Each change is saved as it is made.</div></div>` +
    TEMPLATE_NAMES.map(templateField).join("") +
    (actions.onFillStartMessage
      ? `<div class="zs-pref"><button id="zs-pref-start-fill" type="button" class="zs-mcp-pop-btn zs-mcp-pop-btn-block">Fill the text box with the real start message</button>` +
        `<div class="zs-mcp-pop-note">Writes the exact message the Start button would send (instructions, commands, project tree) into the text box, without sending it or starting a session. Check it there, then press Start in a new chat to send it for real.</div></div>`
      : "") +
    (actions.onFillReminder
      ? `<div class="zs-pref"><button id="zs-pref-reminder-fill" type="button" class="zs-mcp-pop-btn zs-mcp-pop-btn-block">Fill the text box with the real reminder</button>` +
        `<div class="zs-mcp-pop-note">Writes the automatic reminder the AI gets under a result now and then (the command list and how many commands one reply may carry) into the text box, without sending it.</div></div>`
      : "");
  setHtml(pop,
    `<div class="zs-mcp-pop-card zs-pref-card" role="dialog" aria-label="Preferences"><div class="zs-mcp-pop-head"><span>Preferences</span>${closeButton}</div>` +
    `<div class="zs-mcp-pop-body">` +
    slider("zs-pref-chars", "Message size", MIN_PROMPT_CHARS, MAX_PROMPT_CHARS, CHARS_STEP,
      "The most one message to the chat may hold. Longer output goes in the next messages (up to 5), the rest is cut in the middle. About 4 characters per token.") +
    slider("zs-pref-calls", "Commands per reply", MIN_BATCH_CALLS, MAX_BATCH_CALLS, 1,
      "How many commands the AI may send in one reply. They run in order and are answered in one message; any beyond it are reported as not run.") +
    delayFields() + asFileBox + siteBox + startBoxes +
    (actions.onCopyTest
      ? slider("zs-pref-lorem", "Test text size", MIN_PROMPT_CHARS, MAX_PROMPT_CHARS, CHARS_STEP,
        "Copies this many characters of lorem ipsum to the clipboard, to paste into the chat and see how much one message it accepts. Fill the text box writes it the way the extension writes its own messages, which a site may treat differently from a paste of your own. Nothing is saved.") +
        `<div class="zs-pref"><button id="zs-pref-lorem-copy" type="button" class="zs-mcp-pop-btn zs-mcp-pop-btn-block">Copy test text</button>` +
        (actions.onFillTest ? `<button id="zs-pref-lorem-fill" type="button" class="zs-mcp-pop-btn zs-mcp-pop-btn-block" style="margin-top:6px">Fill the text box</button>` : "") +
        (actions.onAttachTest ? `<select id="zs-pref-lorem-method" aria-label="How to attach the file" style="margin-top:6px;width:100%"><option value="paste">as a pasted file</option><option value="input">through the file input</option><option value="drop">as a dropped file</option></select><button id="zs-pref-lorem-file" type="button" class="zs-mcp-pop-btn zs-mcp-pop-btn-block" style="margin-top:6px">Fill the text box with a .txt file</button>` : "") + `</div>`
      : "") +
    templateSection +
    `<div class="zs-pref"><div style="font-weight:600">Folders left out of attachments</div>` +
    `<textarea id="zs-pref-folders" rows="7" spellcheck="false" style="width:100%;box-sizing:border-box;margin-top:8px;${MONO};background:transparent;color:inherit;${BOX};padding:6px" ` +
    `aria-label="Folders left out of attachments">${esc(values.folders.join("\n"))}</textarea>` +
    `<div class="zs-mcp-pop-note">One folder name per line (or separated by commas): a folder of that name is skipped wherever it is, in the <code>@</code> list, in the Files menu and in the project tree sent at the start. ` +
    `For the <code>@</code> list, in a git project the project's own <code>.gitignore</code> applies on top.</div></div>` +
    `<div class="zs-pref"><div style="font-weight:600">Project instruction files</div>` +
    `<textarea id="zs-pref-context" rows="4" spellcheck="false" style="width:100%;box-sizing:border-box;margin-top:8px;${MONO};background:transparent;color:inherit;${BOX};padding:6px" ` +
    `aria-label="Project instruction files">${esc(contextFiles.join("\n"))}</textarea>` +
    `<div class="zs-mcp-pop-note">One file name per line. The first one found in the workspace is sent to the AI as project instructions when a session starts (usually <code>AGENTS.md</code>).</div></div>` +
    siteSection +
    `</div>` +
    `<div class="zs-mcp-pop-foot"><button id="zs-pref-reset" class="zs-mcp-pop-btn zs-mcp-pop-btn-block">Restore the defaults</button></div></div>`);
  pop.querySelector(".zs-mcp-pop-close").addEventListener("click", close);

  const bind = (id, value, show, store) => bindSlider(pop, id, value, show, store);
  // With "Only for this site" ticked the sliders write to this AI's calibration, otherwise to the general preferences.
  const own = values.site || null;
  let useSite = !!own;
  const general = { chars: values.chars, calls: values.calls, asFile: !!values.asFile };
  const sliderValue = (id) => Number(pop.querySelector(`#${id}`).value);
  const both = () => ({ chars: sliderValue("zs-pref-chars"), calls: sliderValue("zs-pref-calls"), asFile: pop.querySelector("#zs-pref-asfile").checked });
  bind("zs-pref-chars", own && own.chars ? own.chars : values.chars, charsText, (value) => { if (useSite) save.site(both()); else { general.chars = value; save.chars(value); } });
  bind("zs-pref-calls", own && own.calls ? own.calls : values.calls, callsText, (value) => { if (useSite) save.site(both()); else { general.calls = value; save.calls(value); } });
  // The pauses are general: every site waits the same.
  bindDelays(pop, values, save);
  const asFileTick = pop.querySelector("#zs-pref-asfile");
  asFileTick.checked = own && typeof own.asFile === "boolean" ? own.asFile : !!values.asFile;
  asFileTick.addEventListener("change", () => {
    if (useSite) { save.site(both()); return; }
    general.asFile = asFileTick.checked;
    if (save.asFile) save.asFile(asFileTick.checked);
  });
  // What the start message carries: on unless saved as off, and saved as soon as it is ticked.
  for (const [id, key, value] of [["zs-pref-start-tree", "startTree", values.startTree], ["zs-pref-start-context", "startContext", values.startContext]]) {
    const box = pop.querySelector(`#${id}`);
    box.checked = value !== false;
    box.addEventListener("change", () => { if (save[key]) save[key](box.checked); });
  }
  const loremSize = pop.querySelector("#zs-pref-lorem");
  if (loremSize) {
    bind("zs-pref-lorem", 100000, charsText, () => {});
    pop.querySelector("#zs-pref-lorem-copy").addEventListener("click", () => actions.onCopyTest(Number(loremSize.value)));
    const attach = pop.querySelector("#zs-pref-lorem-file");
    if (attach) attach.addEventListener("click", () => { const size = Number(loremSize.value); const method = pop.querySelector("#zs-pref-lorem-method").value; close(); actions.onAttachTest(size, method); });
    const fill = pop.querySelector("#zs-pref-lorem-fill");
    if (fill) fill.addEventListener("click", () => { const size = Number(loremSize.value); close(); actions.onFillTest(size); });
  }
  const startFill = pop.querySelector("#zs-pref-start-fill");
  if (startFill) startFill.addEventListener("click", () => { close(); actions.onFillStartMessage(); });
  const reminderFill = pop.querySelector("#zs-pref-reminder-fill");
  if (reminderFill) reminderFill.addEventListener("click", () => { close(); actions.onFillReminder(); });
  // The templates: each field is saved as it is changed, and its button writes an example into the text box.
  for (const name of TEMPLATE_NAMES) {
    const box = pop.querySelector(`#zs-pref-tpl-${name}`);
    if (!box) continue;
    for (const type of ["keydown", "keyup", "keypress"]) box.addEventListener(type, (event) => event.stopPropagation());
    box.addEventListener("change", () => {
      templates[name] = box.value;
      if (save.templates) save.templates({ ...templates });
    });
    const fill = pop.querySelector(`#zs-pref-tpl-${name}-fill`);
    if (fill) fill.addEventListener("click", () => { close(); actions.onFillTemplate(name, box.value); });
  }
  // The two ready-made command shapes, for the call-format box.
  bindFormatButtons(pop);
  const siteTick = pop.querySelector("#zs-pref-site");
  if (siteTick) {
    siteTick.checked = useSite;
    siteTick.addEventListener("change", () => {
      useSite = siteTick.checked;
      if (useSite) { save.site(both()); return; }
      save.site(null);
      asFileTick.checked = general.asFile;
      for (const [id, value] of [["zs-pref-chars", general.chars], ["zs-pref-calls", general.calls]]) {
        const input = pop.querySelector(`#${id}`);
        input.value = String(value);
        input.dispatchEvent(new (document.defaultView.Event)("input"));
      }
    });
  }

  const folders = pop.querySelector("#zs-pref-folders");
  // Typing here must not trigger the site's own keyboard shortcuts.
  for (const type of ["keydown", "keyup", "keypress"]) folders.addEventListener(type, (event) => event.stopPropagation());
  folders.addEventListener("change", () => save.folders(parseFolderNames(folders.value)));

  const contextBox = pop.querySelector("#zs-pref-context");
  for (const type of ["keydown", "keyup", "keypress"]) contextBox.addEventListener(type, (event) => event.stopPropagation());
  contextBox.addEventListener("change", () => { if (save.contextFiles) save.contextFiles(contextBox.value.split("\n").map((s) => s.trim()).filter(Boolean)); });
  const action = (id, fn) => { const el = pop.querySelector(`#${id}`); if (el && fn) el.addEventListener("click", () => { close(); fn(); }); };
  action("zs-cal-start", actions.onCalibrate);
  action("zs-cal-captcha", actions.onCalibrateCaptcha);
  action("zs-cal-captcha-sound", actions.onTestCaptchaSound);
  action("zs-cal-export", actions.onExportCal);
  action("zs-cal-import", actions.onImportCal);
  action("zs-cal-diag", actions.onCopyDiag);
  action("zs-cal-remove", actions.onRemoveCal);
  action("zs-cal-export-all", actions.onExportAll);
  action("zs-cal-import-all", actions.onImportAll);
  pop.querySelector("#zs-pref-reset").addEventListener("click", () => {
    folders.value = defaults.folders.join("\n");
    save.folders(defaults.folders);
    // The pauses go back to none.
    resetDelays(pop, save);
    for (const id of ["zs-pref-start-context", "zs-pref-start-tree"]) pop.querySelector(`#${id}`).checked = true;
    if (save.startContext) save.startContext(true);
    if (save.startTree) save.startTree(true);
    if (save.contextFiles) {
      contextBox.value = defaultContextFiles.join("\n");
      save.contextFiles(defaultContextFiles);
    }
    // The templates go back to the wording the extension ships with.
    for (const name of TEMPLATE_NAMES) {
      const box = pop.querySelector(`#zs-pref-tpl-${name}`);
      if (!box) continue;
      box.value = defaultTemplates[name] || "";
      templates[name] = box.value;
    }
    if (save.templates) save.templates({ ...templates });
  });
}
