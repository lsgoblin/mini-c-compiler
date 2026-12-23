import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildScanner } from "../../../../src/lexer/build.js";
import { scan as runScanner } from "../../../../src/lexer/scan.js";
import { buildParser } from "../../../../src/parser/build.js";
import { parse } from "../../../../src/parser/parse.js";
import { reduce } from "../../../../src/ast/actions.js";
import { astDot, cfgDot, renderSvg } from "../../../../src/ast/dot.js";
import { buildCFG, formatTac, lower } from "../../../../src/ir/code.js";
import { validateTables } from "../../../../src/shared/tables.js";
import type {
  CFG,
  Conflict,
  Instr,
  Parser,
  Pos,
  Program,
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
} from "../../../shared/contract.ts";

export type CompilerOptions = {
  render?: (dot: string) => Promise<string>;
  tempRoot?: string;
  newId?: () => string;
};

type Entry = {
  scanner: Scanner;
  parser: Parser;
};

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function positionOf(error: unknown): Pos | null {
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

function productionIdOf(message: string) {
  const match = /^production (\d+)\b/.exec(message);
  return match ? Number(match[1]) : undefined;
}

function conflictOf(error: unknown): Conflict | null {
  const message = messageOf(error);
  const prefix = "SLR conflict ";
  if (!message.startsWith(prefix)) return null;
  try {
    return JSON.parse(message.slice(prefix.length)) as Conflict;
  } catch {
    return null;
  }
}

function failure(
  file: string,
  stage: string,
  message: string,
  extra: Partial<Failure> = {},
): Failure {
  return {
    ok: false,
    diagnostics: [{ stage, file, start: null, message }],
    ...extra,
  };
}

function sourceFailure(
  stage: string,
  error: unknown,
  tokens?: Token[],
): Failure {
  return {
    ok: false,
    diagnostics: [
      {
        stage,
        file: "source",
        start: positionOf(error),
        message: messageOf(error),
      },
    ],
    ...(tokens ? { tokens } : {}),
  };
}

function jsonText(value: unknown) {
  return JSON.stringify(value, null, 2) + "\n";
}

export class Compiler {
  private readonly generations = new Map<string, Entry>();
  private readonly renderer: (dot: string) => Promise<string>;
  private readonly tempRoot: string;
  private readonly newId: () => string;

  constructor(options: CompilerOptions = {}) {
    this.renderer = options.render ?? renderSvg;
    this.tempRoot = options.tempRoot ?? tmpdir();
    this.newId = options.newId ?? randomUUID;
  }

  async generate(input: Generate): Promise<Generated | Failure> {
    let lexer: unknown;
    try {
      lexer = JSON.parse(input.lexer);
    } catch (error) {
      return failure(
        "lexer.json",
        "lexer",
        "词法规则 JSON 无法解析：" + messageOf(error),
      );
    }

    let grammar: unknown;
    try {
      grammar = JSON.parse(input.grammar);
    } catch (error) {
      return failure(
        "grammar.json",
        "grammar",
        "文法 JSON 无法解析：" + messageOf(error),
      );
    }

    const generationId = this.newId();
    const header = { schemaVersion: 1 as const, generationId };
    let scanner: Scanner;
    try {
      scanner = buildScanner(lexer as Rule[], header);
    } catch (error) {
      return failure("lexer.json", "lexer", messageOf(error));
    }

    const terminals = scanner.states.flatMap((state) =>
      state.accept && !state.accept.skip ? [state.accept.kind] : [],
    );

    try {
      const { table, conflicts } = buildParser(grammar, terminals, header);
      validateTables(scanner, table);
      this.generations.set(generationId, {
        scanner,
        parser: table,
      });
      return { ok: true, generationId, conflicts };
    } catch (error) {
      const conflict = conflictOf(error);
      if (conflict) {
        return {
          ok: false,
          diagnostics: [
            {
              stage: "grammar",
              file: "grammar.json",
              start: null,
              message: `SLR 冲突：状态 ${conflict.state}，向前看符号 ${conflict.lookahead}`,
            },
          ],
          conflicts: [conflict],
        };
      }
      const message = messageOf(error);
      const productionId = productionIdOf(message);
      return {
        ok: false,
        diagnostics: [
          {
            stage: "grammar",
            file: "grammar.json",
            start: null,
            message,
            ...(productionId === undefined ? {} : { productionId }),
          },
        ],
      };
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
      return { ok: true, tokens: runScanner(entry.scanner, input.source) };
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

    const dir = await mkdtemp(join(this.tempRoot, "mini-c-d-"));
    try {
      await writeFile(join(dir, "tokens.json"), jsonText(tokens));

      let root: Program;
      try {
        root = parse(entry.parser, tokens, reduce);
      } catch (error) {
        return sourceFailure("parse", error, tokens);
      }

      let code: Instr[];
      let graph: CFG;
      try {
        code = lower(root);
        graph = buildCFG(code);
      } catch (error) {
        return sourceFailure("compile", error, tokens);
      }

      const tac = formatTac(code);
      await writeFile(join(dir, "ast.json"), jsonText(root));
      await writeFile(join(dir, "tac.txt"), tac);

      const warnings: Issue[] = [];
      let astSvg: string | null = null;
      let cfgSvg: string | null = null;

      try {
        astSvg = await this.renderer(astDot(root));
        await writeFile(join(dir, "ast.svg"), astSvg);
      } catch (error) {
        warnings.push({
          stage: "render",
          file: "ast.svg",
          start: null,
          message: "AST SVG 渲染失败：" + messageOf(error),
        });
      }

      try {
        cfgSvg = await this.renderer(cfgDot(graph));
        await writeFile(join(dir, "cfg.svg"), cfgSvg);
      } catch (error) {
        warnings.push({
          stage: "render",
          file: "cfg.svg",
          start: null,
          message: "CFG SVG 渲染失败：" + messageOf(error),
        });
      }

      return {
        ok: true,
        tokens,
        ast: root,
        tac,
        astSvg,
        cfgSvg,
        warnings,
      };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}
