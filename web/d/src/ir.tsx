import { useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import type { Host, Mount } from "../../../docs/projects/contract.ts";
import { artifactList, downloadText } from "./artifacts.ts";
import "./styles.css";

function svgDataUrl(svg: string) {
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

function IrPanel({ host }: { host: Host }) {
  const state = useSyncExternalStore(host.subscribe, host.get, host.get);
  const result = state.result;
  const compiled = result && "tac" in result ? result : null;
  const artifacts = artifactList(state);
  const warnings = compiled?.warnings ?? [];
  const cfgWarning = warnings.find((item) => item.file === "cfg.svg");
  const blocked = artifacts.filter((item) => item.text === null);

  return (
    <section className="mcd-ir" aria-label="三地址代码与控制流">
      <header className="mcd-ir-head">
        <h2>三地址代码与控制流</h2>
        {state.stale ? (
          <span className="mcd-badge mcd-badge-warn" role="status">
            结果已过期
          </span>
        ) : null}
        {state.busy ? <span className="mcd-badge">处理中…</span> : null}
      </header>

      {state.stale ? (
        <p className="mcd-note">源程序或规则已修改，请重新编译后再导出。</p>
      ) : null}

      {compiled ? (
        <>
          <div className="mcd-ir-grid">
            <section className="mcd-pane">
              <h3>三地址代码</h3>
              <pre className="mcd-tac" data-testid="mcd-tac">
                {compiled.tac}
              </pre>
            </section>
            <section className="mcd-pane">
              <h3>控制流图</h3>
              {compiled.cfgSvg ? (
                <img
                  className="mcd-cfg"
                  alt="控制流图"
                  src={svgDataUrl(compiled.cfgSvg)}
                />
              ) : (
                <p className="mcd-missing">
                  {cfgWarning?.message ?? "CFG 图未生成"}
                </p>
              )}
            </section>
          </div>

          {warnings.length > 0 ? (
            <ul className="mcd-warnings" role="alert">
              {warnings.map((item) => (
                <li key={item.file + item.message}>{item.message}</li>
              ))}
            </ul>
          ) : null}
        </>
      ) : result ? (
        <p className="mcd-note">
          已扫描 {result.tokens.length} 个 Token，尚未编译。
        </p>
      ) : state.failure ? (
        <p className="mcd-note">
          最近一次请求失败，没有可展示的三地址代码。
        </p>
      ) : (
        <p className="mcd-note">
          生成规则并编译后，这里会显示三地址代码和控制流图。
        </p>
      )}

      <section className="mcd-downloads" aria-label="产物下载">
        <h3>产物下载</h3>
        <div className="mcd-download-buttons">
          {artifacts.map((item) => (
            <button
              key={item.name}
              type="button"
              data-artifact={item.name}
              disabled={item.text === null}
              title={item.reason ?? undefined}
              onClick={() => {
                if (item.text !== null) downloadText(item.name, item.text);
              }}
            >
              {item.name}
            </button>
          ))}
        </div>
        {blocked.length > 0 ? (
          <ul className="mcd-blocked">
            {blocked.map((item) => (
              <li key={item.name}>
                {item.name}：{item.reason}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </section>
  );
}

export const ir: Mount = (root, host) => {
  const reactRoot = createRoot(root);
  reactRoot.render(<IrPanel host={host} />);
  return () => reactRoot.unmount();
};
