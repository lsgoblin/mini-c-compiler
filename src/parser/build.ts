import { validateGrammar } from "../ast/actions.js";
import type {
  Grammar,
  Production,
  Header,
  Parser,
  Row,
  Conflict,
  Action,
} from "../shared/types.js";

export function sets(g: Grammar) {
  const names = new Set(g.productions.map((p) => p.lhs));
  const init = () => new Map([...names].map((x) => [x, new Set<string>()]));
  const nullable = new Set<string>(),
    first = init(),
    follow = init();
  follow.get(g.start)!.add("EOF");
  let changed = true;
  function add(dest: Set<string>, items: Iterable<string>) {
    for (const x of items)
      if (!dest.has(x)) {
        dest.add(x);
        changed = true;
      }
  }
  while (changed) {
    changed = false;
    for (const { lhs, rhs } of g.productions) {
      if (rhs.every((x) => nullable.has(x))) add(nullable, [lhs]);
      for (const x of rhs) {
        add(first.get(lhs)!, first.get(x) ?? [x]);
        if (!nullable.has(x)) break;
      }
      let suffix = new Set(follow.get(lhs));
      for (const x of rhs.slice().reverse()) {
        if (names.has(x)) add(follow.get(x)!, suffix);
        if (!nullable.has(x)) suffix.clear();
        addLocal(suffix, first.get(x) ?? [x]);
      }
    }
  }
  return { nullable, first, follow };
}
function addLocal(dest: Set<string>, items: Iterable<string>) {
  for (const x of items) dest.add(x);
}

type Item = { p: Production; d: number };
export function buildParser(
  input: unknown,
  terminals: string[],
  header: Header,
) {
  validateGrammar(input, terminals);
  const { start, productions } = input,
    { follow } = sets(input);
  const states: Item[][] = [],
    ids = new Map<string, number>(),
    rows: Row[] = [],
    conflicts: Conflict[] = [];
  function intern(items: Item[]) {
    const visited = new Set<string>();
    for (const { p, d } of items) {
      const x = p.rhs[d];
      if (!x || visited.has(x)) continue;
      visited.add(x);
      for (const rule of productions)
        if (rule.lhs === x) items.push({ p: rule, d: 0 });
    }
    items.sort((a, b) => a.p.id - b.p.id || a.d - b.d);
    const key = items.map(({ p, d }) => p.id + "." + d).join();
    if (!ids.has(key)) ids.set(key, states.push(items) - 1);
    return ids.get(key)!;
  }
  intern([{ p: { lhs: "S'", id: 0, rhs: [start], action: "pass" }, d: 0 }]);
  for (const items of states) {
    const row: Row = { action: Object.create(null), goto: Object.create(null) };
    const moves = new Map<string, Item[]>(),
      choices = new Map<string, Action[]>();
    function offer(x: string, a: Action) {
      if (!choices.has(x)) choices.set(x, []);
      choices.get(x)!.push(a);
    }
    for (const { p, d } of items) {
      const x = p.rhs[d];
      if (x) {
        if (!moves.has(x)) moves.set(x, []);
        moves.get(x)!.push({ p, d: d + 1 });
      } else if (!p.id) offer("EOF", { kind: "accept" });
      else
        for (const t of follow.get(p.lhs)!)
          offer(t, { kind: "reduce", id: p.id });
    }
    for (const x of [...moves.keys()].sort()) {
      const to = intern(moves.get(x)!);
      if (follow.has(x)) row.goto[x] = to;
      else offer(x, { kind: "shift", to });
    }
    for (const [x, candidates] of choices) {
      if (candidates.length === 1) {
        row.action[x] = candidates[0]!;
        continue;
      }
      const shift = candidates.find((a) => a.kind === "shift"),
        r = candidates.find((a) => a.kind === "reduce");
      const short = productions.find((p) => p.id === r?.id);
      const dangling =
        candidates.length === 2 &&
        shift &&
        x === "else" &&
        short?.action === "if" &&
        items.some(
          ({ p, d }) =>
            p.action === "ifElse" &&
            p.lhs === short.lhs &&
            d === short.rhs.length &&
            p.rhs[d] === x &&
            short.rhs.every((s, i) => s === p.rhs[i]),
        );
      const conflict = {
        state: rows.length,
        lookahead: x,
        candidates,
        chosen: dangling ? shift : null,
        reason: dangling ? "nearest if" : "unresolved",
      };
      if (!conflict.chosen)
        throw Error("SLR conflict " + JSON.stringify(conflict));
      conflicts.push(conflict);
      row.action[x] = conflict.chosen;
    }
    rows.push(row);
  }
  const table: Parser = { ...header, start, productions, rows };
  return { table, conflicts };
}
