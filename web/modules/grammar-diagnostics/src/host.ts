import { buildScanner } from "../../../../src/lexer/build";
import { buildParser } from "../../../../src/parser/build";
import { scan } from "../../../../src/lexer/scan";
import { parse } from "../../../../src/parser/parse";
import { reduce } from "../../../../src/ast/actions";
import { lower, formatTac } from "../../../../src/ir/code";
import {
  SourceError,
  type Token,
  type Parser,
  type Scanner,
} from "../../../../src/shared/types";
import lexer from "../../../../rules/lexer.json?raw";
import hello from "../../../shared/samples/hello.mc?raw";
import { standard, locate, type Host, type State, type FileKey } from "./model";

export const examples: Record<string, string> = {
  标准程序: hello,
  缺少分号: "int x = 1",
  缺少右花括号: "{\n  int x;",
  非法字符: "int x;\n@",
};
export function createHost(focus: Host["focus"]): Host {
  let state: State = {
    files: { source: hello, "lexer.json": lexer, "grammar.json": standard },
    busy: false,
    stale: false,
    result: null,
    generation: null,
    failure: null,
  };
  let active: { scanner: Scanner; table: Parser } | undefined;
  const listeners = new Set<(s: State) => void>();
  function update(patch: Partial<State>) {
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn(state));
  }
  return {
    get: () => state,
    focus,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    edit(key, value) {
      if (state.files[key] === value) return;
      update({
        files: { ...state.files, [key]: value },
        generation: key === "source" ? state.generation : null,
        stale: true,
        failure: null,
        result: null,
      });
    },
    async run(op) {
      const { files, generation } = state;
      if (state.busy) return;
      let file: FileKey = "lexer.json",
        stage = "lexer",
        tokens: Token[] | undefined;
      update({ busy: true, stale: false, result: null, failure: null });
      try {
        if (op === "generate") {
          const header = {
            schemaVersion: 1,
            generationId: crypto.randomUUID(),
          } as const;
          const scanner = buildScanner(JSON.parse(files[file]), header);
          file = "grammar.json";
          stage = "grammar";
          const terminals = scanner.states.flatMap((s) =>
            s.accept && !s.accept.skip ? [s.accept.kind] : [],
          );
          const { table, conflicts } = buildParser(
            JSON.parse(files[file]),
            terminals,
            header,
          );
          active = { scanner, table };
          update({
            generation: {
              ok: true,
              generationId: header.generationId,
              conflicts,
            },
          });
        } else {
          file = "source";
          stage = "scan";
          if (!active || generation?.generationId !== active.table.generationId)
            throw Error("请先生成分析器");
          tokens = scan(active.scanner, files.source);
          if (op === "scan") {
            update({ result: { ok: true, tokens } });
            return;
          }
          stage = "parse";
          const ast = parse(active.table, tokens, reduce);
          update({
            result: {
              ok: true,
              tokens,
              ast,
              tac: formatTac(lower(ast)),
              warnings: [],
              astSvg: null,
              cfgSvg: null,
            },
          });
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        const productionId =
          Number(/^production (\d+) /.exec(message)?.[1]) || undefined;
        const start =
          e instanceof SourceError
            ? e.start
            : productionId
              ? locate(files[file], productionId)
              : null;
        const conflicts = message.startsWith("SLR conflict ")
          ? [JSON.parse(message.slice(13))]
          : undefined;
        update({
          generation: op === "generate" ? null : generation,
          failure: {
            ok: false,
            diagnostics: [{ stage, file, start, message, productionId }],
            tokens,
            conflicts,
          },
        });
      } finally {
        update({ busy: false });
      }
    },
  };
}
