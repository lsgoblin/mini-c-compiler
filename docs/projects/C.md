# C · 工作台与 AST

[总览与运行命令](README.md) · [接口](contract.ts) · 独占 web/c/，导出 start。独立开发期只挂载本组占位面板。

- [x] **W03 独立工作台**　搭建本组工程，实现 Host、五个可替换挂载点和本地 Service。提供可触发编辑、定位和请求的占位面板，预置成功、失败、延迟响应。验证挂载和卸载。
- [x] **W07 编辑器与操作栏**　本地加载 Monaco，支持源码和规则切换、行列定位、生成、扫描和编译。区分未生成、忙碌、成功、失败与过期，阻止重复提交和过期响应，验证修改规则后必须重新生成。
- [x] **W11 AST 与结果页签**　用第一阶段样例展示 AST JSON 与 SVG。支持空程序、比较运算符及渲染失败。图片通过隔离的图片资源加载。语法失败清除旧产物并保留失败响应中的 Token。
- [x] **W15 独立浏览器回归**　通过本地 Service 和占位面板验证打开示例、编辑、编译、错误定位、修正和结果更新。测试窄窗口、键盘切换、加载失败及乱序请求，提供可复现浏览器测试。真实面板接入归 I01，完整导出归 I03。

## 自测记录

实现提交：`6eb4846`（`feat(web-c): implement workbench and AST views`），独立目录 `web/c/`。实现不引用 A、B、D 的开发目录、进程或样例；本地 Service 只读复用第一阶段 `src/` 与 `rules/`。

| 任务 | 自测命令 | 结果 | 演示步骤 |
|---|---|---|---|
| W03 | `npm run check`、`npm run build`、`npm test -- tests/host.test.ts tests/demo-service.test.ts tests/placeholders.test.tsx tests/workbench.test.tsx` | 通过；Host 订阅与失效、成功/失败/延迟/乱序替身、五个占位面板的挂载、编辑、定位、请求、卸载均通过 | 在根目录与 `web/c/` 分别执行 `npm ci`；进入 `web/c` 执行 `npm run dev`，打开 `http://127.0.0.1:5173/`。确认五个占位面板可见，用顶部“响应模式”切换成功、失败、延迟、乱序，并在操作栏触发生成、扫描、编译 |
| W07 | `npm run check`、`npm run build`、`npm test -- tests/host.test.ts tests/workbench.test.tsx` | 通过；Monaco 编辑器与 JSON worker 本地打包成功，源码/规则切换、诊断定位、生成/扫描/编译状态、忙碌禁重、改规则清空批次、过期标记、旧响应丢弃与乱序只取最新均通过 | 点击“生成”后执行“扫描/编译”；在“词法规则”中点击“切换 read / input”，确认状态过期且扫描/编译禁用，重新生成后恢复；选择“延迟响应”后连续点击编译，确认只提交一次；加载失败由组件测试和 Playwright 脚本覆盖 |
| W11 | `npm test -- tests/local-service.test.ts tests/workbench.test.tsx` | 通过；第一阶段 `sum.mc`/`hello.mc` 规则、空程序、六种比较运算、AST JSON、Graphviz SVG、隔离图片元素、`astSvg: null` 警告、语法失败清理旧 AST 并保留完整 Token 均通过；生产构建将 Graphviz WASM 打入本组 `viz` 分块 | 打开默认 `sum.mc`，生成并编译，依次查看 `AST JSON`、`AST SVG`、`Tokens`；切换“空程序”“比较运算符”“语法错误 · 缺表达式”并编译，观察空 `statements`、比较运算符 `Binary` 节点、语法失败后的失败 Token 与可点击诊断 |
| W15 | `npm run check`、`npm run test:e2e -- --list`、`npm test` | 自动检查通过；`npm test` 为 5 个测试文件、24 项测试通过；Playwright 发现 6 项浏览器用例，覆盖真实 Monaco 输入、真实本地 Service/Graphviz、错误定位修复、390px 窄窗口、键盘切换、Monaco 分块失败、失败/延迟/乱序响应。当前自动化代理环境禁止启动浏览器子进程（`spawn EPERM`），真实浏览器执行需在普通终端运行 `npm run test:e2e` | 在普通终端进入 `web/c`，Windows 已安装 Edge 时直接运行 `npm run test:e2e`；其他环境执行 `npx playwright install chromium` 后运行。也可手动缩窄窗口至约 390px，并用 `Alt+1/2/3`、页签方向键、`Ctrl/Cmd+Enter` 操作 |

全量本地验证：`npm run check`、`npm test`（24/24）、`npm run build`、`npm run test:e2e -- --list`（6 条用例）均通过；构建产物没有外部 CDN 请求。集成期由 D 复核；真实 A/B/D 面板接入归 I01，完整导出归 I03。
