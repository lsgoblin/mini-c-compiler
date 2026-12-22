# D · 编译服务与产物（web/d）

第二阶段 Web 可视化工作台的 D 组模块，独占 `web/d/`，导出 `ir`（`Mount`）与 `createService(baseUrl)`（`Service`）。

## 任务范围

| 任务 | 实现 |
|---|---|
| **W04 独立服务与客户端** | React + TypeScript + Vite 演示页；`npm run dev` 同时启动本机 API（5175）和演示页（5174）；`createService` 实现 v1 客户端，本地 Host 管理生成、扫描、编译、失败与过期状态；源码、词法规则和文法三个输入框，自带 sum/hello/空程序样例 |
| **W08 真实编译** | 服务端直接调用第一阶段 `src/` 的扫描器、SLR 分析器、AST 与 IR 模块；每次编译在独立临时目录物化产物，结束后删除；`generationId` 批次校验；仅监听 `127.0.0.1`，限制 1 MB 请求体，拒绝额外字段（包括任何路径参数） |
| **W12 TAC、CFG 与导出** | `ir` 面板显示三地址代码与 CFG 图，五个下载按钮对应 `tokens.json`、`ast.json`、`ast.svg`、`tac.txt`、`cfg.svg`；SVG 缺失时保留文本并显示 warnings；结果过期后禁止导出；覆盖 sum.mc 回边、if 真假分支、空程序 |
| **W16 独立离线回归** | `npm run offline` 仅启动本组 API 与演示页，走生成→扫描→编译→下载→停止，逐字节对照第一阶段 CLI 的五份产物，并检查异常请求、语法失败和临时目录清理 |

## 运行

仓库根目录先安装第一阶段依赖（第一阶段模块与 `@viz-js/viz` 从根目录解析）：

```sh
npm ci
```

然后进入本目录：

```sh
cd web/d
npm ci
npm run dev
```

- API：`http://127.0.0.1:5175`
- 演示页：`http://127.0.0.1:5174`（通过 Vite 的 `/api` 代理访问 API）

| 命令 | 说明 |
|---|---|
| `npm run dev` | 同时启动 API 和演示页 |
| `npm run dev:api` / `npm run dev:web` | 只启动 API / 只启动演示页 |
| `npm run check` | TypeScript 类型检查 |
| `npm test` | Vitest（服务端、客户端、Host、IR 面板、演示页） |
| `npm run build` | 构建演示页到 `dist/` |
| `npm run offline` | 独立离线回归；需要 5174、5175 端口空闲，缺少第一阶段构建时会先执行根目录 `npm run build` |

演示步骤：打开演示页 → 生成 → 编译 → 查看 TAC/CFG → 下载五份产物。把文法改成 `{` 后生成可以看到失败诊断；把源码改掉后旧结果会标记为过期，下载全部禁用。

## 接口

```ts
export { ir } from "./ir.tsx";          // Mount
export { createService } from "./service.ts"; // (baseUrl: string) => Service
```

- `ir(root, host)` 通过 `host.get()` / `host.subscribe()` 读取状态，卸载时清理 React 根；所有样式限定在 `.mcd-*` 类名下。
- `createService(baseUrl)` 向 `POST /api/generate`、`/api/scan`、`/api/compile` 发送 JSON，请求/响应类型见 [`docs/projects/contract.ts`](../../docs/projects/contract.ts)。业务失败返回 `Failure`，网络异常或非 `Failure` 的 HTTP 错误抛出异常，由宿主捕获。
- 服务端把协议错误（非法 JSON、缺字段、多余字段、请求体过大、未知接口、方法不对）返回 4xx，响应体同样是 `{ ok: false, diagnostics: [...] }`。

## 服务端约定

- 只监听 `127.0.0.1:5175`。默认请求体上限 1,000,000 字节；`Content-Type` 应为 JSON。
- 生成成功返回 `{ ok, generationId, conflicts }`，把两张表保存在内存；失败不会删除已有效的批次。未知批次返回 `Failure`。
- 编译把 `tokens.json`、`ast.json`、`tac.txt`、`ast.svg`、`cfg.svg` 写到 `mkdtemp` 创建的请求目录，读取后立即删除。`astSvg` / `cfgSvg` 渲染失败时为 `null`，对应 warning 说明原因，文本产物照常返回。
- 服务端不接受文件路径或输出目录字段，只接受 `lexer`、`grammar`、`generationId`、`source` 这些文本字段。

## 测试与自测记录

`npm test` 覆盖：服务端请求校验与临时目录、并发生成/编译、批次恢复、渲染失败、语法失败保留 Token；HTTP 客户端；演示 Host 的过期与乱序响应；`ir` 面板的五份下载与缺失项；演示页的生成、失败恢复、过期与样例切换。

`npm run offline` 的输出逐项打印 30 项检查，包括五份产物与 CLI 的逐字节比较。完整结果登记在 [`docs/projects/D.md`](../../docs/projects/D.md)。
