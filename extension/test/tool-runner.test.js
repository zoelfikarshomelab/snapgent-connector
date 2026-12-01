import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { ToolCatalogue } from "../src/application/tool-catalogue.js";
import { ToolRunner } from "../src/application/tool-runner.js";
import { FEEDBACK } from "../src/domain/prompt/feedback.js";
import { DEFAULT_TEMPLATES } from "../src/domain/prompt/templates.js";
import { fakeBridge, fakeSession, fakeSink, fakeTimers, fakeVisibility, flush, tool } from "./support/fakes.js";

const templates = () => DEFAULT_TEMPLATES;

function setupRoot(root, over = {}) {
  const timers = fakeTimers();
  const bridge = fakeBridge({ tools: over.tools ?? [tool("read_file", { path: { type: "string" } })] });
  const sess = fakeSession(over.session);
  const catalogue = new ToolCatalogue({ bridge, session: sess, now: timers.now });
  const runner = new ToolRunner({ bridge, catalogue, session: sess, visibility: fakeVisibility(), sink: fakeSink(), timers, workspaceRoot: () => root, templates });
  return { runner, bridge };
}

describe("ToolRunner: the folder the chat works in", () => {
  test("every VS Code call carries it, and a model-written one is dropped", async () => {
    const { runner, bridge } = setupRoot("/work/portofolio");
    await runner.run({ tool: "read_file", arguments: { path: "a", __snapgent_root: "/etc" } });
    assert.equal(bridge.calls[0].arguments.__snapgent_root, "/work/portofolio");
  });
  test("with VS Code closed (no commands offered) the model is told to ask the user, not given an empty list", async () => {
    const { runner, bridge } = setupRoot("/work/portofolio", { tools: [] });
    const answer = await runner.run({ tool: "read_file", arguments: { path: "a" } });
    assert.match(answer.text, /open that folder in their editor/);
    assert.equal(answer.isError, true);
    assert.equal(bridge.calls.length, 0);
  });
});

describe("ToolRunner: folders left out of attachments", () => {
  function setupExcluded(folders) {
    const timers = fakeTimers();
    const bridge = fakeBridge({ tools: [tool("tree"), tool("find_files"), tool("search_files"), tool("read_file", { path: { type: "string" } })] });
    const sess = fakeSession();
    const catalogue = new ToolCatalogue({ bridge, session: sess, now: timers.now });
    const runner = new ToolRunner({ bridge, catalogue, session: sess, visibility: fakeVisibility(), sink: fakeSink(), timers, excludedFolders: () => folders, templates });
    return { runner, bridge };
  }
  test("a tree the model asks for carries the list", async () => {
    const { runner, bridge } = setupExcluded([".sqlx", "bruno"]);
    await runner.run({ tool: "tree", arguments: {} });
    assert.deepEqual(bridge.calls[0].arguments.exclude, [".sqlx", "bruno"]);
  });
  test("the model's own exclude is kept and joined, without repeats", async () => {
    const { runner, bridge } = setupExcluded([".sqlx", "dist"]);
    await runner.run({ tool: "search_files", arguments: { path: ".", query: "x", exclude: ["dist", "logs"] } });
    assert.deepEqual(bridge.calls[0].arguments.exclude, ["dist", "logs", ".sqlx"]);
  });
  test("find_files for the file list (exclude_only) is left as it is", async () => {
    const { runner, bridge } = setupExcluded([".sqlx"]);
    await runner.run({ tool: "find_files", arguments: { path: ".", exclude: ["a"], exclude_only: true } });
    assert.deepEqual(bridge.calls[0].arguments.exclude, ["a"]);
  });
  test("other commands and an empty list are not touched", async () => {
    const one = setupExcluded([".sqlx"]);
    await one.runner.run({ tool: "read_file", arguments: { path: "a" } });
    assert.equal("exclude" in one.bridge.calls[0].arguments, false);
    const none = setupExcluded([]);
    await none.runner.run({ tool: "tree", arguments: {} });
    assert.equal("exclude" in none.bridge.calls[0].arguments, false);
  });
});

function setup({ tools = [tool("read_file", { path: { type: "string" } }), tool("git_status")], results, session, visibility } = {}) {
  const timers = fakeTimers();
  const bridge = fakeBridge({ tools, results });
  const sess = fakeSession(session);
  const catalogue = new ToolCatalogue({ bridge, session: sess, now: timers.now });
  const sink = fakeSink();
  const vis = fakeVisibility(visibility);
  const runner = new ToolRunner({ bridge, catalogue, session: sess, visibility: vis, sink, timers, templates });
  return { runner, bridge, session: sess, sink, vis, timers, catalogue };
}

