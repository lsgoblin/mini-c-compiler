import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import type {
  Compiled,
  Failure,
  FileKey,
  Host,
  Mount,
  Pos,
  Scanned,
  Slots,
  State,
  Token,
} from "../../../shared/contract.ts";
import { defaultFiles, samples } from "./defaults.ts";
import { EditorPane } from "./editor-pane.tsx";
import type { WorkbenchHost } from "./host.ts";
import { SvgImage } from "./svg-image.tsx";

const editorTabs: readonly { file: FileKey; label: string; short: string }[] = [
  { file: "source", label: "源码", short: "MC" },
  { file: "lexer.json", label: "词法规则", short: "LEX" },
  { file: "grammar.json", label: "文法规则", short: "GRAM" },
];

const slotOrder: readonly (keyof Slots)[] = [
  "files",
  "lexer",
  "grammar",
  "diagnostics",
  "ir",
];

type DisplayStatus =
  | "ungenerated"
  | "generated"
  | "busy"
  | "success"
  | "failure"
  | "stale";

const statusLabels: Record<DisplayStatus, string> = {
  ungenerated: "未生成",
  generated: "已生成 · 待分析",
  busy: "处理中",
  success: "成功",
  failure: "失败",
  stale: "已过期",
};

function displayStatus(state: Readonly<State>): DisplayStatus {
  if (state.busy) return "busy";
  if (state.stale) return "stale";
  if (state.failure) return "failure";
  if (state.result) return "success";
  if (state.generation) return "generated";
  return "ungenerated";
}

function isFileKey(file: string): file is FileKey {
  return file === "source" || file === "lexer.json" || file === "grammar.json";
}

function SlotMount({
  name,
  hidden,
  slot,
  host,
}: {
  name: keyof Slots;
  hidden?: boolean;
  slot: Mount;
  host: Host;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!root.current) return;
    const dispose = slot(root.current, host);
    return () => {
      // Third-party mounts may own a nested React root. Defer its disposal
      // until this workbench render has finished so that root can unmount
      // synchronously without racing its parent renderer.
      queueMicrotask(dispose);
    };
  }, [slot, host]);
  return (
    <div
      ref={root}
      className={`mc-slot mc-slot-${name}`}
      hidden={hidden}
      data-slot={name}
    />
  );
}

