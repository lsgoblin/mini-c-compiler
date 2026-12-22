import { createRoot } from "react-dom/client";
import { useSyncExternalStore, type ReactNode } from "react";
import type {
  FileKey,
  Host,
  Mount,
  Slots,
  State,
} from "./contract.ts";
import {
  defaultFiles,
  helloSource,
  lexicalErrorSource,
  syntaxErrorSource,
} from "./defaults.ts";

function useHost(host: Host): Readonly<State> {
  return useSyncExternalStore(
    host.subscribe,
    host.get,
    host.get,
  );
}

type PanelProps = {
  host: Host;
  title: string;
  slot: string;
  children: ReactNode;
};

function PlaceholderPanel({ host, title, slot, children }: PanelProps) {
  return (
    <section
      className="mc-placeholder"
      data-testid={"placeholder-" + slot}
      aria-label={title + "占位面板"}
    >
      <div className="mc-placeholder-heading">
        <span className="mc-placeholder-dot" aria-hidden="true" />
        <h2>{title}</h2>
        <span className="mc-placeholder-tag">占位</span>
      </div>
      <PanelBody host={host} slot={slot}>
        {children}
      </PanelBody>
    </section>
  );
}

function PanelBody({
  host,
  slot,
  children,
}: {
  host: Host;
  slot: string;
  children: ReactNode;
}) {
  useHost(host);
  return (
    <div className="mc-placeholder-body" data-summary-slot={slot}>
      {children}
    </div>
  );
}

function parseArray(text: string) {
  try {
    const value = JSON.parse(text) as unknown;
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function FilesPanel({ host }: { host: Host }) {
  const state = useHost(host);
  const lines = state.files.source === "" ? 0 : state.files.source.split(/\r?\n/).length;
  return (
    <PlaceholderPanel host={host} title="文件" slot="files">
      <p className="mc-placeholder-summary">
        source · {Array.from(state.files.source).length} 字符 · {lines} 行
      </p>
      <div className="mc-placeholder-actions">
        <button
          type="button"
          onClick={() => host.edit("source", helloSource)}
        >
          载入 hello
        </button>
        <button type="button" onClick={() => host.edit("source", "")}>
          空程序
        </button>
        <button type="button" onClick={() => host.focus("source", [1, 1])}>
          定位源码 1:1
        </button>
      </div>
    </PlaceholderPanel>
  );
}

function toggleReadSpelling(text: string) {
  const rules = parseArray(text);
  if (!rules) return text;
  const objects = rules.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === "object",
  );
  const read = objects.find((item) => item.kind === "read");
  if (!read || typeof read.pattern !== "string") return text;
  read.pattern = read.pattern === "input" ? "read" : "input";
  return JSON.stringify(rules, null, 2) + "\n";
}

function LexerPanel({ host }: { host: Host }) {
  const state = useHost(host);
  const rules = parseArray(state.files["lexer.json"]);
  const readPattern = rules?.find(
    (item) =>
      Boolean(item) &&
      typeof item === "object" &&
      (item as { kind?: unknown }).kind === "read",
  ) as { pattern?: unknown } | undefined;
  return (
    <PlaceholderPanel host={host} title="词法规则" slot="lexer">
      <p className="mc-placeholder-summary">
        {rules ? `${rules.length} 条规则` : "JSON 尚不可解析"}
        {typeof readPattern?.pattern === "string"
          ? ` · read → ${readPattern.pattern}`
          : ""}
      </p>
      <div className="mc-placeholder-actions">
        <button
          type="button"
          onClick={() => host.focus("lexer.json", null)}
        >
          打开规则
        </button>
        <button
          type="button"
          onClick={() =>
            host.edit(
              "lexer.json",
              toggleReadSpelling(state.files["lexer.json"]),
            )
          }
        >
          切换 read / input
        </button>
        <button
          type="button"
          onClick={() =>
            host.edit("lexer.json", defaultFiles["lexer.json"])
          }
        >
          恢复词法
        </button>
      </div>
    </PlaceholderPanel>
  );
}

function GrammarPanel({ host }: { host: Host }) {
  const state = useHost(host);
  let productions: unknown[] | null = null;
  try {
    const grammar = JSON.parse(state.files["grammar.json"]) as {
      productions?: unknown;
    };
    productions = Array.isArray(grammar.productions)
      ? grammar.productions
      : null;
  } catch {
    productions = null;
  }
  return (
    <PlaceholderPanel host={host} title="文法" slot="grammar">
      <p className="mc-placeholder-summary">
        {productions ? `${productions.length} 条产生式` : "JSON 尚不可解析"}
      </p>
      <div className="mc-placeholder-actions">
        <button
          type="button"
          onClick={() => host.focus("grammar.json", null)}
        >
          打开文法
        </button>
        <button
          type="button"
          onClick={() =>
            host.edit("grammar.json", defaultFiles["grammar.json"])
          }
        >
          恢复默认文法
        </button>
      </div>
    </PlaceholderPanel>
  );
}

function DiagnosticsPanel({ host }: { host: Host }) {
  const state = useHost(host);
  const diagnostic = state.failure?.diagnostics[0];
  return (
    <PlaceholderPanel host={host} title="诊断" slot="diagnostics">
      <p className="mc-placeholder-summary">
        {diagnostic
          ? diagnostic.message
          : state.generation
            ? "当前批次可用"
            : "尚未生成规则"}
      </p>
      <div className="mc-placeholder-actions">
        <button
          type="button"
          disabled={state.busy}
          onClick={() => void host.run("generate")}
        >
          触发生成
        </button>
        <button
          type="button"
          disabled={state.busy || !state.generation}
          onClick={() => void host.run("scan")}
        >
          触发扫描
        </button>
        <button
          type="button"
          onClick={() => host.edit("source", lexicalErrorSource)}
        >
          非法字符
        </button>
        <button
          type="button"
          onClick={() => host.edit("source", syntaxErrorSource)}
        >
          语法错误
        </button>
      </div>
    </PlaceholderPanel>
  );
}

function IrPanel({ host }: { host: Host }) {
  const state = useHost(host);
  return (
    <PlaceholderPanel host={host} title="IR / 结果" slot="ir">
      <p className="mc-placeholder-summary">
        {state.result
          ? "ast" in state.result
            ? "已得到 AST、TAC 与图形"
            : `已扫描 ${state.result.tokens.length} 个 Token`
          : state.failure
            ? "最近一次请求失败"
            : "等待扫描或编译"}
      </p>
      <div className="mc-placeholder-actions">
        <button
          type="button"
          disabled={state.busy || !state.generation}
          onClick={() => void host.run("compile")}
        >
          编译并查看 AST
        </button>
      </div>
    </PlaceholderPanel>
  );
}

function mountReact(
  Component: (props: { host: Host }) => ReactNode,
): Mount {
  return (root, host) => {
    const nested = createRoot(root);
    nested.render(<Component host={host} />);
    return () => nested.unmount();
  };
}

export function createPlaceholderSlots(): Slots {
  return {
    files: mountReact(FilesPanel),
    lexer: mountReact(LexerPanel),
    grammar: mountReact(GrammarPanel),
    diagnostics: mountReact(DiagnosticsPanel),
    ir: mountReact(IrPanel),
  };
}
