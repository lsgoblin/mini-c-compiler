import { useEffect, useMemo, useRef } from "react";
import { createRoot } from "react-dom/client";
import type { Pos } from "../../../src/shared/types.ts";
import { LocalHost } from "./host";
import { FilesPanel } from "./panels/files";
import { LexerPanel } from "./panels/lexer";
import { useHostState } from "./use-host-state";
import "./styles.css";

function positionToOffset(text: string, [line, column]: Pos): number {
  let offset = 0;
  let currentLine = 1;
  while (currentLine < line && offset < text.length) {
    const char = text[offset];
    if (char === "\r") {
      offset += text[offset + 1] === "\n" ? 2 : 1;
      currentLine++;
    } else if (char === "\n") {
      offset++;
      currentLine++;
    } else {
      offset++;
    }
  }

  let currentColumn = 1;
  while (currentColumn < column && offset < text.length) {
    const char = text[offset];
    if (char === "\r" || char === "\n") break;
    offset++;
    currentColumn++;
  }
  return Math.min(offset, text.length);
}

function SourceEditor({ host, source }: { host: LocalHost; source: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    return host.onFocus((file, start) => {
      if (file !== "source") return;
      const textarea = ref.current;
      if (!textarea) return;
      textarea.focus();
      if (start === null) return;
      const offset = positionToOffset(textarea.value, start);
      textarea.setSelectionRange(offset, offset);
    });
  }, [host]);

  return (
    <textarea
      ref={ref}
      className="a-code a-source-text"
      value={source}
      onChange={(event) => host.edit("source", event.target.value)}
      spellCheck={false}
      aria-label="源码"
    />
  );
}

export function Demo() {
  const host = useMemo(() => new LocalHost(), []);
  const state = useHostState(host);
  const failure = state.failure?.diagnostics[0]?.message;

  return (
    <main className="a-demo">
      <header className="a-demo-head">
        <div>
          <h1>A · 文件与词法独立演示</h1>
          <p>W01 样例 · W05 文件操作 · W09 Token 定位 · W13 独立回归</p>
        </div>
        <div className="a-row">
          <button
            type="button"
            onClick={() => void host.run("generate")}
            disabled={state.busy}
          >
            生成
          </button>
          <button
            type="button"
            onClick={() => void host.run("scan")}
            disabled={state.busy}
          >
            扫描
          </button>
        </div>
      </header>

      <div className="a-demo-status">
        <span>generation：{state.generation?.generationId ?? "未生成"}</span>
        {state.busy && <span>处理中…</span>}
        {state.stale && <span>结果已过期</span>}
        {failure && <span className="a-error">{failure}</span>}
      </div>

      <FilesPanel host={host} />

      <div className="a-demo-grid">
        <section className="a-panel a-source">
          <header className="a-panel-head">
            <h2>源码</h2>
            <span className="a-hint">source</span>
          </header>
          <SourceEditor host={host} source={state.files.source} />
          <p className="a-hint">
            点击右侧 Token 会通过 Host.focus 定位到左侧文本；EOF 也可定位。
          </p>
        </section>
        <LexerPanel host={host} />
      </div>
    </main>
  );
}

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(<Demo />);
}