function EditorTabs({
  active,
  onChange,
}: {
  active: FileKey;
  onChange: (file: FileKey) => void;
}) {
  const refs = useRef<Partial<Record<FileKey, HTMLButtonElement | null>>>({});

  function move(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % editorTabs.length;
    else if (event.key === "ArrowLeft")
      next = (index - 1 + editorTabs.length) % editorTabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = editorTabs.length - 1;
    else return;
    event.preventDefault();
    const file = editorTabs[next]!.file;
    onChange(file);
    refs.current[file]?.focus();
  }

  return (
    <div
      className="mc-editor-tabs"
      role="tablist"
      aria-label="编辑器文件"
    >
      {editorTabs.map((tab, index) => {
        const selected = active === tab.file;
        return (
          <button
            key={tab.file}
            ref={(node) => {
              refs.current[tab.file] = node;
            }}
            id={`mc-editor-tab-${tab.file}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls="mc-editor-panel"
            tabIndex={selected ? 0 : -1}
            className={selected ? "mc-tab mc-tab-active" : "mc-tab"}
            onKeyDown={(event) => move(event, index)}
            onClick={() => onChange(tab.file)}
          >
            <span className="mc-tab-code" aria-hidden="true">
              {tab.short}
            </span>
            <span>{tab.label}</span>
            <span className="mc-tab-filename">
              {tab.file === "source" ? "source" : tab.file}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function OperationBar({
  host,
  state,
  status,
  integrated,
}: {
  integrated: boolean;
  host: Host;
  state: Readonly<State>;
  status: DisplayStatus;
}) {
  const matchedSample =
    samples.find((sample) => sample.source === state.files.source)?.id ??
    "custom";
  const generated = state.generation !== null;
  const blocked = state.busy;
  return (
    <header className="mc-toolbar">
      <div className="mc-brand">
        <span className="mc-brand-mark" aria-hidden="true">
          C
        </span>
        <div>
          <h1>{integrated ? "mini-C 编译工作台" : "工作台与 AST"}</h1>
          {!integrated && <p>Monaco · 状态机 · AST / SVG</p>}
        </div>
      </div>

      <div className="mc-toolbar-controls">
        {!integrated && <label className="mc-sample-picker">
          <span>示例</span>
          <select
            aria-label="打开示例"
            value={matchedSample}
            onChange={(event) => {
              const sample = samples.find(
                (item) => item.id === event.target.value,
              );
              if (sample) host.edit("source", sample.source);
            }}
          >
            {matchedSample === "custom" && (
              <option value="custom">自定义源码</option>
            )}
            {samples.map((sample) => (
              <option key={sample.id} value={sample.id}>
                {sample.label}
              </option>
            ))}
          </select>
        </label>}
        <button
          type="button"
          className="mc-button mc-button-quiet"
          onClick={() => {
            host.edit("lexer.json", defaultFiles["lexer.json"]);
            host.edit("grammar.json", defaultFiles["grammar.json"]);
          }}
        >
          恢复默认规则
        </button>
      </div>

      <div className="mc-operation-group">
        <span
          className={`mc-status mc-status-${status}`}
          data-testid="workbench-status"
          data-status={status}
          role="status"
          aria-live="polite"
        >
          <span className="mc-status-dot" aria-hidden="true" />
          {statusLabels[status]}
        </span>
        <button
          type="button"
          className="mc-button"
          data-testid="run-generate"
          disabled={blocked}
          title="根据 lexer.json 与 grammar.json 生成分析表（Ctrl/Cmd+Shift+G）"
          onClick={() => void host.run("generate")}
        >
          {blocked ? "处理中…" : "生成"}
        </button>
        <button
          type="button"
          className="mc-button"
          data-testid="run-scan"
          disabled={blocked || !generated}
          title={
            generated
              ? "扫描源码（Ctrl/Cmd+Shift+S）"
              : "请先生成规则"
          }
          onClick={() => void host.run("scan")}
        >
          扫描
        </button>
        <button
          type="button"
          className="mc-button mc-button-primary"
          data-testid="run-compile"
          disabled={blocked || !generated}
          title={
            generated
              ? "编译并查看 AST（Ctrl/Cmd+Enter）"
              : "请先生成规则"
          }
          onClick={() => void host.run("compile")}
        >
          编译
        </button>
      </div>
    </header>
  );
}

function TokenTable({
  tokens,
  testId,
}: {
  tokens: readonly Token[];
  testId?: string;
}) {
  return (
    <div className="mc-table-wrap" data-testid={testId}>
      <table className="mc-token-table">
        <caption>完整 Token 序列（含唯一 EOF）</caption>
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">类别</th>
            <th scope="col">词素</th>
            <th scope="col">开始</th>
            <th scope="col">结束</th>
          </tr>
        </thead>
        <tbody>
          {tokens.map((token, index) => (
            <tr key={`${token.kind}-${index}`}>
              <td>{index + 1}</td>
              <td>
                <code>{token.kind}</code>
              </td>
              <td>
                <code>
                  {token.lexeme === "" ? "∅" : JSON.stringify(token.lexeme)}
                </code>
              </td>
              <td>
                {token.start[0]}:{token.start[1]}
              </td>
              <td>
                {token.end[0]}:{token.end[1]}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DiagnosticList({
  failure,
  host,
}: {
  failure: Failure;
  host: Host;
}) {
  return (
    <div className="mc-diagnostic-list">
      {failure.diagnostics.map((diagnostic, index) => {
        const content = (
          <>
            <span className="mc-diagnostic-stage">
              {diagnostic.stage} · {diagnostic.file}
              {diagnostic.start
                ? ` · ${diagnostic.start[0]}:${diagnostic.start[1]}`
                : ""}
            </span>
            <span>{diagnostic.message}</span>
            {diagnostic.productionId !== undefined && (
              <span className="mc-diagnostic-production">
                productionId {diagnostic.productionId}
              </span>
            )}
          </>
        );
        const actionable = isFileKey(diagnostic.file);
        return actionable ? (
          <button
            key={index}
            type="button"
            className="mc-diagnostic mc-diagnostic-action"
            onClick={() =>
              host.focus(
                diagnostic.file as FileKey,
                diagnostic.start as Pos | null,
              )
            }
          >
            {content}
          </button>
        ) : (
          <div key={index} className="mc-diagnostic">
            {content}
          </div>
        );
      })}
    </div>
  );
}

function FailureView({
  failure,
  host,
}: {
  failure: Failure;
  host: Host;
}) {
  return (
    <section
      className="mc-result-message mc-failure-view"
      data-testid="failure-details"
      role="alert"
      aria-label="失败详情"
    >
      <h3>请求失败</h3>
      <DiagnosticList failure={failure} host={host} />
      {failure.conflicts && failure.conflicts.length > 0 && (
        <div className="mc-conflict-list" data-testid="failure-conflicts">
          <h4>冲突</h4>
          {failure.conflicts.map((conflict, index) => (
            <pre key={index}>{JSON.stringify(conflict, null, 2)}</pre>
          ))}
        </div>
      )}
      {failure.tokens && (
        <div className="mc-failure-tokens">
          <h4>失败响应保留的 Token</h4>
          <TokenTable
            tokens={failure.tokens}
            testId="failure-tokens"
          />
        </div>
      )}
    </section>
  );
}

function Warnings({ warnings }: { warnings: Compiled["warnings"] }) {
  if (!warnings.length) return null;
  return (
    <div className="mc-warning-list" data-testid="compile-warnings">
      <strong>渲染警告</strong>
      {warnings.map((warning, index) => (
        <p key={index}>
          {warning.file}：{warning.message}
        </p>
      ))}
    </div>
  );
}

type ResultTab = "ast-json" | "ast-svg" | "tokens";

function availableResultTabs(
  result: Scanned | Compiled | null,
): readonly ResultTab[] {
  if (!result) return [];
  return "ast" in result
    ? ["ast-json", "ast-svg", "tokens"]
    : ["tokens"];
}

function ResultTabs({
  selected,
  onChange,
  available,
}: {
  selected: ResultTab;
  onChange: (tab: ResultTab) => void;
  available: readonly ResultTab[];
}) {
  const tabs: readonly { id: ResultTab; label: string }[] = [
    { id: "ast-json", label: "AST JSON" },
    { id: "ast-svg", label: "AST SVG" },
    { id: "tokens", label: "Tokens" },
  ];
  const refs = useRef<Partial<Record<ResultTab, HTMLButtonElement | null>>>({});

  function move(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (!available.length) return;
    const enabled = tabs.filter((tab) => available.includes(tab.id));
    const current = enabled.findIndex((tab) => tab.id === tabs[index]!.id);
    if (current < 0) return;
    let next = current;
    if (event.key === "ArrowRight")
      next = (current + 1) % enabled.length;
    else if (event.key === "ArrowLeft")
      next = (current - 1 + enabled.length) % enabled.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = enabled.length - 1;
    else return;
    event.preventDefault();
    const id = enabled[next]!.id;
    onChange(id);
    refs.current[id]?.focus();
  }

  return (
    <div
      className="mc-result-tabs"
      role="tablist"
      aria-label="结果页签"
    >
      {tabs.map((tab, index) => {
        const enabled = available.includes(tab.id);
        const active = enabled && selected === tab.id;
        return (
          <button
            key={tab.id}
            ref={(node) => {
              refs.current[tab.id] = node;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls="mc-result-panel"
            disabled={!enabled}
            tabIndex={active ? 0 : -1}
            className={active ? "mc-tab mc-tab-active" : "mc-tab"}
            onKeyDown={(event) => move(event, index)}
            onClick={() => onChange(tab.id)}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

function ResultContent({
  result,
  tab,
}: {
  result: Scanned | Compiled;
  tab: ResultTab;
}) {
  if (tab === "tokens") return <TokenTable tokens={result.tokens} />;
  if (!("ast" in result)) {
    return (
      <div className="mc-result-message">
        扫描只产生 Token；执行“编译”后才会产生 AST JSON 与 SVG。
      </div>
    );
  }
  if (tab === "ast-json") {
    return (
      <pre
        className="mc-json-view"
        data-testid="ast-json"
        tabIndex={0}
        aria-label="AST JSON"
      >
        {JSON.stringify(result.ast, null, 2)}
      </pre>
    );
  }
  if (!result.astSvg) {
    return (
      <div
        className="mc-result-message mc-result-message-warning"
        data-testid="ast-svg-unavailable"
      >
        AST SVG 渲染失败，AST JSON 与 Token 仍可查看。
      </div>
    );
  }
  return (
    <div data-testid="ast-svg-panel">
      <p className="mc-svg-note">
        图形以独立 SVG 图片资源 (blob URL) 加载，不向页面注入脚本。
      </p>
      <SvgImage svg={result.astSvg} alt="mini-C AST 图形" />
    </div>
  );
}

function ResultPane({
  host,
  state,
  selected,
  setSelected,
}: {
  host: Host;
  state: Readonly<State>;
  selected: ResultTab;
  setSelected: (tab: ResultTab) => void;
}) {
  const available = availableResultTabs(state.result);
  const effectiveTab = available.includes(selected)
    ? selected
    : available[0] ?? "tokens";
  return (
    <section className="mc-result-pane" aria-label="分析结果">
      <div className="mc-pane-heading">
        <div>
          <span className="mc-eyebrow">RESULT</span>
          <h2>结果</h2>
        </div>
        {state.result && (
          <span className="mc-result-kind">
            {"ast" in state.result ? "Compiled" : "Scanned"}
          </span>
        )}
      </div>
      {state.stale && (state.result || state.failure) && (
        <div className="mc-stale-banner" data-testid="stale-banner">
          输入或规则已修改，当前内容属于过期结果，仅供参考，不能视为当前产物。
        </div>
      )}
      {state.result && "ast" in state.result && (
        <Warnings warnings={state.result.warnings} />
      )}
      {state.result ? (
        <>
          <ResultTabs
            selected={effectiveTab}
            onChange={setSelected}
            available={available}
          />
          <div
            id="mc-result-panel"
            className="mc-result-content"
            role="tabpanel"
            aria-live="polite"
          >
            <ResultContent result={state.result} tab={effectiveTab} />
          </div>
        </>
      ) : state.failure ? (
        <div className="mc-result-content">
          <FailureView failure={state.failure} host={host} />
        </div>
      ) : (
        <div className="mc-result-empty" data-testid="result-empty">
          <span className="mc-result-empty-mark" aria-hidden="true">
            AST
          </span>
          <strong>
            {state.busy
              ? "正在等待本地服务响应…"
              : state.generation
                ? "规则已生成，可扫描或编译"
                : "先生成规则，再编译查看 AST"}
          </strong>
          <p>AST JSON、AST SVG 与完整 Token 将显示在这里。</p>
        </div>
      )}
    </section>
  );
}

export function Workbench({
  host,
  slots,
  integrated = false,
}: {
  integrated?: boolean;
  host: WorkbenchHost;
  slots: Slots;
}) {
  const state = useSyncExternalStore(host.subscribe, host.get, host.get);
  const view = useSyncExternalStore(
    host.subscribeView,
    host.getView,
    host.getView,
  );
  const [resultTab, setResultTab] = useState<ResultTab>("ast-json");
  const [tool, setTool] = useState<keyof Slots>("files");
  const titles = { files: "文件", lexer: "词法", grammar: "文法", ir: "代码与导出", diagnostics: "诊断" };
  const status = displayStatus(state);

  useEffect(() => {
    if (state.result && !("ast" in state.result) && resultTab !== "tokens") {
      setResultTab("tokens");
    }
  }, [state.result, resultTab]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (
        event.altKey &&
        !modifier &&
        ["1", "2", "3"].includes(event.key)
      ) {
        event.preventDefault();
        host.focus(
          editorTabs[Number(event.key) - 1]!.file,
          null,
        );
        return;
      }
      if (!modifier) return;
      if (event.shiftKey && key === "g") {
        event.preventDefault();
        if (!host.get().busy) void host.run("generate");
      } else if (event.shiftKey && key === "s") {
        event.preventDefault();
        if (!host.get().busy && host.get().generation) {
          void host.run("scan");
        }
      } else if (!event.shiftKey && event.key === "Enter") {
        event.preventDefault();
        if (!host.get().busy && host.get().generation) {
          void host.run("compile");
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [host]);

  return (
    <div
      className="mc-workbench"
      data-testid="mc-workbench"
      data-active-file={view.file}
      data-busy={state.busy ? "true" : "false"}
    >
      <OperationBar integrated={integrated} host={host} state={state} status={status} />
      <div className="mc-layout">
        <aside className="mc-slots" aria-label="编译工具">
          {integrated && (
            <nav aria-label="工具切换">
              {slotOrder.filter(name => name !== "diagnostics").map(name => (
                <button key={name} aria-pressed={tool === name} onClick={() => setTool(name)}>
                  {titles[name]}
                </button>
              ))}
            </nav>
          )}
          {slotOrder.filter(name => !integrated || name !== "diagnostics").map((name) => (
            <SlotMount
              key={name}
              hidden={integrated && name !== tool}
              name={name}
              slot={slots[name]}
              host={host}
            />
          ))}
        </aside>

        <section className="mc-editor-pane" aria-label="编辑器">
          <EditorTabs
            active={view.file}
            onChange={(file) => host.focus(file, null)}
          />
          <div
            id="mc-editor-panel"
            className="mc-editor-panel"
            role="tabpanel"
            aria-labelledby={`mc-editor-tab-${view.file}`}
          >
            <EditorPane host={host} files={state.files} view={view} />
          </div>
          <div className="mc-editor-footer">
            <span>{view.file}</span>
            <span>
              {Array.from(state.files[view.file]).length} 字符
            </span>
            <span>本地 Monaco · 无 CDN</span>
          </div>
          {integrated && <SlotMount name="diagnostics" host={host} slot={slots.diagnostics}/>}
        </section>

        <ResultPane
          host={host}
          state={state}
          selected={resultTab}
          setSelected={setResultTab}
        />
      </div>
    </div>
  );
}
