// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { attachedFilesMessage } from "../src/domain/prompt/attached-files.js";
import { DEFAULT_TEMPLATES } from "../src/domain/prompt/templates.js";
import { createAttachments } from "../src/page/attachments.js";

describe("the message that carries the files the user tagged", () => {
  test("it reads like a person talking to the model", () => {
    const message = attachedFilesMessage({ text: "have a look at this", files: "===== a.txt =====\n1: hello" });
    assert.match(message, /^have a look at this\n\nHere are the files I tagged/);
    assert.ok(message.includes("===== a.txt =====\n1: hello"));
  });

  test("the files that did not fit are named in plain words", () => {
    const message = attachedFilesMessage({ text: "look", files: "===== a.txt =====\n1: hello", leftOut: ["b.txt", "c.txt"] });
    assert.match(message, /These did not fit in this message/);
    assert.ok(message.includes("b.txt, c.txt"));
  });

  test("the files of a folder that were left out are counted", () => {
    const message = attachedFilesMessage({ text: "look", files: "===== a.txt =====\n1: hello", cut: 3, max: 200 });
    assert.match(message, /Only the first 200 files of the folders came along/);
    assert.match(message, /3 files/);
  });

  test("nothing is said about the files that fit, when they all did", () => {
    const message = attachedFilesMessage({ text: "look", files: "===== a.txt =====\n1: hello" });
    assert.ok(!message.includes("did not fit"));
    assert.ok(!message.includes("Only the first"));
  });

  test("the wording is the user's: what they write is what the model reads", () => {
    const message = attachedFilesMessage({ template: "Mine:\n{{files}}", text: "look", files: "===== a.txt =====\n1: hello" });
    assert.equal(message, "Mine:\n===== a.txt =====\n1: hello");
  });

  test("an empty template falls back to the wording the extension ships with", () => {
    const message = attachedFilesMessage({ template: "", text: "look", files: "===== a.txt =====\n1: hello" });
    assert.ok(message.includes(DEFAULT_TEMPLATES.files.split("\n")[2]));
  });
});

describe("the page: the message that goes into the chat", () => {
  function setup({ templates } = {}) {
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
      preferences: { excludedFolders: () => [], templates: () => templates },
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

  test("the template of the preferences is the wording that is used", async () => {
    const { attachments, sent } = setup({ templates: { files: "Mine, with the files:\n{{files}}" } });
    await attachments.listFiles();
    attachments.takeOver();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(sent[0], "Mine, with the files:\n===== a.txt =====\n1: hello");
  });
});
