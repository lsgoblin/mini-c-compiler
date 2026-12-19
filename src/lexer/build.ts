import {
  check,
  type Rule,
  type State,
  type Header,
  type Scanner,
} from "../shared/types.js";
type N = { eps: number[]; edges: State["edges"]; rule?: number };
type Fragment = [number, number];

function thompson(pattern: string, nfa: N[], cuts: Set<number>): Fragment {
  const chars = Array.from(pattern);
  let i = 0;
  function node() {
    return nfa.push({ eps: [], edges: [] }) - 1;
  }
  function pair(): Fragment {
    return [node(), node()];
  }
  function link(a: number, b: number) {
    nfa[a]!.eps.push(b);
  }
  function literal() {
    let c = chars[i++];
    if (c === "\\") {
      c = chars[i++];
      if (c === "n") return 10;
      if (c === "r") return 13;
      if (c === "t") return 9;
      check(c && !/[a-z0-9]/i.test(c), "invalid escape");
    }
    check(c, "missing character");
    return c.codePointAt(0)!;
  }
  function atom(): Fragment {
    if (chars[i] === "(") {
      i++;
      const f = choice();
      check(chars[i++] === ")", "missing )");
      return f;
    }
    const [a, b] = pair();
    function edge(lo: number, hi = lo) {
      check(lo <= hi, "invalid range");
      cuts.add(lo);
      cuts.add(hi + 1);
      nfa[a]!.edges.push([lo, hi, b]);
    }
    if (chars[i] === "[") {
      i++;
      while (chars[i] && chars[i] !== "]") {
        const lo = literal();
        if (chars[i] === "-" && chars[i + 1] !== "]") {
          i++;
          edge(lo, literal());
        } else edge(lo);
      }
      check(chars[i++] === "]" && nfa[a]!.edges.length, "invalid class");
    } else {
      check(!["*", "+", "]"].includes(chars[i]!), "invalid atom");
      edge(literal());
    }
    return [a, b];
  }
  function sequence(): Fragment {
    const start = node();
    let last = start;
    while (i < chars.length && chars[i] !== ")" && chars[i] !== "|") {
      let [a, b] = atom();
      if (chars[i] === "*" || chars[i] === "+") {
        const [s, t] = pair();
        link(s, a);
        link(b, a);
        link(b, t);
        if (chars[i++] === "*") link(s, t);
        a = s;
        b = t;
      }
      link(last, a);
      last = b;
    }
    check(last !== start, "empty sequence");
    return [start, last];
  }
  function choice(): Fragment {
    const [s, t] = pair();
    do {
      const [a, b] = sequence();
      link(s, a);
      link(b, t);
      if (chars[i] !== "|") break;
      i++;
    } while (true);
    return [s, t];
  }
  const f = choice();
  check(i === chars.length, "unexpected )");
  return f;
}

export function buildScanner(
  input: unknown,
  header: Header,
  minimize = true,
): Scanner {
  check(Array.isArray(input) && input.length, "expected lexer array");
  const rules: Rule[] = input;
  const nfa: N[] = [{ eps: [], edges: [] }],
    cuts = new Set<number>();
  function close(seed: number[]) {
    const set = new Set(seed);
    for (const s of set) for (const t of nfa[s]!.eps) set.add(t);
    return [...set].sort((a, b) => a - b);
  }
  rules.forEach((r, j) => {
    try {
      check(
        r &&
          typeof r.kind === "string" &&
          r.kind &&
          r.kind !== "EOF" &&
          typeof r.pattern === "string" &&
          (r.skip === undefined || typeof r.skip === "boolean"),
        "invalid rule",
      );
      const [a, b] = thompson(r.pattern, nfa, cuts);
      check(!close([a]).includes(b), "matches empty string");
      nfa[0]!.eps.push(a);
      nfa[b]!.rule = j;
    } catch (e) {
      throw Error("lexer[" + j + "] " + e);
    }
  });
  const alphabet = [...cuts].sort((a, b) => a - b).slice(0, -1);
  const sets: number[][] = [],
    ids = new Map<string, number>(),
    accepts: number[] = [],
    matrix: number[][] = [];
  function intern(seed: number[]) {
    if (!seed.length) return -1;
    const set = close(seed),
      key = set.join();
    if (!ids.has(key)) ids.set(key, sets.push(set) - 1);
    return ids.get(key)!;
  }
  intern([0]);
  for (const set of sets) {
    let winner = Infinity;
    const edges = set.flatMap((s) => {
      const n = nfa[s]!;
      winner = Math.min(winner, n.rule ?? Infinity);
      return n.edges;
    });
    accepts.push(winner);
    matrix.push(
      alphabet.map((c) =>
        intern(edges.filter(([l, h]) => l <= c && c <= h).map((e) => e[2])),
      ),
    );
  }
  // Refine by winning rule and destination partition. -1 is the implicit sink.
  let groups = sets.map((_, i) => (minimize ? 0 : i));
  if (minimize)
    while (true) {
      const keys = new Map<string, number>();
      const next = matrix.map((row, i) => {
        const k = [accepts[i], ...row.map((t) => groups[t] ?? -1)].join();
        if (!keys.has(k)) keys.set(k, keys.size);
        return keys.get(k)!;
      });
      if (next.every((g, i) => g === groups[i])) break;
      groups = next;
    }
  const bounds = [...cuts].sort((a, b) => a - b);
  const states: State[] = [];
  groups.forEach((g, i) => {
    if (states[g]) return;
    const rule = accepts[i]!,
      r = rules[rule],
      edges: State["edges"] = [];
    matrix[i]!.forEach((t, j) => {
      if (t < 0) return;
      const target = groups[t]!,
        lo = bounds[j]!,
        hi = bounds[j + 1]! - 1,
        prev = edges.at(-1);
      if (prev && prev[2] === target && prev[1] + 1 === lo) prev[1] = hi;
      else edges.push([lo, hi, target]);
    });
    states[g] = {
      accept: r ? { rule, kind: r.kind, skip: r.skip ?? false } : null,
      edges,
    };
  });
  return { ...header, initial: 0, states };
}
