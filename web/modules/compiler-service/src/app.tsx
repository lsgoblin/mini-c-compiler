import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import type { FileKey, Files } from "../../../shared/contract.ts";
import { createHost } from "./host.ts";
import { createService } from "./service.ts";
import { ir } from "./ir.tsx";
import "./styles.css";
import "./app.css";
import sumSource from "../../../shared/samples/sum.mc?raw";
import helloSource from "../../../shared/samples/hello.mc?raw";
import lexerText from "../../../../rules/lexer.json?raw";
import grammarText from "../../../../rules/grammar.json?raw";

const defaultFiles: Files = {
  source: sumSource,
  "lexer.json": lexerText,
  "grammar.json": grammarText,
};

const samples = [
  { key: "sum", label: "sum.mc", source: sumSource },
  { key: "hello", label: "hello.mc", source: helloSource },
  { key: "empty", label: "空程序", source: "" },
];

const fileTabs: { key: FileKey; label: string }[] = [
  { key: "source", label: "源码" },
  { key: "lexer.json", label: "词法规则" },
  { key: "grammar.json", label: "文法" },
];

export function App() {
  const [host] = useState(() => createHost(createService(""), defaultFiles));
  const state = useSyncExternalStore(host.subscribe, host.get, host.get);
  const [active, setActive] = useState<FileKey>("source");
  const irHost = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = irHost.current;
    if (!container) return;
    const dispose = ir(container, host);
    return () => {
      queueMicrotask(dispose);
    };
  }, [host]);

  const generation = state.generation;
  const diagnostics = state.failure?.diagnostics ?? [];
  const failedTokens = state.failure?.tokens;

  return (
    <main className="compiler-app">
      <header className="compiler-header">
        <div>
          <p className="compiler-kicker">mini-C · 编译与产物预览</p>
          <h1>编译服务与产物</h1>
          <p className="compiler-sub">
            生成 → 扫描 → 编译 → 查看 TAC / CFG → 下载五份产物
          </p>
        </div>
        <div className="compiler-header-actions">
          <button
            type="button"
            disabled={state.busy}
            onClick={() => void host.run("generate")}
          >
            生成
          </button>
          <button
            type="button"
            disabled={state.busy || !generation}
            onClick={() => void host.run("scan")}
          >
            扫描
          </button>
          <button
            type="button"
            disabled={state.busy || !generation}
            onClick={() => void host.run("compile")}
          >
            编译
          </button>
        </div>
      </header>

      <p className="compiler-status" role="status">
        {state.busy
          ? "处理中…"
          : state.stale
            ? "已修改 · 结果已过期"
            : state.result
              ? "请求成功"
              : state.failure
                ? "请求失败"
                : state.generation
                  ? "已生成"
                  : "就绪"}
        {generation
          ? ` · 批次 ${generation.generationId.slice(0, 8)} · 冲突 ${generation.conflicts.length}`
          : " · 尚未生成"}
      </p>

      <div className="compiler-layout">
        <section className="compiler-editor" aria-label="输入">
          <div className="compiler-samples">
            <span>样例</span>
            {samples.map((sample) => (
              <button
                key={sample.key}
                type="button"
                onClick={() => {
                  setActive("source");
                  host.edit("source", sample.source);
                }}
              >
                {sample.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                host.edit("lexer.json", lexerText);
                host.edit("grammar.json", grammarText);
              }}
            >
              恢复默认规则
            </button>
          </div>

          <div className="compiler-tabs" role="tablist" aria-label="输入文件">
            {fileTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active === tab.key}
                className={
                  active === tab.key ? "compiler-tab compiler-tab-active" : "compiler-tab"
                }
                onClick={() => setActive(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <textarea
            className="compiler-textarea"
            aria-label={fileTabs.find((tab) => tab.key === active)?.label}
            value={state.files[active]}
            spellCheck={false}
            onChange={(event) => host.edit(active, event.target.value)}
          />
        </section>

        <div className="compiler-output">
          {state.failure ? (
            <section className="compiler-failure" role="alert">
              <h2>请求失败</h2>
              <ul>
                {diagnostics.map((item, index) => (
                  <li key={index}>
                    <span className="compiler-tag">{item.stage}</span>{" "}
                    <code>{item.file}</code>
                    {item.start ? ` ${item.start[0]}:${item.start[1]}` : ""} ·{" "}
                    {item.message}
                    {item.productionId !== undefined
                      ? ` (产生式 ${item.productionId})`
                      : ""}
                  </li>
                ))}
              </ul>
              {failedTokens ? (
                <p>
                  失败响应保留了 {failedTokens.length} 个 Token（含 EOF）。
                </p>
              ) : null}
            </section>
          ) : null}
          <div ref={irHost} />
        </div>
      </div>

      <footer className="compiler-footer">
        <code>POST /api/generate</code>{" "}
        <code>POST /api/scan</code>{" "}
        <code>POST /api/compile</code> · 仅本机 127.0.0.1:5175
      </footer>
    </main>
  );
}

const rootElement = document.getElementById("root");
if (rootElement) createRoot(rootElement).render(<App />);
