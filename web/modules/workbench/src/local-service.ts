import { buildScanner } from "../../../../src/lexer/build.js";
import { scan as runScanner } from "../../../../src/lexer/scan.js";
import { buildParser } from "../../../../src/parser/build.js";
import { parse } from "../../../../src/parser/parse.js";
import { reduce } from "../../../../src/ast/actions.js";
import { astDot, cfgDot, renderSvg } from "../../../../src/ast/dot.js";
import {
  buildCFG,
  formatTac,
  lower,
} from "../../../../src/ir/code.js";
import type {
  Conflict,
  Grammar,
  Parser,
  Rule,
  Scanner,
  Token,
} from "../../../../src/shared/types.js";
import type {
  Compiled,
  Failure,
  Generate,
  Generated,
  Issue,
  Run,
  Scanned,
  Service,
} from "../../../shared/contract.ts";

export type LocalServiceOptions = {
  render?: (dot: string) => Promise<string>;
  newId?: () => string;
};

type Entry = {
  scanner: Scanner;
  parser: Parser;
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function sourcePosition(error: unknown): [number, number] | null {
  if (!error || typeof error !== "object" || !("start" in error)) return null;
  const start = (error as { start?: unknown }).start;
  if (
    Array.isArray(start) &&
    start.length === 2 &&
    typeof start[0] === "number" &&
    typeof start[1] === "number"
  ) {
    return [start[0], start[1]];
  }
  return null;
}

function productionId(message: string) {
  const match = /^production (\d+)\b/.exec(message);
  return match ? Number(match[1]) : undefined;
}

function failure(
  file: string,
  stage: string,
  message: string,
  extra: Partial<Failure> = {},
): Failure {
  const diagnostic: Issue = {
    stage,
    file,
    start: null,
    message,
  };
  return {
    ok: false,
    diagnostics: [diagnostic],
    ...extra,
  };
}

function sourceFailure(
  stage: string,
  error: unknown,
  tokens?: Token[],
): Failure {
  const diagnostic: Issue = {
    stage,
    file: "source",
    start: sourcePosition(error),
    message: errorMessage(error),
  };
  return {
    ok: false,
    diagnostics: [diagnostic],
    ...(tokens ? { tokens } : {}),
  };
}

function conflictFrom(error: unknown): Conflict | null {
  const message = errorMessage(error);
  const prefix = "SLR conflict ";
  if (!message.startsWith(prefix)) return null;
  try {
    return JSON.parse(message.slice(prefix.length)) as Conflict;
  } catch {
    return null;
  }
}

export class LocalService implements Service {
  private readonly generations = new Map<string, Entry>();
  private readonly renderer: (dot: string) => Promise<string>;
  private readonly newId: () => string;
  private sequence = 0;

  constructor(options: LocalServiceOptions = {}) {
    this.renderer = options.render ?? renderSvg;
    this.newId =
      options.newId ??
      (() => {
        if (
          typeof globalThis.crypto?.randomUUID === "function"
        ) {
          return globalThis.crypto.randomUUID();
        }
        return `local-${Date.now()}-${++this.sequence}`;
      });
  }

  async generate(input: Generate): Promise<Generated | Failure> {
    let lexer: Rule[];
    try {
      lexer = JSON.parse(input.lexer) as Rule[];
    } catch (error) {
      return failure(
        "lexer.json",
        "lexer",
        "词法规则 JSON 无法解析：" + errorMessage(error),
      );
    }

    let grammar: Grammar;
    try {
      grammar = JSON.parse(input.grammar) as Grammar;
    } catch (error) {
      return failure(
        "grammar.json",
        "grammar",
        "文法 JSON 无法解析：" + errorMessage(error),
      );
    }

    let scanner: Scanner;
    try {
      // Local generation uses the same opaque header as both first-stage
      // tables, then binds the pair to the returned generation id.
      const draftId = this.newId();
      scanner = buildScanner(lexer, {
        schemaVersion: 1,
        generationId: draftId,
      });
      const terminals = scanner.states.flatMap((state) =>
        state.accept && !state.accept.skip ? [state.accept.kind] : [],
      );
      try {
        const { table, conflicts } = buildParser(
          grammar,
          terminals,
          {
            schemaVersion: 1,
            generationId: draftId,
          },
        );
        this.generations.set(draftId, { scanner, parser: table });
        return {
          ok: true,
          generationId: draftId,
          conflicts,
        };
      } catch (error) {
        const conflict = conflictFrom(error);
        if (conflict) {
          return failure(
            "grammar.json",
            "grammar",
            `SLR 冲突：状态 ${conflict.state}，向前看符号 ${conflict.lookahead}`,
            { conflicts: [conflict] },
          );
        }
        const message = errorMessage(error);
        const id = productionId(message);
        return {
          ok: false,
          diagnostics: [
            {
              stage: "grammar",
              file: "grammar.json",
              start: null,
              message,
              ...(id === undefined ? {} : { productionId: id }),
            },
          ],
        };
      }
    } catch (error) {
      return failure("lexer.json", "lexer", errorMessage(error));
    }
  }

  async scan(input: Run): Promise<Scanned | Failure> {
    const entry = this.generations.get(input.generationId);
    if (!entry) {
      return failure(
        "grammar.json",
        "generation",
        "生成批次不存在或已失效，请重新生成规则",
      );
    }
    try {
      return {
        ok: true,
        tokens: runScanner(entry.scanner, input.source),
      };
    } catch (error) {
      return sourceFailure("scan", error);
    }
  }

  async compile(input: Run): Promise<Compiled | Failure> {
    const entry = this.generations.get(input.generationId);
    if (!entry) {
      return failure(
        "grammar.json",
        "generation",
        "生成批次不存在或已失效，请重新生成规则",
      );
    }

    let tokens: Token[];
    try {
      tokens = runScanner(entry.scanner, input.source);
    } catch (error) {
      return sourceFailure("scan", error);
    }

    let root;
    try {
      root = parse(entry.parser, tokens, reduce);
    } catch (error) {
      // A completed token stream is part of the failure response, allowing the
      // workbench to keep showing EOF and every valid token.
      return sourceFailure("parse", error, tokens);
    }

    let code;
    let graph;
    try {
      code = lower(root);
      graph = buildCFG(code);
    } catch (error) {
      return sourceFailure("compile", error, tokens);
    }

    const warnings: Issue[] = [];
    let astSvg: string | null = null;
    let cfgSvg: string | null = null;

    try {
      astSvg = await this.renderer(astDot(root));
    } catch (error) {
      warnings.push({
        stage: "render",
        file: "ast.svg",
        start: null,
        message: "AST SVG 渲染失败：" + errorMessage(error),
      });
    }

    try {
      cfgSvg = await this.renderer(cfgDot(graph));
    } catch (error) {
      warnings.push({
        stage: "render",
        file: "cfg.svg",
        start: null,
        message: "CFG SVG 渲染失败：" + errorMessage(error),
      });
    }

    return {
      ok: true,
      tokens,
      ast: root,
      tac: formatTac(code),
      astSvg,
      cfgSvg,
      warnings,
    };
  }
}

export function createLocalService(options: LocalServiceOptions = {}) {
  return new LocalService(options);
}
