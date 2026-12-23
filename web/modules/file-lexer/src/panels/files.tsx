import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import type { Host, Mount } from "../../../../shared/contract.ts";
import { downloadText, readFileAsText } from "../file-io";
import { mountReact } from "../mount";
import { SOURCE_SAMPLES, type Sample } from "../samples";
import { useHostState } from "../use-host-state";
import "../styles.css";

export function FilesPanel({ host }: { host: Host }) {
  const state = useHostState(host);
  const source = state.files.source;
  const baselineRef = useRef(source);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    baselineRef.current = host.get().files.source;
  }, [host]);

  const dirty = source !== baselineRef.current;

  const confirmDiscard = (): boolean => {
    if (!dirty) return true;
    return window.confirm("当前源码有未保存的修改，确定放弃并继续吗？");
  };

  const applySource = (text: string): void => {
    host.edit("source", text);
    host.focus("source", null);
    baselineRef.current = text;
    setMessage(null);
  };

  const switchSample = (sample: Sample): void => {
    if (!confirmDiscard()) return;
    applySource(sample.source);
  };

  const onImport = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !confirmDiscard()) return;
    try {
      const text = await readFileAsText(file);
      applySource(text);
      setMessage(`已导入 ${file.name}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "读取文件失败");
    }
  };

  const onExport = (): void => {
    try {
      downloadText("source.mc", source);
      baselineRef.current = source;
      setMessage("已保存 source.mc");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "导出失败");
    }
  };

  return (
    <section className="file-lexer-panel file-lexer-files" aria-label="文件操作">
      <header className="file-lexer-panel-head">
        <h2>文件</h2>
        <span className={dirty ? "file-lexer-badge file-lexer-badge-warn" : "file-lexer-badge"}>
          {dirty ? "未保存" : "已保存"}
        </span>
      </header>

      <div className="file-lexer-row">
        {SOURCE_SAMPLES.map((sample) => (
          <button
            key={sample.id}
            type="button"
            onClick={() => switchSample(sample)}
            disabled={state.busy}
            aria-pressed={source === sample.source}
          >
            {sample.label}
          </button>
        ))}
      </div>

      <div className="file-lexer-row">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={state.busy}
        >
          导入源码
        </button>
        <button
          type="button"
          onClick={onExport}
          disabled={state.busy}
          title="下载为 UTF-8 .mc 文件"
        >
          保存源码
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".mc,.c,.txt,text/plain"
          onChange={onImport}
          aria-label="导入源码文件"
          data-testid="source-file-input"
          hidden
        />
      </div>

      {message && (
        <p className="file-lexer-hint" role="status">
          {message}
        </p>
      )}
      <p className="file-lexer-hint">
        当前文件：source · UTF-8；切换样例或导入前会确认未保存修改。
      </p>
    </section>
  );
}

export const files: Mount = (root, host) =>
  mountReact(root, host, (currentHost) => <FilesPanel host={currentHost} />);
