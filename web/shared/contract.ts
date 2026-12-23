// 第二阶段 v1。仅供 import type，独立开发期冻结。
import type { Conflict, Diagnostic, Pos, Program, Token } from "../../src/shared/types.js";
export type {
  Conflict,
  Diagnostic,
  Pos,
  Program,
  Token,
} from "../../src/shared/types.js";

export type FileKey = "source" | "lexer.json" | "grammar.json";
export type Files = Record<FileKey, string>;
export type Issue = Diagnostic & { productionId?: number };
export type Generate = { lexer: string; grammar: string };
export type Run = { generationId: string; source: string };
export type Failure = { ok: false; diagnostics: Issue[]; tokens?: Token[]; conflicts?: Conflict[] };
export type Generated = { ok: true; generationId: string; conflicts: Conflict[] };
export type Scanned = { ok: true; tokens: Token[] };
export type Compiled = Scanned & {
  ast: Program; tac: string; astSvg: string | null; cfgSvg: string | null;
  warnings: Issue[];
};
export interface Service {
  generate(input: Generate): Promise<Generated | Failure>;
  scan(input: Run): Promise<Scanned | Failure>;
  compile(input: Run): Promise<Compiled | Failure>;
}
export type State = {
  files: Readonly<Files>;
  generation: Generated | null;
  result: Scanned | Compiled | null;
  failure: Failure | null;
  busy: boolean;
  stale: boolean;
};
export interface Host {
  get(): Readonly<State>;
  subscribe(render: (state: Readonly<State>) => void): () => void;
  edit(file: FileKey, text: string): void;
  focus(file: FileKey, start: Pos | null): void;
  run(op: keyof Service): Promise<void>;
}
export type Mount = (root: HTMLElement, host: Host) => () => void;
export type Slots = Record<"files" | "lexer" | "grammar" | "diagnostics" | "ir", Mount>;
export type Start = (root: HTMLElement, service: Service, slots: Slots) => () => void;
