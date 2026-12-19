import {
  SourceError,
  type Pos,
  type Scanner,
  type Token,
} from "../shared/types.js";
export function scan(table: Scanner, source: string): Token[] {
  const chars = Array.from(source),
    tokens: Token[] = [];
  let line = 1,
    column = 1,
    i = 0;
  const pos = (): Pos => [line, column];
  while (i < chars.length) {
    let state = table.states[table.initial]!,
      stop = i,
      accept = state.accept;
    for (let j = i; j < chars.length; j++) {
      const c = chars[j]!.codePointAt(0)!;
      const edge = state.edges.find(([l, h]) => l <= c && c <= h);
      if (!edge) break;
      state = table.states[edge[2]]!;
      if (state.accept) {
        accept = state.accept;
        stop = j + 1;
      }
    }
    const start = pos();
    if (!accept || stop === i)
      throw new SourceError(
        start,
        "illegal character " + JSON.stringify(chars[i]),
      );
    const lexeme = chars.slice(i, stop).join("");
    for (; i < stop; i++) {
      if (chars[i] === "\r" || chars[i] === "\n") {
        if (chars[i] !== "\n" || chars[i - 1] !== "\r") line++;
        column = 1;
      } else column++;
    }
    if (!accept.skip)
      tokens.push({ kind: accept.kind, lexeme, start, end: pos() });
  }
  tokens.push({ kind: "EOF", lexeme: "", start: pos(), end: pos() });
  return tokens;
}
