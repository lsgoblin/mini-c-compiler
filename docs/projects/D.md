# D · 编译服务与产物

[总览与运行命令](README.md) · [接口](contract.ts) · 独占 web/d/，导出 ir、createService。使用第一阶段编译器和本组演示页。

- [x] **W04 独立服务与客户端**　搭建本组工程，一条开发命令启动本机 API 和演示页。实现 v1 客户端、本地 Host、规则和源码输入框。自备请求数据，测试生成、扫描、编译的成功与失败响应。
- [x] **W08 真实编译**　调用第一阶段模块，隔离请求目录，校验批次，失败清理临时文件。仅监听本机，限制请求大小，拒绝客户端指定服务器文件路径。覆盖并发生成、无效批次、生成失败后旧批次仍可用及恢复。
- [x] **W12 TAC、CFG 与导出**　展示三地址代码和 CFG，提供五份产物下载。验证 sum.mc 回边、真假分支及空程序。渲染失败保留文本并提示缺失项，过期结果禁止导出。
- [x] **W16 独立离线回归**　仅启动本组服务和演示页，断网完成生成、扫描、编译、下载和停止。对照 CLI 核验五份产物，验证异常请求、语法失败和临时目录清理。统一启动及发布复核归 I02、I04。

## 自测记录

实现提交：`253a59e`（`feat(web-d): implement compile service, TAC/CFG panel and offline regression`），独立目录 `web/d/`。实现不引用 A、B、C 的开发目录、进程或样例，只读复用第一阶段 `src/`、`rules/` 与样例。

| 任务 | 自测命令 | 结果 | 演示步骤 |
|---|---|---|---|
| W04 | `npm run check`、`npm test -- tests/server.test.ts tests/service.test.ts tests/host.test.ts tests/demo.test.tsx` | 通过；`npm run dev` 同时启动 5175 API 与 5174 演示页；`createService` 的生成、扫描、编译成功与 Failure 响应均覆盖；本地 Host 区分未生成、忙碌、成功、失败与过期，乱序响应只接受最新请求；演示页的生成、失败恢复、过期和样例切换通过 | 在根目录 `npm ci`，进入 `web/d` 执行 `npm ci`、`npm run dev`，打开 `http://127.0.0.1:5174/`。点“生成”→“编译”查看 TAC/CFG 并下载；把文法改为 `{` 后生成，查看失败诊断与禁用的扫描/编译；恢复默认规则后重新生成 |
| W08 | `npm test -- tests/server.test.ts` | 通过；服务端直接调用第一阶段模块；每次编译用独立临时目录写入产物并在成功、语法失败和渲染失败后清理；5 个并发生成各有批次、3 个并发编译目录互不相同；无效批次返回 Failure；生成失败后旧批次仍可扫描；只监听 `127.0.0.1`，1 MB 请求体上限，非法 JSON 400、未知接口 404、非 POST 405、超限 413，多余字段（含 `outDir` 等路径）400 | 在演示页把文法改坏后生成，看到失败诊断；把规则改回并重新生成。用 `curl` 或 `npm run offline` 复验异常请求与临时目录清理 |
| W12 | `npm test -- tests/ir.test.tsx tests/server.test.ts tests/demo.test.tsx` | 通过；sum.mc 的 TAC 与 `tests/fixtures/sum.tac` 一致，CFG 有 B4→B1 jump 回边、B1→B2 true / B1→B5 false 边；if 的 true/false/jump/next 边和空程序的 ENTRY→EXIT 均断言；SVG 渲染失败时对应字段为 null 并带 warnings，文本仍可下载；stale 后五个下载全部禁用 | 编译 sum.mc 查看 TAC、CFG，下载五份产物；点 hello.mc 与空程序复测；修改源码后“结果已过期”出现且下载禁用，重新编译后恢复 |
| W16 | `npm run offline`（另用失效代理模拟断网运行通过） | 通过；仅启动本组 API 与演示页，生成、扫描、编译、下载、停止全流程 30 项检查通过；下载的五份产物与第一阶段 CLI 输出逐字节一致；异常请求、语法失败保留完整 Token、诊断定位、临时目录清理通过；SIGTERM 后 dev 进程退出码 0，端口不再响应 | 保证 5174、5175 空闲，在 `web/d` 执行 `npm run offline`；脚本自动启动本组服务、对照 CLI、发异常请求并停止服务，失败时保留工作目录与日志 |

全量验证：`npm run check`、`npm test`（5 个测试文件、40 项测试）、`npm run build`、`npm run offline`（30 项检查）均通过。独立验收不需要 A/B/C 的进程或目录。集成期由 A 复核；[统一启动与联调](integration.md)通过，发布复核待成员登记。

初版由 AI 编程助手辅助实现，D 成员需逐行理解并复核；GenAI 使用情况按课程要求补充到[协作记录](../协作记录.md)。
