// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { attachedFilesMessage, filesCut, filesLeftOut, FILES_HEADING } from "../src/domain/prompt/attached-files.js";
import { createAttachments } from "../src/page/attachments.js";

describe("the message that carries the files the user tagged", () => {
  test("it reads like a person talking to the model", () => {
    const message = attachedFilesMessage({ text: "have a look at this", body: "===== a.txt =====\n1: hello" });
    assert.ok(message.startsWith("have a look at this"));
    assert.ok(message.includes(FILES_HEADING));
    assert.ok(message.includes("===== a.txt =====\n1: hello"));
    assert.match(message, /^have a look at this\n\nHere are the files I tagged/);
  });

  test("the files that did not fit are named in plain words", () => {
    const note = filesLeftOut(["b.txt", "c.txt"]);
    assert.match(note, /did not fit in this message/);
    assert.ok(note.includes("b.txt, c.txt"));
    const cut = filesCut(3, 200);
    assert.match(cut, /first 200 files/);
    assert.match(cut, /3 more were left out/);
  });

  test("nothing but the files is left when the user wrote nothing, and no empty part is shown", () => {
    const message = attachedFilesMessage({ text: "  ", body: "===== a.txt =====\n1: hello", notes: [] });
    assert.equal(message, `${FILES_HEADING}\n\n===== a.txt =====\n1: hello`);
    const bare = attachedFilesMessage({ text: "hi", body: "", notes: [""] });
    assert.equal(bare, "hi");
  });
});

describe("the page: the message that goes into the chat", () => {
  function setup() {
    const sent = [];
    const state = { filesChangedAt: 0, injecting: false };
    const tools = {
      runner: {
        run: async ({ tool }) => {
          if (tool === "find_files") return { ok: true, body: JSON.stringify(["a.txt", "b.txt"]) };
          if (tool === "read_files") return { ok: true, body: "===== a.txt =====\n1: hello" };
          return { ok: true, body: "" };
        },
      },
      catalogue: { active: () => [{ name: "find_files" }] },
    };
    const attachments = createAttachments({
      provider: { editorText: () => "have a look at @a.txt" },
      state,
      tools,
      chat: { submit: async (text) => { sent.push(text); return { base: true }; } },
      bar: { cover() {}, coverLabel() {}, banner() {} },
      budget: { limit: () => 50000, asFile: () => false },
      parts: { hold() {} },
      preferences: { excludedFolders: () => [] },
      startTurn() {},
      diag() {},
    });
    return { attachments, sent };
  }

  test("the model reads the words of the user, not the output of a program", async () => {
    const { attachments, sent } = setup();
    await attachments.listFiles();
    assert.equal(attachments.takeOver(), true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(sent.length, 1);
    assert.match(sent[0], /^have a look at @a\.txt\n\nHere are the files I tagged/);
    assert.ok(sent[0].includes("===== a.txt =====\n1: hello"));
    assert.doesNotMatch(sent[0], /Attached files \(their current contents/);
  });
});
