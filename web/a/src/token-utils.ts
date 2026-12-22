import type { State } from "../../../docs/projects/contract.ts";
import type { Token } from "../../../src/shared/types.ts";

/** 扫描成功时取 result.tokens，语法失败时取 failure.tokens。 */
export function tokensFromState(state: Readonly<State>): readonly Token[] {
  if (state.result) return state.result.tokens;
  if (state.failure?.tokens) return state.failure.tokens;
  return [];
}

export function formatPos(pos: readonly [number, number]): string {
  return `${pos[0]}:${pos[1]}`;
}

export function tokenLexeme(token: Token): string {
  return token.lexeme === "" ? "∅" : token.lexeme;
}
