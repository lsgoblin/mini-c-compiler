import { useId } from "react";
import type { Host, Mount } from "../../../../shared/contract.ts";
import { mountReact } from "../mount";
import { DEFAULT_LEXER_JSON } from "../samples";
import { formatPos, tokenLexeme, tokensFromState } from "../token-utils";
import { useHostState } from "../use-host-state";
import "../styles.css";

export function LexerPanel({ host }: { host: Host }) {
  const state = useHostState(host);
  const tokens = tokensFromState(state);
  const textareaId = useId();
  const lexerText = state.files["lexer.json"];

  const focusToken = (start: readonly [number, number]): void => {
    host.focus("source", start);
  };

  return (
    <section className="file-lexer-panel file-lexer-workspace" aria-label="词法规则与 Token">
      <header className="file-lexer-panel-head">
        <h2>词法规则与 Token</h2>
        {state.stale && <span className="file-lexer-badge file-lexer-badge-warn">结果已过期</span>}
      </header>

      <div className="file-lexer-field">
        <div className="file-lexer-field-head">
          <label htmlFor={textareaId}>lexer.json</label>
          <button
            type="button"
            onClick={() => host.edit("lexer.json", DEFAULT_LEXER_JSON)}
            disabled={state.busy || lexerText === DEFAULT_LEXER_JSON}
          >
            恢复默认
          </button>
        </div>
        <textarea
          id={textareaId}
          className="file-lexer-code"
          value={lexerText}
          onChange={(event) => host.edit("lexer.json", event.target.value)}
          spellCheck={false}
          rows={10}
        />
      </div>

      <div className="file-lexer-token-head">
        <h3>Token 序列</h3>
        <span>{tokens.length} 个</span>
      </div>

      {tokens.length === 0 ? (
        <p className="file-lexer-empty">
          {state.failure ? "扫描失败，暂无 Token" : "暂无 Token，请先生成并扫描"}
        </p>
      ) : (
        <div className="file-lexer-table-wrap">
          <table className="file-lexer-token-table">
            <thead>
              <tr>
                <th>#</th>
                <th>类别</th>
                <th>词素</th>
                <th>起点</th>
                <th>终点</th>
              </tr>
            </thead>
            <tbody>
              {tokens.map((token, index) => (
                <tr
                  key={`${token.kind}-${token.start[0]}-${token.start[1]}-${index}`}
                  tabIndex={0}
                  onClick={() => focusToken(token.start)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      focusToken(token.start);
                    }
                  }}
                  data-testid="token-row"
                >
                  <td>{index + 1}</td>
                  <td>{token.kind}</td>
                  <td>{tokenLexeme(token)}</td>
                  <td>{formatPos(token.start)}</td>
                  <td>{formatPos(token.end)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {state.failure && tokens.length === 0 && (
        <p className="file-lexer-error">
          {state.failure.diagnostics[0]?.message ?? "扫描失败"}
        </p>
      )}
    </section>
  );
}

export const lexer: Mount = (root, host) =>
  mountReact(root, host, (currentHost) => <LexerPanel host={currentHost} />);
