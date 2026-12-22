# C · 工作台与 AST

第二阶段 C 组的独立前端模块。它在 `web/c/` 内提供可替换的五槽工作台、本地 Monaco 编辑器、请求状态机、位置诊断跳转和 AST JSON/SVG 结果页签。

正式入口只有 [`src/index.ts`](src/index.ts) 的 `start(root, service, slots)`；`src/demo.tsx` 与 `src/demo-service.ts` 仅用于独立演示，不进入正式的 `start` 接口。

## 环境与启动

要求 Node.js 24 或更新版本。首次使用先在仓库根目录安装第一阶段依赖，再安装本组依赖：

```powershell
cd <仓库根目录>
npm ci
cd web/c
npm ci
npm run dev
```

开发服务器只监听 `127.0.0.1:5173`。打开终端显示的地址即可使用默认 `sum.mc` 示例。

## 独立演示

页面顶部“响应模式”仅属于演示宿主：

- **成功**：直接调用本地 Service，从真实规则生成分析表，扫描、解析并渲染 AST。
- **失败**：服务返回可展示的 `Failure`，用于检查诊断区与定位。
- **延迟响应（650ms）**：真实响应延迟返回，用于观察忙碌、禁用重复提交和过期响应。
- **乱序响应**：连续分析请求按不同延迟返回，只允许当前输入的最新响应写入结果。

标准操作步骤：

1. 点击“生成”，确认状态由“未生成”变为“已生成 · 待分析”，此时“扫描”和“编译”才可用。
2. 点击“编译”，右侧出现 `AST JSON`、`AST SVG`、`Tokens` 三个页签。SVG 经 `blob:` 图片资源加载，不直接把 SVG 注入页面 DOM。
3. 在 Monaco 中修改源码。旧结果保留并标记“已过期”；再次编译成功后恢复“成功”。
4. 选择“语法错误 · 缺表达式”并编译，旧 AST 产物会被清除，失败详情仍显示完整 Token（含唯一 `EOF`）。点击诊断可切换到 `source` 并定位行列。
5. 切换到 `lexer.json` 或 `grammar.json` 修改任意内容后，原生成批次失效，“扫描”和“编译”被禁用，必须重新“生成”。
6. 使用“比较运算符”样例可查看 `<`、`>`、`<=`、`>=`、`==`、`!=` 的 AST；选择“空程序”得到 `statements: []`。

键盘操作：

- `Alt+1` / `Alt+2` / `Alt+3`：切换 `source`、`lexer.json`、`grammar.json`。
- 编辑器页签和结果页签获得焦点后，用左右方向键、`Home`、`End` 切换。
- `Ctrl/Cmd+Shift+G`：生成；`Ctrl/Cmd+Shift+S`：扫描；`Ctrl/Cmd+Enter`：编译。

## 模块结构

| 文件 | 职责 |
|---|---|
| `src/index.ts` | 正式具名入口 `start`，初始化默认规则和 `sum.mc` |
| `src/host.ts` | 状态快照、订阅、编辑失效、请求序号、过期/乱序响应保护和定位事件 |
| `src/local-service.ts` | 浏览器内本地 Service，只读复用第一阶段词法、SLR、AST 与 TAC/CFG 源码 |
| `src/monaco-runtime.ts` | 本地 Monaco、mini-C Monarch 高亮和本地 editor/JSON worker |
| `src/workbench.tsx` | 操作栏、五槽挂载、Monaco 页签、诊断和结果页签 |
| `src/placeholders.tsx` | 五个可替换的交互占位面板 |
| `src/demo.tsx` / `src/demo-service.ts` | 独立演示入口和成功/失败/延迟/乱序响应包装器 |

`Slots` 严格使用 `docs/projects/contract.ts` 的五个挂载点。`start` 卸载时调用每个挂载函数返回的清理函数；每个占位面板自行通过 `host.get()` 首次读取、`host.subscribe()` 订阅并在清理时退订。代码不引用 A、B、D 的开发目录或进程。

## 验证

```powershell
npm run check
npm test
npm run build
npm run test:e2e -- --list
```

单元与组件测试覆盖 Host 状态机、本地 Service、Monaco 加载失败分支、五个占位槽的挂载/退订、AST JSON/SVG、渲染警告、失败 Token、规则重新生成、键盘切换及 24 项断言分组。

真实浏览器回归由 `e2e/workbench.spec.ts` 提供，覆盖真实 Monaco 输入、真实本地编译与 Graphviz SVG、错误定位和修复、窄至 390px 的窗口、键盘切换、Monaco 分块加载失败，以及延迟/乱序响应：

```powershell
# Windows 且已安装 Edge 时默认使用本机 Edge
npm run test:e2e

# 其他平台先安装 Playwright Chromium，或指定已有浏览器通道
npx playwright install chromium
npm run test:e2e

# 例如使用本机 Chrome
$env:PW_CHANNEL = "chrome"
npm run test:e2e
```

`npm run test:e2e` 会自动启动 `127.0.0.1:5173` 的开发服务器。测试期间应关闭其他三组进程。

## 离线说明

执行 `npm ci` 后，React、Monaco、编辑器/JSON worker、mini-C 高亮和 `@viz-js/viz` 都由 Vite 从本组依赖打包；构建产物没有 CDN 或外部字体地址。Monaco 通过动态本地分块加载，分块失败时编辑器区域显示可重试错误，规则生成与 AST 结果区仍可使用。
