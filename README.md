# 基于 SLR(1) 分析的 mini-C 编译器生成器与三地址代码可视化系统

编译原理期末项目（2026），已选定方案二。已确定 TypeScript + Node.js + Viz.js，当前可验证工具链，编译器尚未实现。

[项目规格说明书（v0.2 评审稿）](SPEC.md) · [系统设计](DESIGN.md) · [开发任务](TASKS.md) · [验收清单](SPEC.md#5-验收清单)

## 开发环境

使用 Node.js 24 或以上版本和 npm。在仓库根目录执行以下命令。

```sh
npm ci
npm run check
npm test
```

`npm test` 会先构建再运行测试。目前仅包含两项绘图工具链测试。[技术选型与模块边界](docs/技术选型.md)说明了依赖、离线演示条件和后续目录规划。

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
