# A · 词法与文件

[总览与运行命令](README.md) · [接口](contract.ts) · 独占 web/a/，导出 files、lexer。独立验收无需其他组服务或编辑器。

- [x] **W01 独立演示与样例**　搭建本组工程，提供本地 Host、源码和规则文本框、模拟扫描响应。复用 tests/fixtures/hello.mc 和 hello.ts，补充空文件、CRLF、非法字符。核对两个 x 在第 5、18 列，EOF 在第 21 列。
- [x] **W05 文件操作**　导入、保存 UTF-8 源码，切换空程序、hello 和 sum.mc。保护未保存编辑，取消切换保留原文，导出再导入保持源码一致。
- [x] **W09 词法规则与 Token**　加载和恢复 lexer.json，通过 edit 写回，按顺序显示类别、词素与起止位置。点击 Token 通过 focus 定位本组文本框，覆盖 EOF。支持扫描成功和语法失败时的 Token。
- [x] **W13 独立回归**　复用第一阶段扫描器测试 if 与 ifx、等号与双等号、CRLF 后非法字符。改 read 为 input，验证识别和恢复。对照 G2、L1、L2，验证面板展示和定位。真实工作台的 Read 节点检查归 I03。

## 自测记录

提交 `9068167`（`feat(web-a): implement files and lexer panels`），目录 `web/a/`。

| 任务 | 自测命令 | 结果 | 演示步骤 |
|---|---|---|---|
| W01 | `npm ci`、`npm run check`、`npm test -- tests/hello.test.tsx tests/host.test.tsx tests/demo.test.tsx` | 通过；hello 的 Token 与 `hello.ts` 一致，两个 `x` 在 5、18 列，EOF 在 21 列；空文件、CRLF、非法字符用例通过 | `cd web/a && npm run dev`，打开 `http://127.0.0.1:5171/`，初始显示 hello 的 11 个 Token（含 EOF） |
| W05 | `npm test -- tests/files.test.tsx` | 通过；空程序/hello/sum.mc 切换、未保存确认、取消保留、UTF-8 导入、保存后导出再导入一致 | 在“文件”面板切换样例；修改源码后切换触发确认；导入 `.mc` 文件；点击“保存源码”下载后重新导入 |
| W09 | `npm test -- tests/lexer.test.tsx tests/demo.test.tsx` | 通过；Token 表显示类别、词素、起止位置；点击普通 Token 和 EOF 均调用 `focus`；`failure.tokens` 可显示；`lexer.json` 编辑/恢复默认 | 点击右侧 Token 或 EOF，左侧源码文本框定位到对应位置；编辑 `lexer.json` 后点击“生成”“扫描” |
| W13 | `npm test -- tests/regression.test.tsx tests/hello.test.tsx` | 通过；L1、L2、G2 全部通过；`read`→`input` 后识别变化，恢复默认后还原 | 将 `read` 规则改为 `input`，重新生成并扫描 `input(x);` 与 `read(x);`；点击“恢复默认”后复测 |

全量验证：`npm run check`、`npm test`（6 个测试文件、25 个测试通过）、`npm run build` 均通过。独立验收不需要 C 的编辑器或 D 的服务；本地 Host 复用第一阶段扫描器做本地扫描响应。

集成期由 B 复核。I03 中真实工作台的 `read`→`input` 与 Read 节点检查尚未执行，留给集成阶段。

初版由 AI 编程助手辅助实现，A 成员需逐行理解并复核；GenAI 使用情况按课程要求补充到[协作记录](../协作记录.md)。
