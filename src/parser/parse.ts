import {
  SourceError,
  check,
  type Token,
  type Parser,
  type Reduce,
  type Span,
  type Value,
} from "../shared/types.js";
export function parse(table: Parser, tokens: Token[], reduce: Reduce) {
  const states = [0],
    stack: { span: Span; value: Value }[] = [],
    rules = new Map(table.productions.map((p) => [p.id, p]));
  let i = 0,
    steps = 0;
  while (true) {
    const t = tokens[i]!,
      row = table.rows[states.at(-1)!]!;
    const a = Object.hasOwn(row.action, t.kind)
      ? row.action[t.kind]
      : undefined;
    if (!a)
      throw new SourceError(
        t.start,
        "unexpected " +
          t.kind +
          ", expected " +
          Object.keys(row.action).sort().join(", "),
      );
    if (a.kind === "accept") {
      const root = stack[0]?.value;
      check(
        stack.length === 1 &&
          root &&
          !Array.isArray(root) &&
          "statements" in root &&
          root.kind === "Program" &&
          i === tokens.length - 1,
        "invalid accept",
      );
      return root;
    }
    if (a.kind === "shift") {
      states.push(a.to);
      stack.push({ span: t, value: t });
      i++;
      steps = 0;
      continue;
    }
    check(
      ++steps <= table.rows.length * (tokens.length + 1),
      "cyclic reduction",
    );
    const p = rules.get(a.id)!,
      n = p.rhs.length;
    check(n <= stack.length, "stack underflow");
    const parts = stack.splice(stack.length - n, n);
    states.length -= n;
    const dest = table.rows[states.at(-1)!]!.goto[p.lhs];
    check(Number.isInteger(dest), "missing goto " + p.lhs);
    const span = {
      start: parts[0]?.span.start ?? t.start,
      end: parts.at(-1)?.span.end ?? t.start,
    };
    stack.push({
      span,
      value: reduce(
        p,
        parts.map((x) => x.value),
        span,
      ),
    });
    states.push(dest!);
  }
}
