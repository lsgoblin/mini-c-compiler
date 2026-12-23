import React, { useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import type { Action } from "../../../../src/shared/types";
import {
  locate,
  rules,
  standard,
  type Host,
  type Mount,
  type FileKey,
} from "./model";
import "./panels.css";
export function useHost(h: Host) {
  return useSyncExternalStore(h.subscribe, h.get, h.get);
}
function label(a: Action) {
  return a.kind === "reduce"
    ? "归约 #" + a.id
    : a.kind === "shift"
      ? "移进 S" + a.to
      : "接受";
}
export function Grammar({ host: h }: { host: Host }) {
  const { files, generation, failure } = useHost(h);
  const text = files["grammar.json"],
    ps = rules(text);
  const conflicts = failure?.conflicts ?? generation?.conflicts;
  const [query, setQuery] = useState("");
  const symbols = new Set(ps.map((p) => p.lhs));
  const rows = ps.filter((p) =>
    [p.id, p.lhs, ...p.rhs]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="grammar-ui grammar">
      <header>
        <strong>
          产生式 <small>{ps.length}</small>
        </strong>
        <button onClick={() => h.focus("grammar.json", null)}>编辑文法</button>
        <button
          disabled={text === standard}
          onClick={() => {
            h.edit("grammar.json", standard);
            setQuery("");
          }}
        >
          恢复默认
        </button>
      </header>
      <div className="conflicts">
        {!conflicts
          ? failure
            ? "生成失败"
            : "待生成分析器"
          : !conflicts.length
            ? "无冲突"
            : conflicts.map((c) => (
                <div key={c.state + c.lookahead}>
                  <b className={c.chosen ? "ok" : "err"}>
                    {c.chosen ? "✓ 已解决" : "未解决"}
                  </b>{" "}
                  S{c.state} 遇到 <code>{c.lookahead}</code>
                  <div className="choices">
                    {c.candidates.map((a) => (
                      <span
                        key={label(a)}
                        className={
                          c.chosen && label(c.chosen) === label(a)
                            ? "picked"
                            : ""
                        }
                      >
                        {label(a)}
                        {c.chosen && label(c.chosen) === label(a) ? " ✓" : ""}
                      </span>
                    ))}
                    <small>
                      {c.reason === "nearest if"
                        ? "else 匹配最近的 if"
                        : c.reason}
                    </small>
                  </div>
                </div>
              ))}
      </div>
      <input
        aria-label="搜索产生式"
        placeholder="搜索编号或符号"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="rows">
        {rows.map((p, i) => (
          <button
            className="production"
            key={i}
            onClick={() => h.focus("grammar.json", locate(text, p.id))}
          >
            <small>{p.id}</small>
            <b>{p.lhs}</b>
            <span>→</span>
            <span>
              {p.rhs.length
                ? p.rhs.map((x, j) => (
                    <span key={j} className={symbols.has(x) ? "" : "terminal"}>
                      {x}{" "}
                    </span>
                  ))
                : "ε"}
            </span>
          </button>
        ))}
        {!rows.length && (
          <p>
            {ps.length
              ? "未找到匹配的产生式"
              : "请检查 grammar.json 中的 productions 数组"}
          </p>
        )}
      </div>
    </section>
  );
}
export function Diagnostics({ host: h }: { host: Host }) {
  const { failure, result, files, stale } = useHost(h);
  const issues =
    failure?.diagnostics ??
    (result && "warnings" in result ? result.warnings : []);
  return (
    <section className="grammar-ui diagnostics" aria-live="polite">
      <header>
        <strong>
          诊断 <small>{issues.length}</small>
        </strong>
        {!issues.length && (
          <span className="ok">
            {stale
              ? "内容已修改，等待运行"
              : result
                ? "✓ 未发现错误"
                : "暂无诊断"}
          </span>
        )}
      </header>
      {issues.map((d, i) => {
        const id =
          d.productionId ?? Number(/^production (\d+) /.exec(d.message)?.[1]);
        const pos =
          d.start ??
          (d.file === "grammar.json" && id ? locate(files[d.file], id) : null);
        return (
          <button
            className="issue"
            key={i}
            disabled={!Object.hasOwn(files, d.file)}
            onClick={() => h.focus(d.file as FileKey, pos)}
          >
            <b className="err">{d.stage}</b>{" "}
            <code>
              {d.file}
              {pos && ":" + pos.join(":")}
            </code>{" "}
            {d.message}
          </button>
        );
      })}
    </section>
  );
}
function mount(Panel: typeof Grammar): Mount {
  return (el, host) => {
    const root = createRoot(el);
    root.render(<Panel host={host} />);
    return () => root.unmount();
  };
}
export const grammar = mount(Grammar),
  diagnostics = mount(Diagnostics);
