import { useEffect, useMemo, useRef } from "react";
import { createRoot } from "react-dom/client";
import type { Pos } from "../../../../src/shared/types.ts";
import { StandaloneHost } from "./standalone-host";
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

function SourceEditor({ host, source }: { host: StandaloneHost; source: string }) {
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
      className="file-lexer-code file-lexer-source-text"
      value={source}
      onChange={(event) => host.edit("source", event.target.value)}
      spellCheck={false}
      aria-label="源码"
    />
  );
}

export function FileLexerApp() {
  const host = useMemo(() => new StandaloneHost(), []);
  const state = useHostState(host);
  const failure = state.failure?.diagnostics[0]?.message;

  return (
    <main className="file-lexer-app">
      <header className="file-lexer-app-head">
        <div>
          <h1>mini-C 文件与词法分析</h1>
          <p>源码样例 · 文件操作 · Token 定位与词法规则编辑</p>
        </div>
        <div className="file-lexer-row">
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

      <div className="file-lexer-app-status">
        <span>generation：{state.generation?.generationId ?? "未生成"}</span>
        {state.busy && <span>处理中…</span>}
        {state.stale && <span>结果已过期</span>}
        {failure && <span className="file-lexer-error">{failure}</span>}
      </div>

      <FilesPanel host={host} />

      <div className="file-lexer-app-grid">
        <section className="file-lexer-panel file-lexer-source">
          <header className="file-lexer-panel-head">
            <h2>源码</h2>
            <span className="file-lexer-hint">source</span>
          </header>
          <SourceEditor host={host} source={state.files.source} />
          <p className="file-lexer-hint">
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
  createRoot(root).render(<FileLexerApp />);
}
