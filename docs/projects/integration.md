# Web 工作台集成验收

基线为 main 的 `17d634d`。集成代码位于 [web/integration](../../web/integration)。本轮在 macOS、Node 26.15.0、npm 11.21.3 和 Chrome 159.0.8154.113 上完成机器验证。

## 复现

在根目录运行 `npm run web:install`。所有依赖缓存齐全时可用 `npm --offline run web:install`，本次已验证。运行 `npm run web` 构建并启动本地预览，打开 http://127.0.0.1:5180/ 。前端将 /api 请求转发到同进程的临时回环端口。Ctrl+C 关闭两端。重启后需要重新生成分析器。

运行 `npm run web:test` 会构建 CLI 和工作台，在 5181 端口启动独立测试实例。需要本机 Chrome，或设置 CHROME_PATH 指向 Chromium 可执行文件。浏览器拦截非本机请求，测试结束自动关服。每次的桌面及窄屏截图、下载文件和 CLI 对照文件保存在 web/integration/evidence/run-*。离线验证采用 npm 离线模式和浏览器请求限制，未关闭整台机器的网络。

## I01–I03 结果

- C 的 start 接入 A 的 files、lexer，B 的 grammar、diagnostics 和 D 的 ir、createService。验证了文件切换、编辑、键盘定位和页面卸载。
- 打开 hello 生成后扫描，得到 11 个 Token，包含唯一 EOF。将 read 的匹配文本改成 input 后重新生成，编译得到 Read 节点，恢复后 read 可用。
- 删除第 13 条，普通声明通过，初始化在第 1 行第 7 列的等号处失败。恢复后通过。引入未知符号生成失败，旧批次仍可编译。两种 EOF 错误保留 Token，非法字符和缺失符号都能点击跳转后直接修复。
- 编辑使下载失效，失败清除 AST 和 TAC。延迟旧编译响应，再编辑并扫描，旧响应没有替换新结果。390 像素窗口无页面横向溢出。
- sum.mc 的 tokens.json、ast.json、ast.svg、tac.txt、cfg.svg 与同次 CLI 输出逐字节一致，覆盖图节点、边和跳转。

[桌面截图](../evidence/web/sum.png) · [窄屏截图](../evidence/web/narrow.png) · [测试脚本](../../web/integration/test.ts)

## I04 自动检查

根目录 npm run check、npm test（22 项）、npm run demo 通过。四组目录各自执行 npm run check、npm test 和 npm run build 通过。Vite 提示 Monaco 与 JSON 语言支持的本地分块较大，构建成功。

| 模块 | 测试通过数 | 附加验证 |
|---|---:|---|
| A | 25 | 真实 Token 键盘定位和规则恢复 |
| B | 3 | npm run browser 通过 |
| C | 24 | PW_CHANNEL=chrome npm run test:e2e，6 项通过 |
| D | 40 | npm run offline，30 项通过 |

C 原浏览器用例依赖 Monaco 内部 textarea 获得焦点，在 Chrome 中失败。改为点击诊断后直接输入 1，并断言编译出的 AST 含对应数字，复测通过。

## I04 成员交叉复核

请各复核人补充实际账号、被审提交、意见和复测结果。自动测试不能代替个人评审。

| 模块 | 复核人 | 核对重点 | 记录 |
|---|---|---|---|
| A | B | 导入、未保存保护、Token 定位 | 待复核 |
| B | C | 产生式定位、EOF 与批次保护 | 待复核 |
| C | D | 编辑器、快捷键及过期响应 | 通过（D，`wuche-2453198`，2026-12-23）；见下方 D 复核 C |
| D | A | 服务、图和导出一致性 | 待复核 |

### D 复核 C（2026-12-23）

- 复核人：D，GitHub `wuche-2453198`（本地提交身份 wuchei）。
- 被审提交：`6cf1904`（web/c 实现与自测）、`dcefdfe`（集成期对 web/c 的改动）。
- 核对重点：编辑器、快捷键及过期响应。
- 复测：`cd web/c && npm run check` 通过；`npm test`（5 个文件、24 项）通过；`npm run build` 通过；`PW_CHANNEL=chrome npm run test:e2e`（6 项）通过；根目录 `npm run web:test` 通过。环境：macOS、Node 26.3.0、Chrome 158.0.8127.110。
- 编辑器：三个 Monaco 模型（source 用 mini-c，两份规则用 json），本地 worker；加载失败有提示和重新加载按钮；卸载时 dispose。模型与 Host 的 files 双向同步，`syncFiles` 对相同文本不重设，避免打断输入。通过。
- 快捷键与定位：点击诊断走 `host.focus → EditorView.target → EditorPane effect → adapter.focus`；`Alt+1/2/3` 切文件、`Ctrl/Cmd+Enter` 编译、`Ctrl/Cmd+Shift+G` 生成、`Ctrl/Cmd+Shift+S` 扫描；页签支持方向键。通过。
- 过期响应：`host.edit` 递增 version 并作废 latestRequest，旧响应返回时直接丢弃；失败清空 result、保留完整 tokens；生成失败保留原 generation；规则改动清空 generation；stale 时下载禁用（由 D 的 ir 面板执行）。通过。
- 原 e2e 焦点断言（要求 `.monaco-editor textarea` 是 activeElement）在 Chrome 的 EditContext 下失效；集成提交已改为点击诊断后直接输入 `1` 并断言 AST 含对应数字，复测 6 项通过。
- 非阻塞建议：macOS 下 Option+1 的真实键盘事件 `event.key` 可能不是 `1`，而快捷键判断用的是 `event.key`；现有 Playwright 的 `Alt+1` 是合成事件，覆盖不到键盘布局。可考虑改用 `event.code`。另外 `start` 的可选第 4 个参数 `integrated` 不在 v1 `Start` 类型里，属集成期适配，建议在接口说明中注明。
- 复核后追加（2026-12-23）：选中 AST JSON 或 Tokens 时，结果页签条被压成一条缝。原因是 `.mc-result-tabs` 在 flex 列里会被大体积结果内容压缩。修复：`web/c/src/styles.css` 给 `.mc-editor-tabs, .mc-result-tabs` 加 `flex: 0 0 auto`；`web/c/e2e/workbench.spec.ts` 和 `web/integration/test.ts` 增加页签高度断言。复测 C 的 e2e 6 项和 `npm run web:test` 通过，三种页签来回切换时页签条高度均为 41px。
- 结论：**通过，无阻塞问题**（含复核后追加修复的页签压缩问题）；上述两条为可选改进。
