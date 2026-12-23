# mini-C Web 可视化工作台

`web/` 是根目录编译器的浏览器界面与本机服务层，用于编辑规则和源码、触发生成与编译，并查看 AST、Token、三地址代码和控制流图。

## 架构

```text
web/
├─ app/                         # 最终集成应用与本地预览服务
├─ shared/
│  ├─ contract.ts               # 前端、面板与服务共享的类型契约
│  └─ samples/                  # Web 自带的示例源码
└─ modules/
   ├─ file-lexer/               # 文件操作、词法规则与 Token 面板
   ├─ grammar-diagnostics/      # 文法、冲突与诊断面板
   ├─ workbench/                # 编辑器、状态机、槽位与 AST 结果页
   └─ compiler-service/         # 编译 API 客户端、服务端、TAC/CFG 与下载
```

依赖方向固定为：

```text
app
 ├─ file-lexer ─────────┐
 ├─ grammar-diagnostics ├─> shared/contract.ts
 ├─ workbench ──────────┤
 └─ compiler-service ───┘
                │
                └─> 根目录 src/（编译器内核）
```

各模块只通过公开入口 `src/index.ts` 被应用层组合。独立预览使用的 Host、服务和页面位于各自模块内，不进入共享契约。

## 模块职责

| 模块 | 公开接口 | 职责 |
|---|---|---|
| `@mini-c/web-file-lexer` | `files`、`lexer` | 文件导入与保存、样例切换、`lexer.json`、Token 表和定位 |
| `@mini-c/web-grammar-diagnostics` | `grammar`、`diagnostics` | 文法编辑、产生式与冲突展示、诊断跳转 |
| `@mini-c/web-workbench` | `start` | Monaco、操作栏、五槽挂载、请求状态机、AST JSON/SVG 与 Token 结果 |
| `@mini-c/web-compiler-service` | `ir`、`createService` | 本机编译 API、TAC/CFG 展示、五份产物下载 |
| `@mini-c/web-app` | 应用入口 | 组合真实面板与编译服务，提供可部署的集成界面 |

## 快速启动

Node.js 24 或更高版本。首次安装：

```powershell
cd <仓库根目录>
npm run web:install
npm run web
```

打开 <http://127.0.0.1:5180/>。`npm run web` 会先构建应用，再启动同进程的编译 API 与前端预览服务；`Ctrl+C` 可同时关闭。

## 开发与测试

每个模块保留自己的依赖、锁文件、类型检查、测试和构建脚本：

```powershell
cd web/modules/file-lexer
npm run check
npm test
npm run build
```

其他模块使用相同的脚本约定：

```powershell
cd web/modules/grammar-diagnostics
cd web/modules/workbench
cd web/modules/compiler-service
```

最终应用的端到端测试需要本机 Chrome，或通过 `CHROME_PATH` 指定 Chromium：

```powershell
cd <仓库根目录>
npm run web:test
```

## 状态与错误约定

- `generation` 表示当前有效的分析表批次；修改规则会清空批次。
- 修改源码或规则后，旧结果标记为 `stale`，不可继续导出。
- 请求进行中禁止重复提交；编辑或新请求会使旧响应失效。
- 失败响应清空旧产物；语法失败可保留完整 Token。
- SVG 通过隔离的图片资源加载；渲染失败时对应字段为 `null` 并附带警告。

## 离线运行

执行依赖安装后，React、Monaco、编辑器 worker、JSON worker、`@viz-js/viz` 及示例资源均由本仓库本地文件提供，不依赖 CDN。构建产物写入各自目录的 `dist/`，不纳入版本控制。
