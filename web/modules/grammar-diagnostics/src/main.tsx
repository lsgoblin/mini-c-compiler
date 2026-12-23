import React, { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Grammar, Diagnostics, useHost } from "./panels";
import { createHost, examples } from "./host";
import { offset, standard, type FileKey } from "./model";
import "./app.css";

function App() {
  const [file, setFile] = useState<FileKey>("source");
  const [target, jump] = useState<{ file: FileKey; at: number | null }>({
    file,
    at: null,
  });
  const [host] = useState(() =>
    createHost((file, pos) => {
      setFile(file);
      jump({
        file,
        at: pos
          ? offset(host.get().files[file].replace(/\r\n?/g, "\n"), pos)
          : null,
      });
    }),
  );
  const s = useHost(host);
  const area = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    void host.run("generate").then(() => host.run("compile"));
  }, []);
  useLayoutEffect(() => {
    const node = area.current!;
    node.focus();
    if (target.at !== null) {
      node.setSelectionRange(target.at, target.at);
      node.scrollTop =
        (node.value.slice(0, target.at).split("\n").length - 1) * 24 -
        node.clientHeight / 2;
    } else node.scrollTop = 0;
  }, [target]);
  function sample(name: string) {
    const g = JSON.parse(standard);
    if (name === "未知符号") g.productions[12].rhs[2] = "MISSING";
    if (name === "重复产生式")
      g.productions.push({ ...g.productions[35], id: 38 });
    if (name === "删除第 13 条") g.productions.splice(12, 1);
    host.edit(
      "grammar.json",
      examples[name] ? standard : JSON.stringify(g, null, 2),
    );
    host.edit("source", examples[name] ?? examples["标准程序"]);
    host.focus(examples[name] ? "source" : "grammar.json", null);
    void host.run("generate").then(() => {
      if (host.get().generation) void host.run("compile");
    });
  }
  const tokens = s.result?.tokens ?? s.failure?.tokens;
  const compiled = s.result && "ast" in s.result ? s.result : null;
  return (
    <main className="grammar-app">
      <nav>
        <strong>
          <em>λ</em> mini-C
        </strong>{" "}
        文法与诊断
        <select
          aria-label="切换样例"
          value=""
          onChange={(e) => sample(e.target.value)}
        >
          <option value="" disabled>
            载入样例
          </option>
          {[
            ...Object.keys(examples),
            "未知符号",
            "重复产生式",
            "删除第 13 条",
          ].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <button onClick={() => host.run("generate")}>生成分析器</button>
        <button
          className="run"
          disabled={!s.generation}
          onClick={() => host.run("compile")}
        >
          ▶　编译
        </button>
      </nav>
      <div className="layout">
        <div className="workspace">
          <div className="editor">
            <div className="tabs">
              {(Object.keys(s.files) as FileKey[]).map((k) => (
                <button
                  key={k}
                  aria-pressed={file === k}
                  onClick={() => host.focus(k, null)}
                >
                  {k === "source" ? "main.mc" : k}
                </button>
              ))}
            </div>
            <textarea
              wrap="off"
              spellCheck={false}
              ref={area}
              value={s.files[file]}
              aria-label={file}
              onChange={(e) => host.edit(file, e.target.value)}
            />
            <footer>
              {s.generation ? "分析器已生成" : "需重新生成"}
              <span>{s.files[file].split("\n").length} 行　 UTF-8</span>
            </footer>
          </div>
          <div className="console">
            <Diagnostics host={host} />
            {tokens && (
              <details open>
                <summary>Token 序列　{tokens.length}</summary>
                <div className="tokens">
                  {tokens.map((t, i) => (
                    <code key={i} title={t.kind + " " + t.start.join(":")}>
                      {t.lexeme || t.kind}
                    </code>
                  ))}
                </div>
              </details>
            )}
            {compiled && (
              <>
                <details>
                  <summary>抽象语法树 AST</summary>
                  <pre>{JSON.stringify(compiled.ast, null, 2)}</pre>
                </details>
                <details>
                  <summary>三地址代码 TAC</summary>
                  <pre>{compiled.tac}</pre>
                </details>
              </>
            )}
          </div>
        </div>
        <Grammar host={host} />
      </div>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
