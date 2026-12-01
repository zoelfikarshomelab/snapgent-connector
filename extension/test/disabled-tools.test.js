import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { isDisabled, withoutDisabled } from "../src/domain/tools/disabled.js";

describe("commands switched off for the AI", () => {
  test("a name is matched with or without a server prefix, on either side", () => {
    assert.equal(isDisabled("find_files", ["find_files"]), true);
    assert.equal(isDisabled("snapgent/find_files", ["find_files"]), true);
    assert.equal(isDisabled("find_files", ["snapgent/find_files"]), true);
    assert.equal(isDisabled("tree", ["find_files"]), false);
  });

  test("no list, or an empty one, switches nothing off", () => {
    assert.equal(isDisabled("tree", undefined), false);
    assert.equal(isDisabled("tree", []), false);
  });

  test("withoutDisabled drops only the switched-off tools and keeps the order", () => {
    const tools = [{ name: "tree" }, { name: "find_files" }, { name: "search_files" }];
    assert.deepEqual(withoutDisabled(tools, ["find_files", "search_files"]).map((t) => t.name), ["tree"]);
    assert.equal(withoutDisabled(tools, []).length, 3);
  });
});
