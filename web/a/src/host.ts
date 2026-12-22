import type {
  Failure,
  FileKey,
  Files,
  Generated,
  Host,
  Issue,
  Scanned,
  State,
} from "../../../docs/projects/contract.ts";
import type { Pos } from "../../../src/shared/types.ts";
import { SourceError } from "../../../src/shared/types.js";
import { buildScanner } from "../../../src/lexer/build.js";
import { scan } from "../../../src/lexer/scan.js";
import { DEFAULT_LEXER_JSON, HELLO_SOURCE } from "./samples";

export type FocusHandler = (file: FileKey, start: Pos | null) => void;

/**
 * 独立演示用的本地 Host。
 *
 * 它复用第一阶段的 TypeScript 扫描器做真实扫描，不依赖 C 的编辑器或 D 的服务。
 * 生成/扫描的语义尽量贴近 v1 契约：规则修改后 generation 置空，源码修改后旧结果标 stale。
 */
export class LocalHost implements Host {
  private state: State;
  private readonly listeners = new Set<(state: Readonly<State>) => void>();
  private focusHandler: FocusHandler | null = null;
  private generationCounter = 1;

  constructor() {
    const files: Files = {
      source: HELLO_SOURCE,
      "lexer.json": DEFAULT_LEXER_JSON,
      "grammar.json": "",
    };
    let generation: Generated | null = null;
    let result: Scanned | null = null;
    let failure: Failure | null = null;
    try {
      const header = { schemaVersion: 1 as const, generationId: "demo-1" };
      const scanner = buildScanner(JSON.parse(DEFAULT_LEXER_JSON), header, true);
      generation = { ok: true, generationId: header.generationId, conflicts: [] };
      result = { ok: true, tokens: scan(scanner, HELLO_SOURCE) };
    } catch (error) {
      failure = {
        ok: false,
        diagnostics: [this.toIssue("generate", "lexer.json", error)],
      };
    }
    this.state = {
      files,
      generation,
      result,
      failure,
      busy: false,
      stale: false,
    };
  }

  get(): Readonly<State> {
    return this.state;
  }

  subscribe(render: (state: Readonly<State>) => void): () => void {
    this.listeners.add(render);
    return () => {
      this.listeners.delete(render);
    };
  }

  edit(file: FileKey, text: string): void {
    const files: Files = { ...this.state.files, [file]: text };
    const hasResult = this.state.result !== null || this.state.failure !== null;
    const patch: Partial<State> = {
      files,
      stale: hasResult,
    };
    if (file === "lexer.json") {
      patch.generation = null;
    }
    this.update(patch);
  }

  focus(file: FileKey, start: Pos | null): void {
    this.focusHandler?.(file, start);
  }

  async run(op: "generate" | "scan" | "compile"): Promise<void> {
    if (this.state.busy) return;
    this.update({ busy: true });
    try {
      if (op === "generate") {
        this.generate();
      } else if (op === "scan") {
        this.scanSource();
      } else {
        this.update({
          failure: {
            ok: false,
            diagnostics: [
              {
                stage: "compile",
                file: "source",
                start: null,
                message: "A 独立演示只提供生成与扫描",
              },
            ],
          },
        });
      }
    } finally {
      this.update({ busy: false });
    }
  }

  onFocus(handler: FocusHandler): () => void {
    this.focusHandler = handler;
    return () => {
      if (this.focusHandler === handler) {
        this.focusHandler = null;
      }
    };
  }

  private generate(): void {
    try {
      const generationId = `demo-${++this.generationCounter}`;
      buildScanner(
        JSON.parse(this.state.files["lexer.json"]),
        { schemaVersion: 1, generationId },
        true,
      );
      this.update({
        generation: { ok: true, generationId, conflicts: [] },
        failure: null,
        stale: this.state.result !== null,
      });
    } catch (error) {
      this.update({
        generation: null,
        failure: {
          ok: false,
          diagnostics: [this.toIssue("generate", "lexer.json", error)],
        },
      });
    }
  }

  private scanSource(): void {
    const generation = this.state.generation;
    if (!generation) {
      this.update({
        result: null,
        failure: {
          ok: false,
          diagnostics: [
            {
              stage: "scan",
              file: "source",
              start: null,
              message: "请先生成分析表",
            },
          ],
        },
        stale: false,
      });
      return;
    }

    try {
      const scanner = buildScanner(
        JSON.parse(this.state.files["lexer.json"]),
        { schemaVersion: 1, generationId: generation.generationId },
        true,
      );
      const tokens = scan(scanner, this.state.files.source);
      this.update({
        result: { ok: true, tokens },
        failure: null,
        stale: false,
      });
    } catch (error) {
      this.update({
        result: null,
        failure: {
          ok: false,
          diagnostics: [
            this.toIssue(
              "scan",
              error instanceof SourceError ? "source" : "lexer.json",
              error,
            ),
          ],
        },
        stale: false,
      });
    }
  }

  private toIssue(stage: string, file: string, error: unknown): Issue {
    return {
      stage,
      file,
      start: error instanceof SourceError ? error.start : null,
      message: error instanceof Error ? error.message : String(error),
    };
  }

  private update(patch: Partial<State>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}
