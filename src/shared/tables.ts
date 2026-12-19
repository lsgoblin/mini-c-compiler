import { createHash } from "node:crypto";
import { validateGrammar } from "../ast/actions.js";
import { check, type Scanner, type Parser } from "./types.js";
// Bind the generated entry to both tables, including entries that might
// disappear or be redirected to a different, otherwise valid state.
export function fingerprint(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
export type Manifest = {
  generationId: string;
  scanner: string;
  parser: string;
};
export function checkTable(
  value: unknown,
  manifest: Manifest,
  name: "scanner" | "parser",
) {
  const header = value as Partial<Scanner> | null;
  check(header?.schemaVersion === 1, "invalid schemaVersion");
  check(header.generationId === manifest.generationId, "invalid generationId");
  check(fingerprint(value) === manifest[name], "damaged " + name + " table");
}

const index = (n: number, size: number) =>
  Number.isInteger(n) && n >= 0 && n < size;
const record = (o: unknown) => o && typeof o === "object" && !Array.isArray(o);
export function validateTables(a: unknown, b: unknown) {
  const s = a as Scanner,
    p = b as Parser;
  check(
    s?.schemaVersion === 1 && p?.schemaVersion === 1,
    "invalid schemaVersion",
  );
  check(
    typeof s.generationId === "string" &&
      s.generationId &&
      s.generationId === p.generationId,
    "invalid generationId",
  );
  check(
    Array.isArray(s.states) &&
      index(s.initial, s.states.length) &&
      s.states[s.initial]?.accept === null,
    "invalid initial",
  );
  const kinds = new Set<string>();
  for (const { edges, accept: r } of s.states) {
    check(Array.isArray(edges), "invalid edges");
    let prev = -1;
    for (const edge of edges) {
      check(Array.isArray(edge) && edge.length === 3, "invalid edge");
      const [l, h, t] = edge;
      check(
        Number.isInteger(l) &&
          l > prev &&
          l <= h &&
          index(h, 0x110000) &&
          index(t, s.states.length),
        "invalid transition",
      );
      prev = h;
    }
    if (r !== null) {
      check(
        index(r.rule, Number.MAX_SAFE_INTEGER) &&
          typeof r.kind === "string" &&
          r.kind &&
          r.kind !== "EOF" &&
          typeof r.skip === "boolean",
        "invalid accept",
      );
      if (!r.skip) kinds.add(r.kind);
    }
  }
  validateGrammar(p, [...kinds]);
  const ids = new Set(p.productions.map((r) => r.id)),
    names = new Set(p.productions.map((r) => r.lhs));
  check(Array.isArray(p.rows) && p.rows.length, "invalid rows");
  let accepts = 0;
  for (const row of p.rows) {
    check(record(row.action) && record(row.goto), "invalid row");
    for (const [x, t] of Object.entries(row.goto))
      check(names.has(x) && index(t, p.rows.length), "invalid goto " + x);
    for (const [x, act] of Object.entries(row.action)) {
      check(kinds.has(x) || x === "EOF", "unknown terminal " + x);
      if (act.kind === "accept") {
        check(x === "EOF", "invalid accept");
        accepts++;
      } else if (act.kind === "shift")
        check(x !== "EOF" && index(act.to, p.rows.length), "invalid shift");
      else check(act.kind === "reduce" && ids.has(act.id), "invalid reduction");
    }
  }
  check(accepts === 1, "expected one accept");
  return { scanner: s, parser: p };
}
