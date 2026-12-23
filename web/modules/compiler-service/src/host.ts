import type {
  Compiled,
  Failure,
  FileKey,
  Files,
  Generated,
  Host,
  Scanned,
  Service,
  State,
} from "../../../shared/contract.ts";

type Outcome = Generated | Scanned | Compiled | Failure;

const fileKeys: readonly FileKey[] = ["source", "lexer.json", "grammar.json"];

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function createHost(service: Service, initialFiles: Files): Host {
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

  const listeners = new Set<(state: Readonly<State>) => void>();

  function publish(next: State) {
    state = next;
    for (const listener of [...listeners]) listener(state);
  }

  function edit(file: FileKey, text: string) {
    if (!fileKeys.includes(file) || state.files[file] === text) return;

    version++;
    latestRequest = ++requestSeq;
    const rulesChanged = file !== "source";
    const hadWork =
      state.busy ||
      state.result !== null ||
      state.failure !== null ||
      (rulesChanged && state.generation !== null);

    publish({
      ...state,
      files: { ...state.files, [file]: text },
      generation: rulesChanged ? null : state.generation,
      busy: false,
      stale: hadWork ? true : state.stale,
    });
  }

  function focus() {
    // The standalone page keeps all three text areas visible at once.
  }

  async function run(op: keyof Service): Promise<void> {
    if (state.busy) return;
    if (op !== "generate" && op !== "scan" && op !== "compile") return;
    if (op !== "generate" && !state.generation) return;

    const baseVersion = version;
    const request = ++requestSeq;
    latestRequest = request;
    const snapshot = { files: state.files, generation: state.generation };

    publish({ ...state, busy: true });

    let pending: Promise<Outcome>;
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

    let outcome: Outcome;
    try {
      outcome = await pending;
    } catch (error) {
      outcome = {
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

    if (baseVersion !== version || request !== latestRequest) return;

    if (!outcome.ok) {
      publish({
        ...state,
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
      return () => {
        listeners.delete(listener);
      };
    },
    edit,
    focus,
    run,
  };
}
