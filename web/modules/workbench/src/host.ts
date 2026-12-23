import type {
  Compiled,
  Failure,
  FileKey,
  Files,
  Generated,
  Host,
  Pos,
  Scanned,
  Service,
  State,
} from "../../../shared/contract.ts";

export type EditorView = {
  readonly file: FileKey;
  readonly revision: number;
  readonly target: Pos | null;
};

export interface WorkbenchHost extends Host {
  getView(): Readonly<EditorView>;
  subscribeView(listener: (view: Readonly<EditorView>) => void): () => void;
}

type RequestOutcome = Generated | Scanned | Compiled | Failure;
type RequestBase = {
  readonly version: number;
  readonly request: number;
  readonly op: keyof Service;
};

const fileKeys: readonly FileKey[] = [
  "source",
  "lexer.json",
  "grammar.json",
];

function isFileKey(value: string): value is FileKey {
  return (fileKeys as readonly string[]).includes(value);
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function networkFailure(
  op: keyof Service,
  error: unknown,
): Failure {
  return {
    ok: false,
    diagnostics: [
      {
        stage: op,
        file: op === "generate" ? "grammar.json" : "source",
        start: null,
        message: "服务调用失败：" + messageOf(error),
      },
    ],
  };
}

export function createHost(
  service: Service,
  initialFiles: Files,
): WorkbenchHost {
  let version = 0;
  let requestSeq = 0;
  let latestRequest = 0;
  let state: State = {
    files: { ...initialFiles },
    generation: null,
    result: null,
    failure: null,
    busy: false,
    stale: false,
  };
  let view: EditorView = {
    file: "source",
    revision: 0,
    target: null,
  };
  const listeners = new Set<(state: Readonly<State>) => void>();
  const viewListeners = new Set<(view: Readonly<EditorView>) => void>();

  function publish(next: State) {
    state = next;
    for (const listener of [...listeners]) listener(state);
  }

  function publishView(next: EditorView) {
    view = next;
    for (const listener of [...viewListeners]) listener(view);
  }

  function edit(file: FileKey, text: string) {
    if (!isFileKey(file) || typeof text !== "string") return;
    if (state.files[file] === text) return;

    version++;
    // Any response created for an older text snapshot is now obsolete.
    latestRequest = ++requestSeq;
    const rulesChanged = file !== "source";
    const oldWorkInvalidated =
      state.busy ||
      state.result !== null ||
      state.failure !== null ||
      (rulesChanged && state.generation !== null);
    publish({
      ...state,
      files: { ...state.files, [file]: text },
      generation: rulesChanged ? null : state.generation,
      busy: false,
      stale: oldWorkInvalidated,
    });
  }

  function focus(file: FileKey, start: Pos | null) {
    if (!isFileKey(file)) return;
    publishView({
      file,
      revision: view.revision + 1,
      target: start,
    });
  }

  async function run(op: keyof Service): Promise<void> {
    if (state.busy) return;
    if (op !== "generate" && !state.generation) return;
    if (!["generate", "scan", "compile"].includes(op)) return;

    const base: RequestBase = {
      version,
      request: ++requestSeq,
      op,
    };
    latestRequest = base.request;
    const snapshot = {
      files: state.files,
      generation: state.generation,
    };
    publish({ ...state, busy: true });

    let pending: Promise<RequestOutcome>;
    try {
      if (op === "generate") {
        pending = service.generate({
          lexer: snapshot.files["lexer.json"],
          grammar: snapshot.files["grammar.json"],
        });
      } else {
        const generation = snapshot.generation;
        if (!generation) {
          publish({ ...state, busy: false });
          return;
        }
        const input = {
          generationId: generation.generationId,
          source: snapshot.files.source,
        };
        pending = op === "scan" ? service.scan(input) : service.compile(input);
      }
    } catch (error) {
      pending = Promise.reject(error);
    }

    let outcome: RequestOutcome;
    try {
      outcome = await pending;
    } catch (error) {
      outcome = networkFailure(op, error);
    }

    // Editing invalidates a response. A newer request also takes precedence,
    // regardless of which response resolves first.
    if (
      base.version !== version ||
      base.request !== latestRequest
    ) {
      return;
    }

    if (!outcome.ok) {
      publish({
        ...state,
        // A failed generation keeps the previously effective batch.
        generation: state.generation,
        // Failure replaces old artifacts; syntax failures still expose tokens.
        result: null,
        failure: outcome,
        busy: false,
        stale: false,
      });
      return;
    }

    if (op === "generate") {
      publish({
        ...state,
        generation: outcome as Generated,
        result: null,
        failure: null,
        busy: false,
        stale: false,
      });
      return;
    }

    publish({
      ...state,
      result: outcome as Scanned | Compiled,
      failure: null,
      busy: false,
      stale: false,
    });
  }

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    edit,
    focus,
    run,
    getView: () => view,
    subscribeView(listener) {
      viewListeners.add(listener);
      return () => viewListeners.delete(listener);
    },
  };
}
