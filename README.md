# 基于 SLR(1) 分析的 mini-C 编译器生成器与三地址代码可视化系统

一个使用 TypeScript、Node.js 和 Viz.js 实现的规则驱动 mini-C 编译器生成器与 Web 可视化工作台。

[系统设计](DESIGN.md) · [Web 工作台架构](web/README.md)

## Web 工作台

需要 Node.js 24 或更高版本。首次运行在仓库根目录安装各工作区依赖：

```sh
npm run web:install
npm run web
```

打开 <http://127.0.0.1:5180/>，点击「生成」和「编译」。默认加载 `sum.mc`，可在结果区查看 AST、TAC、CFG 并下载五份产物。按 `Ctrl+C` 同时停止页面服务。后续启动只需运行 `npm run web`。

安装 Chrome 后可运行浏览器端到端测试：

```sh
npm run web:test
```

Web 代码按领域拆分为独立模块，具体目录、接口与测试命令见 [web/README.md](web/README.md)。

## 开发环境

使用 Node.js 24 或以上版本和 npm。在仓库根目录执行以下命令。

```sh
npm ci
npm run check
npm test
```

`npm test` 会先构建再运行编译器测试。

## 一键演练

安装依赖后运行 `npm run demo`。程序会自动构建，在 `out/show-*` 新目录演示生成、规则变更、编译和错误诊断。

## 运行参考版

构建后在仓库根目录执行。输出目录须不存在或为空，重复运行换用新目录。

```sh
node build/src/cli.js generate --lexer rules/lexer.json --grammar rules/grammar.json --out generated/demo
node generated/demo/analyze.mjs scan --source web/shared/samples/sum.mc --out out/tokens
node generated/demo/analyze.mjs compile --source web/shared/samples/sum.mc --out out/demo
```

编译结果为 tokens.json、ast.json、ast.svg、tac.txt 和 cfg.svg。生成目录可脱离 build 和 rules，绘图时仍需能解析 @viz-js/viz。支持附录语义动作与非终结符，规则变更需满足动作参数约束。退出码 0 表示成功，1 表示源程序错误，2 表示参数、规则或表错误，3 表示文件或渲染错误。

[程序设计参考](docs/程序设计参考.pdf) · [项目演示](docs/答辩演示.pptx)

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
| `tests/` | 编译器测试与固定样例 |
| `web/` | 模块化 Web 可视化工作台与本机编译服务 |
| `web/shared/samples/` | Web 与演示共用的 mini-C 示例 |
| `docs/` | 设计参考与演示材料 |
