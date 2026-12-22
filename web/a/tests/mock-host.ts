import type {
  FileKey,
  Host,
  State,
} from "../../../docs/projects/contract.ts";
import type { Pos } from "../../../src/shared/types.ts";
import { DEFAULT_LEXER_JSON, HELLO_SOURCE } from "../src/samples";

export class MockHost implements Host {
  state: State;
  focusCalls: Array<{ file: FileKey; start: Pos | null }> = [];
  editCalls: Array<{ file: FileKey; text: string }> = [];
  runCalls: string[] = [];
  private readonly listeners = new Set<(state: Readonly<State>) => void>();

  constructor(overrides: Partial<State> = {}) {
    this.state = {
      files: {
        source: HELLO_SOURCE,
        "lexer.json": DEFAULT_LEXER_JSON,
        "grammar.json": "",
      },
      generation: null,
      result: null,
      failure: null,
      busy: false,
      stale: false,
      ...overrides,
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
    this.editCalls.push({ file, text });
    this.state = {
      ...this.state,
      files: { ...this.state.files, [file]: text },
    };
    this.emit();
  }

  focus(file: FileKey, start: Pos | null): void {
    this.focusCalls.push({ file, start });
  }

  async run(op: "generate" | "scan" | "compile"): Promise<void> {
    this.runCalls.push(op);
  }

  setState(patch: Partial<State>): void {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  emit(): void {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}
