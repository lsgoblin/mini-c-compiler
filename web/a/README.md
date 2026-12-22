# A · 文件与词法（web/a）

第二阶段 Web 可视化工作台的 A 组模块，独占 `web/a/`，导出 `files` 和 `lexer` 两个 `Mount`。

## 任务范围

| 任务 | 实现 |
|---|---|
| **W01 独立演示与样例** | React + TypeScript + Vite 工程；本地 Host；源码与 `lexer.json` 文本框；复用 `hello.mc`/`hello.ts`；空文件、CRLF、非法字符；真实扫描响应 |
| **W05 文件操作** | 空程序/hello/sum.mc 切换；UTF-8 导入/保存；未保存修改确认；导出再导入一致 |
| **W09 词法规则与 Token** | 加载/恢复 `lexer.json`；通过 `host.edit` 写回；Token 类别、词素、起止位置；点击 Token 调用 `host.focus`；覆盖 EOF；语法失败时展示 `failure.tokens` |
| **W13 独立回归** | L1（if/ifx、=/==、<=）、L2（CRLF/Tab 非法字符）、G2（read→input 及恢复）；面板展示与定位 |

## 运行

```powershell
cd web/a
npm ci
npm run dev      # http://127.0.0.1:5171/
npm run check
npm test
npm run build
```

当前测试：6 个测试文件、25 个测试通过。

## 接口

正式入口在 `src/index.ts`：

```ts
export { files } from "./panels/files";
export { lexer } from "./panels/lexer";
```

两个导出都符合 [v1 contract](../../docs/projects/contract.ts) 的 `Mount`：

```ts
type Mount = (root: HTMLElement, host: Host) => () => void;
```

面板只通过 `Host` 读写状态：

- `host.get()` / `host.subscribe(render)`；
- `host.edit(file, text)`；
- `host.focus(file, pos)`，`pos` 为 `[line, column]`，行列从 1 开始，`null` 只切换文件；
- `host.run("generate" | "scan" | "compile")`。

`files` 面板负责源码文件操作；`lexer` 面板负责 `lexer.json` 与 Token 展示。两者都不直接引用 C 的编辑器或 D 的服务。

## 目录

```text
web/a/
  index.html
  package.json / package-lock.json / vite.config.ts / tsconfig.json
  src/
    index.ts          正式入口，导出 files、lexer
    host.ts           独立演示用 LocalHost（复用第一阶段扫描器）
    panels/files.tsx  W05 文件操作
    panels/lexer.tsx  W09 lexer.json 与 Token 表
    demo.tsx          W01 独立演示页
    samples.ts        hello.mc、sum.mc、lexer.json 样例
    file-io.ts        UTF-8 文件读写
    token-utils.ts    result/failure Token 选择
  tests/              25 个测试，覆盖 W01/W05/W09/W13
```

## 独立演示步骤

1. `npm run dev`，打开 `http://127.0.0.1:5171/`。
2. 页面初始加载 `hello.mc`，右侧应显示 11 个 Token（含 EOF）；两个 `x` 位于第 5、18 列，EOF 位于第 21 列。
3. 点击右侧 Token（包括 EOF），左侧源码文本框应定位到对应位置。
4. 在“文件”面板切换空程序、hello、sum.mc；修改源码后切换会触发未保存确认。
5. 编辑 `lexer.json` 后点击“生成”，再点击“扫描”；点击“恢复默认”恢复标准规则。
6. 把 `read` 规则改为 `input` 后重新生成，`input(x);` 应识别为 `input`，`read(x);` 中的 `read` 退化为标识符；恢复默认后行为还原。

## 边界与待确认

- 独立演示复用第一阶段 `src/lexer/build.ts`、`scan.ts` 和 `rules/lexer.json`，不修改第一阶段代码。
- 独立开发期不引用 C 的编辑器或 D 的服务；`LocalHost` 只用于本组演示和测试。
- 集成期需与 C 确认：`files` 面板与 C 的 Monaco 如何分工，以及 `lexer` 面板是否保留 `lexer.json` 文本框。当前独立实现保留文本框，便于 W09 验证。
- 浏览器入口不引入 Node API；测试中可只读复用第一阶段 TypeScript 源码。
- 按课程要求，A 成员需逐行理解本模块代码与接口，并在最终文档中如实记录 GenAI 使用情况。
