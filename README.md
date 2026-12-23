# 基于 SLR(1) 分析的 mini-C 编译器生成器与三地址代码可视化系统

编译原理期末项目（2026），已选定方案二。已确定 TypeScript + Node.js + Viz.js，本分支为 Codex 生成的学习参考版。课程要求团队自主实现核心算法，禁止直接提交模型生成的代码。

[项目规格说明书（v0.2 评审稿）](SPEC.md) · [系统设计](DESIGN.md) · [开发任务](TASKS.md) · [验收清单](SPEC.md#5-验收清单)

## 统一 Web 工作台

使用 Node.js 24 或更高版本。在仓库根目录运行以下命令，首次安装会按六份锁文件重建依赖。

```sh
npm run web:install
npm run web
```

打开 [本机工作台](http://127.0.0.1:5180/)，点击「生成」和「编译」。默认加载 sum.mc，在「代码与导出」查看 TAC、CFG 并下载五份产物。按 Ctrl+C 同时停止页面和服务。之后只需运行 `npm run web`。安装 Chrome 后可运行 `npm run web:test`，详见[集成验收记录](docs/projects/integration.md)。

## 开发环境

使用 Node.js 24 或以上版本和 npm。在仓库根目录执行以下命令。

```sh
npm ci
npm run check
npm test
```

`npm test` 会先构建再运行测试。22 项测试包含全部 15 项规格验收。[技术选型与模块边界](docs/技术选型.md)说明了依赖、离线演示条件和后续目录规划。

## 一键演练

安装依赖后运行 `npm run demo`。程序会自动构建，在 out/show-* 新目录生成示例、修改规则副本并核验预期错误。已有生成目录需重新运行 generate 才能使用新版表校验。

## 运行参考版

构建后在仓库根目录执行。输出目录须不存在或为空，重复运行换用新目录。

```sh
node build/src/cli.js generate --lexer rules/lexer.json --grammar rules/grammar.json --out generated/demo
node generated/demo/analyze.mjs scan --source examples/sum.mc --out out/tokens
node generated/demo/analyze.mjs compile --source examples/sum.mc --out out/demo
```

编译结果为 tokens.json、ast.json、ast.svg、tac.txt 和 cfg.svg。生成目录可脱离 build 和 rules，绘图时仍需能解析 @viz-js/viz。支持附录语义动作与非终结符，规则变更需满足动作参数约束。退出码 0 表示成功，1 表示源程序错误，2 表示参数、规则或表错误，3 表示文件或渲染错误。

[测试报告](docs/测试报告.md) · [演示流程](docs/演示.md) · [程序设计参考](docs/程序设计参考.pdf) · [答辩演示](docs/答辩演示.pptx)

## 设计目标

1. 从词法规则生成扫描器，依次完成 Thompson 构造、子集构造和 DFA 最小化。
2. 从文法生成 SLR 分析表，记录冲突并对悬空 `else` 采用移进策略，让它匹配最近的未配对 `if`。
3. 分析 mini-C 源程序，保存 Token 序列和可视化 AST，报告词法、语法错误及其位置。
4. 从 AST 生成三地址代码，展示指令和分支跳转关系。

## 目录

| 路径 | 用途 |
| --- | --- |
| `rules/` | 词法规则与上下文无关文法 |
| `src/lexer/` | 词法分析器生成器 |
| `src/parser/` | 语法分析器生成器 |
| `src/ast/` | AST 构造及可视化 |
| `src/ir/` | 三地址代码生成及可视化 |
| [examples/](examples/sum.mc) | 答辩示例 |
| [tests/](tests/README.md) | 验收用例 |
| [docs/](docs/协作记录.md) | 开发过程与 GenAI 使用记录 |

选型依据见[选题评估](选题评估.md)。课程任务书 PDF 保留在本地。
