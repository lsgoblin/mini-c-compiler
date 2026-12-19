import assert from "node:assert/strict";
import { test } from "node:test";
import { instance } from "@viz-js/viz";

// Synthetic DOT fixtures only. These tests do not run the compiler.
const viz = await instance();
test("AST fixture preserves operators and distinct children", () => {
  const svg = viz.renderString('digraph { op [label="<="]; op -> x; op -> y; }', { format: "svg" });
  assert.match(svg, /<svg\b/);
  assert.match(svg, /&lt;=/);
  assert.equal(svg.match(/class="edge"/g)?.length, 2);
});

test("CFG fixture preserves both branches and the loop back edge", () => {
  const svg = viz.renderString('digraph { cond -> body [label="true"]; cond -> exit [label="false"]; body -> cond; }', { format: "svg" });
  assert.match(svg, />true</);
  assert.match(svg, />false</);
  assert.match(svg, /body(?:-|&#45;)&gt;cond/);
});
