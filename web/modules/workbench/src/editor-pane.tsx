import { useEffect, useRef, useState } from "react";
import type { Files } from "../../../shared/contract.ts";
import type { EditorView, WorkbenchHost } from "./host.ts";
import type { EditorAdapter } from "./monaco-runtime.ts";

type Props = {
  host: WorkbenchHost;
  files: Readonly<Files>;
  view: Readonly<EditorView>;
};

type LoadState =
  | { kind: "loading"; message: string }
  | { kind: "ready"; message: "" }
  | { kind: "error"; message: string };

export function EditorPane({ host, files, view }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const adapter = useRef<EditorAdapter | null>(null);
  const [loadState, setLoadState] = useState<LoadState>({
    kind: "loading",
    message: "正在加载本地 Monaco…",
  });

  useEffect(() => {
    let active = true;
    setLoadState({
      kind: "loading",
      message: "正在加载本地 Monaco…",
    });
    import("./monaco-runtime.ts")
      .then(({ createLocalEditor }) => {
        if (!active || !container.current) return;
        const initial = host.get();
        const currentView = host.getView();
        const instance = createLocalEditor(
          container.current,
          initial.files,
          currentView.file,
          (file, text) => host.edit(file, text),
        );
        adapter.current = instance;
        instance.syncFiles(host.get().files);
        instance.setFile(host.getView().file);
        instance.focus(host.getView().target);
        setLoadState({ kind: "ready", message: "" });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadState({
          kind: "error",
          message:
            "编辑器加载失败：" +
            (error instanceof Error ? error.message : String(error)),
        });
      });
    return () => {
      active = false;
      adapter.current?.dispose();
      adapter.current = null;
    };
  }, [host]);

  useEffect(() => {
    adapter.current?.syncFiles(files);
  }, [files]);

  useEffect(() => {
    adapter.current?.setFile(view.file);
  }, [view.file]);

  useEffect(() => {
    adapter.current?.focus(view.target);
  }, [view.target, view.revision]);

  return (
    <div className="mc-editor-surface" data-load-state={loadState.kind}>
      <div
        ref={container}
        className="mc-monaco"
        data-testid="monaco-editor"
        aria-label="Monaco 编辑器容器"
      />
      {loadState.kind !== "ready" && (
        <div
          className={`mc-editor-status mc-editor-status-${loadState.kind}`}
          role={loadState.kind === "error" ? "alert" : "status"}
        >
          <strong>
            {loadState.kind === "error" ? "无法启动编辑器" : "加载编辑器"}
          </strong>
          <span>{loadState.message}</span>
          {loadState.kind === "error" && (
            <button
              type="button"
              onClick={() => window.location.reload()}
            >
              重新加载页面
            </button>
          )}
        </div>
      )}
    </div>
  );
}