describe("ToolRunner.run — real tools", () => {
  test("a successful call names the command and shows what it returned", async () => {
    const { runner, bridge } = setup({ results: { read_file: { ok: true, text: "file body" } } });
    const answer = await runner.run({ tool: "read_file", arguments: { path: "a.js" } });
    assert.equal(answer.body, "file body");
    assert.match(answer.text, /I ran `read_file a\.js` for you/);
    assert.match(answer.text, /file body/);
    assert.equal(answer.isError, false);
    assert.deepEqual(bridge.calls, [{ name: "read_file", arguments: { path: "a.js", __snapgent_mode: "manual" }, timeout: 120000, server: "snapgent" }]);
  });

  test("loads the catalogue lazily on the first call", async () => {
    const { runner, bridge } = setup();
    await runner.run({ tool: "git_status" });
    assert.equal(bridge.listCalls, 1);
  });

  test("a call without a name is a malformed-command error", async () => {
    const { runner } = setup();
    const answer = await runner.run({});
    assert.equal(answer.isError, true);
    assert.match(answer.text, /could not be read/);
  });

  test("an unknown tool lists the valid names and never reaches the bridge", async () => {
    const { runner, bridge } = setup();
    const answer = await runner.run({ tool: "rm_rf" });
    assert.match(answer.text, /there is no command called "rm_rf"/);
    assert.match(answer.text, /read_file, git_status/);
    assert.equal(bridge.calls.length, 0);
  });

  test("a disabled server refuses to run anything", async () => {
    const { runner, bridge } = setup({ session: { enabled: new Set() } });
    assert.match((await runner.run({ tool: "read_file" })).text, /disabled by the user/);
    assert.equal(bridge.calls.length, 0);
  });

  test("a prefix naming another server is refused", async () => {
    const { runner, bridge } = setup();
    assert.match((await runner.run({ tool: "other/read_file" })).text, /Only the selected target "snapgent"/);
    assert.equal(bridge.calls.length, 0);
  });

  test("bridge errors become feedback for the model", async () => {
    const { runner } = setup({ results: { read_file: { ok: false, kind: "disconnected" }, git_status: { ok: false, error: "boom" } } });
    assert.match((await runner.run({ tool: "read_file" })).text, /bridge is unreachable/);
    const failed = await runner.run({ tool: "git_status" });
    assert.equal(failed.isError, true);
    assert.match(failed.text, /boom/);
    assert.match(failed.text, /did not work/);
    assert.ok(failed.text.includes('{"command":"git_status","params":{}}'), "the call that works is shown");
  });

  test("a stale extension notifies the sink and tells the model to reload", async () => {
    const { runner, sink } = setup({ results: { read_file: { ok: false, kind: "stale-extension", error: "context invalidated" } } });
    const answer = await runner.run({ tool: "read_file" });
    assert.match(answer.text, /RELOAD THIS PAGE/);
    assert.deepEqual(sink.log.stale, [{ error: "context invalidated", name: "read_file" }]);
  });
});

describe("ToolRunner.run — images", () => {
  const image = { data: "AAAA", mimeType: "image/png" };

  test("without vision the image is refused and not stashed", async () => {
    const { runner, sink } = setup({ results: { read_file: { ok: true, text: "x", images: [image] } } });
    assert.match((await runner.run({ tool: "read_file" })).text, /cannot see images/);
    assert.equal(sink.log.images.length, 0);
  });

  test("with vision the images go to the sink and the text mentions the attachment", async () => {
    const { runner, sink } = setup({ session: { vision: true }, results: { read_file: { ok: true, text: "shot", images: [image] } } });
    assert.match((await runner.run({ tool: "read_file" })).text, /image is attached to this message/);
    assert.deepEqual(sink.log.images, [{ images: [image], name: "read_file" }]);
  });
});

describe("ToolRunner.run — virtual commands", () => {
  test("list_commands renders the selected server's catalogue without calling a tool", async () => {
    const { runner, bridge } = setup();
    const answer = await runner.run({ tool: "list_commands" });
    assert.match(answer.body, /^snapgent commands \(2\):/);
    assert.match(answer.body, /read_file: read_file tool/);
    assert.match(answer.text, /I ran `list_commands` for you/);
    assert.equal(bridge.calls.length, 0);
  });

  test("asking for another server gets a generic refusal", async () => {
    const { runner } = setup();
    assert.match((await runner.run({ tool: "list_commands", arguments: { server: "secret" } })).text, /server "secret" is not available/);
  });

  test("list_mcp_servers reports only the selected, enabled server", async () => {
    const { runner } = setup({ session: { servers: [{ id: "snapgent", alive: true, tools: 2 }, { id: "other", alive: true, tools: 9 }] } });
    const answer = await runner.run({ tool: "list_mcp_servers" });
    assert.match(answer.body, /- snapgent: Snapgent MCP \(default target\) - 2 commands available/);
    assert.doesNotMatch(answer.body, /other/);
  });
});

describe("ToolRunner.run — hidden tab and stop", () => {
  test("waits for the tab to become visible before running", async () => {
    const { runner, bridge, vis, sink } = setup({ visibility: { hidden: true } });
    await runner.run({ tool: "git_status" });
    assert.equal(vis.state.waits, 1);
    assert.equal(bridge.calls.length, 1);
    assert.ok(sink.log.events.some((e) => e.event === "tool.waitVisible"));
  });

  test("stopped while parked: the command is not run", async () => {
    const { runner, bridge } = setup({ visibility: { hidden: true, becomesVisible: false } });
    assert.match((await runner.run({ tool: "git_status" })).text, /not run: you stopped it/);
    assert.equal(bridge.calls.length, 0);
  });

  test("Stop during a long call returns promptly, and says the command was stopped", async () => {
    const { runner, session, timers } = setup({ results: { git_status: () => new Promise(() => {}) } });
    const pending = runner.run({ tool: "git_status" });
    await flush();
    session.state.stopped = true;
    timers.advance(150);
    assert.match((await pending).text, /stopped/);
  });
});

describe("ToolRunner — the terminal panel follows the job", () => {
  function setupTerminal({ tools = [tool("run_command", { command: { type: "string" } })], results, jobKey } = {}) {
    const timers = fakeTimers();
    const bridge = fakeBridge({ tools, results });
    const sess = fakeSession();
    const catalogue = new ToolCatalogue({ bridge, session: sess, now: timers.now });
    const calls = [];
    const sink = {
      images: () => {},
      staleExtension: () => {},
      diag: () => {},
      terminal: {
        begin: (job) => calls.push(["begin", job]),
        finish: (key, status) => calls.push(["finish", { key, status }]),
      },
    };
    const runner = new ToolRunner({ bridge, catalogue, session: sess, visibility: fakeVisibility(), sink, timers, templates });
    return { runner, calls };
  }

  test("a call with a job key opens a tab named after the command, and settles it with the answer", async () => {
    const { runner, calls } = setupTerminal({ results: { run_command: { ok: true, text: "done" } } });
    await runner.run({ tool: "run_command", arguments: { command: "npm", args: ["test"] } }, { jobKey: "k1" });
    assert.deepEqual(calls[0], ["begin", { key: "k1", name: "run_command", label: "npm test" }]);
    assert.deepEqual(calls[1], ["finish", { key: "k1", status: "success" }]);
  });

  test("a call without a job key opens no tab", async () => {
    const { runner, calls } = setupTerminal();
    await runner.run({ tool: "run_command", arguments: { command: "ls" } });
    assert.deepEqual(calls, []);
  });

  test("a cancelled call settles the tab as stopped and reads as one", async () => {
    const { runner, calls } = setupTerminal({ results: { run_command: { ok: false, kind: "cancelled", error: "stopped by user" } } });
    const answer = await runner.run({ tool: "run_command", arguments: { command: "sleep", args: ["99"] } }, { jobKey: "k1" });
    assert.match(answer.text, /stopped before it finished/);
    assert.match(answer.text, /stopped by user/);
    assert.deepEqual(calls[1], ["finish", { key: "k1", status: "stopped" }]);
  });
});

describe("ToolRunner — commands switched off for the AI", () => {
  function setupDisabled(disabled) {
    const timers = fakeTimers();
    const bridge = fakeBridge({ tools: [tool("tree"), tool("find_files"), tool("run_command")] });
    const sess = fakeSession();
    const catalogue = new ToolCatalogue({ bridge, session: sess, now: timers.now, disabled: () => disabled });
    const runner = new ToolRunner({ bridge, catalogue, session: sess, visibility: fakeVisibility(), sink: fakeSink(), timers, templates });
    return { runner, bridge };
  }

  test("the model is told the command is switched off, and the bridge is not reached", async () => {
    const { runner, bridge } = setupDisabled(["find_files"]);
    const answer = await runner.run({ tool: "find_files", arguments: { path: "." } });
    assert.equal(answer.isError, true);
    assert.match(answer.text, /switched off by the user/);
    assert.equal(bridge.calls.length, 0);
  });

  test("the extension's own call (allowDisabled) still runs it", async () => {
    const { runner, bridge } = setupDisabled(["find_files"]);
    const answer = await runner.run({ tool: "find_files", arguments: { path: "." } }, { allowDisabled: true });
    assert.equal(answer.isError, false);
    assert.equal(bridge.calls.length, 1);
  });

  test("other commands are not affected", async () => {
    const { runner, bridge } = setupDisabled(["find_files"]);
    await runner.run({ tool: "tree", arguments: {} });
    assert.equal(bridge.calls.length, 1);
  });

  test("list_commands does not show a switched-off command", async () => {
    const { runner } = setupDisabled(["find_files"]);
    const answer = await runner.run({ tool: "list_commands" });
    assert.match(answer.body, /^snapgent commands \(2\):/);
    assert.doesNotMatch(answer.body, /find_files/);
  });
});
