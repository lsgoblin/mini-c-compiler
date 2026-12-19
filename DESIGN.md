# mini-C 编译器生成器系统设计

**v0.1 · 2026-12-19 · 设计评审稿**　依据 [SPEC v0.2](SPEC.md) 和[技术选型](docs/技术选型.md)。本文描述目标结构，类型声明用于讨论接口。核心算法由团队自主实现。

## 1. 一次生成，多次编译

生成阶段把规则转换成数据表。运行阶段只读取生成物和源文件。用同一份生成物连续编译不同程序时，状态栈、临时量、标签和诊断均按次创建。

```mermaid
flowchart TB
  subgraph G["生成阶段"]
    L["lexer.json"] --> A["词法生成器"]
    A --> S["scanner.json"]
    A -->|可见 Token 类别| B["SLR 构表器"]
    P["grammar.json"] --> B
    B --> T["parser.json"]
    B --> F["conflicts.json"]
  end
  subgraph R["分析器运行阶段"]
    X["源程序"] --> D["DFA 扫描"]
    D -->|Token 序列| Y["移进与归约"]
    Y -->|产生式与右部值| H["AST 动作"]
    H -->|语义值| Y
    Y -->|接受 Program| I["三地址指令"]
    I --> C["基本块与控制流边"]
    Y -->|接受 Program| V["AST 图"]
    C --> W["CFG 图"]
  end
  S --> D
  T --> Y
```

### 生成目录与依赖

| 生成物 | 用途 |
| --- | --- |
| analyze.mjs | 以入口自身的 URL 定位表和运行模块。用户给出的源文件与输出路径相对调用目录解析 |
| runtime/ | 保留编译后的相对目录结构，包含运行入口、扫描、分析、归约、IR、绘图和共享模块及声明 ESM 的 package.json |
| scanner.json、parser.json | 同一代的可加载分析表 |
| conflicts.json | 供答辩查看的冲突记录，运行时无需重新裁决 |

生成器从构建目录按运行模块清单复制文件。运行模块不得导入生成器、原始规则或测试文件。清单必须含所有相对导入的依赖。图形依赖在绘图时加载，沿用项目 node_modules。若把生成目录移到项目之外，需在其可解析路径安装同版本 Viz.js。

**隔离验证**采用临时项目，只复制生成目录并提供已安装的绘图依赖。从另一个工作目录启动新进程执行 scan、compile，确认没有规则目录和 build/ 也能产出结果。当前设计共用一个入口，教师若要求两个独立程序，可拆分入口并复用运行模块。

## 2. 模块接口

下列声明描述内存中的交接形式。外部 JSON 从 unknown 开始校验。核心函数只接收数据，由 CLI 负责文件、标准流与退出码。共享类型放在 src/shared，依赖方向由各模块指向 shared。语法模块通过回调调用 AST 动作，绘图模块只读树和控制流图。

### 2.1 A、B 共享的规则与表

```ts
type Pos = readonly [line: number, column: number]
type Span = { start: Pos, end: Pos }
type Token = Span & { kind: string, lexeme: string }
type Header = { schemaVersion: 1, generationId: string }
type Rule = { kind: string, pattern: string, skip?: boolean }
type State = {
  edges: [lo: number, hi: number, target: number][]
  accept: null | { rule: number, kind: string, skip: boolean }
}
type Scanner = Header & { initial: number, states: State[] }
type Production = { id: number, lhs: string, rhs: string[], action: string }
type Grammar = { start: string, productions: Production[] }
type Action = { kind: "shift", to: number }
            | { kind: "reduce", id: number } | { kind: "accept" }
type Row = { action: Record<string, Action>, goto: Record<string, number> }
type Parser = Header & Grammar & { rows: Row[] }
type Conflict = { state: number, lookahead: string, candidates: Action[],
                  chosen: Action | null, reason: string }
declare function buildScanner(rules: Rule[], header: Header): Scanner
declare function buildParser(g: Grammar, terminals: string[], header: Header):
  { table: Parser, conflicts: Conflict[] }
declare function scan(table: Scanner, source: string): Token[]
```

- 状态、行和词法规则索引从 0 开始。DFA 转移为按起点递增、互不重叠的 Unicode 码点闭区间。缺边表示停止试读。语法初态为第 0 行，缺少 ACTION 表项表示语法错误。只查询自有键。
- 生成器两侧共享一次生成的 UUID。生成入口还记录两张表各自的 SHA-256 摘要。加载 JSON 后按原键顺序重新序列化再核对，可发现表项丢失和合法范围内的错误目标。改动规则后重新生成整套目录。运行前检查版本、批次、初态、目标状态范围、归约编号、动作形状和终结符。编号 0 仅在构表时增广，接受只允许发生在 EOF。scan 也先检查表对的完整性。
- A 将所有非跳过类别交给 B。EOF 由运行器追加，禁止词法规则占用。文法终结符必须在可见类别中，允许部分词法类别未被文法引用。

### 2.2 B、C、D 共享的语义值

```ts
type Op = "+" | "-" | "*" | "/" | "<" | ">" | "<=" | ">=" | "==" | "!="
type Expr = Span & (
  { kind: "Identifier", name: string } | { kind: "Number", lexeme: string }
  | { kind: "Binary", op: Op, left: Expr, right: Expr })
type Stmt = Span & (
  { kind: "VarDecl", name: string, value: Expr | null }
  | { kind: "Assign", name: string, value: Expr }
  | { kind: "Block", statements: Stmt[] }
  | { kind: "If", condition: Expr, thenBranch: Stmt, elseBranch: Stmt | null }
  | { kind: "While", condition: Expr, body: Stmt }
  | { kind: "Read", name: string } | { kind: "Write", value: Expr })
type Program = Span & { kind: "Program", statements: Stmt[] }
type Value = Token | Expr | Stmt | Stmt[] | Program
type Reduce = (rule: Production, rhs: readonly Value[], span: Span) => Value
declare function parse(table: Parser, tokens: Token[], reduce: Reduce): Program
```

右部值包含标点 Token，顺序与文法一致。动作先按产生式形状校验各位置，避免把 Token 的 kind 当作节点标签。符号范围独立保存在栈中，按首尾符号计算。空归约用向前看符号起点。非空 Program 取首末语句范围，空 Program 取 EOF。group 返回内层表达式，栈中保留括号范围供外层使用。

### 2.3 D 与绘图模块

```ts
type Instr =
  | { kind: "decl" | "read", name: string }
  | { kind: "write", value: string }
  | { kind: "copy", dest: string, value: string }
  | { kind: "binary", dest: string, op: Op, left: string, right: string }
  | { kind: "label" | "goto", label: string }
  | { kind: "ifFalse", value: string, label: string }
type CFG = {
  blocks: { id: string, instructions: Instr[] }[]
  edges: { from: string, to: string, role: "true" | "false" | "next" | "jump" }[]
}
declare function lower(root: Program): Instr[]
declare function formatTac(code: Instr[]): string
declare function buildCFG(code: Instr[]): CFG
declare function astDot(root: Program): string
declare function cfgDot(graph: CFG): string
declare function renderSvg(dot: string): Promise<string>
```

tac.txt 和 CFG 共用同一条指令序列。操作数按原文保留整数和变量，临时量以 %t 起始，跳转目标使用独立标签字段。CFG 包含空的 ENTRY 和 EXIT 块。指令文本用 LF 换行，非空文件末尾保留一次换行。

## 3. 算法与关键约束

### A · 词法生成和扫描

1. 校验规则并按选择、连接、后缀闭包从低到高解析优先级。字符类、分组和转义形成基本单元。拒绝空串规则、未闭合分组和逆序区间。
2. 用 Thompson 构造连接各规则的 NFA，在统一起点通过 ε 边分发。接受点保留规则下标。子集法按 ε 闭包后的状态集合去重，多个接受点选择下标最小者。
3. 最小化时先按接受规则拆分，非接受态独立成组。按各字符区间的目标分组反复细分直至稳定。用隐式死状态表示缺边，导出时省略死状态转移。
4. 扫描时保留最后一次接受的位置和规则。试读失败回到该位置后提交词素。若无接受点，报告本轮起始位置。跳过空白也更新位置，CRLF 算一次换行。试读回退不得重复累计列号。

检查点为 ifx 整体匹配 IDENT，if 同长度时优先关键字，单独的 ! 不能被当作 !=。

### B · SLR 构表和运行

- 计算 nullable、FIRST 和 FOLLOW 至集合不再变化。开始符号的 FOLLOW 包含 EOF。增广后以项目「产生式编号、点位置」排序组成状态键。按符号顺序广度优先展开 closure 和 goto。
- 终结符转移形成移进，非终结符转移填 GOTO。已完成项目只对左部 FOLLOW 集填归约，完成增广项目时在 EOF 接受。先收集并去重候选项，再处理冲突。
- 仅在候选恰为短 if 归约与对应长 if 的 else 移进时选择移进，同时检查项目形状和向前看符号。其他冲突携带状态及候选项报错，禁止发布。77 个项目集和 1 处冲突仅用于标准规则回归对照。
- 每次动作结束后状态栈比语义栈多一项。移进消耗一个 Token，归约保留向前看符号，按右部长度取值并查询弹栈后状态的 GOTO。ε 归约不弹栈。接受时检查根为唯一 Program。遇缺项报告实际 Token 和当前行可用终结符。

### C · 归约动作与 AST 图

动作表以 [SPEC 第 4 节](SPEC.md#4-模块交接) 为准。构表前校验动作名、长度和参数角色，运行时按动作名分派。下表按 **0 起始下标** 描述容易混淆的取值。

| 动作 | 取值及结果 |
| --- | --- |
| emptyList、prepend、program | 空列表；第 0 项语句接第 1 项列表；最终列表封装为 Program |
| decl、initDecl、assign | 声明名称取 1，初始化取 3 或 null。赋值名称取 0，值取 2 |
| if、ifElse、while | 条件取 2，主体取 4，带 else 时备选分支取 6 |
| read、write、block | read 取 2 的词素，write 取 2 的表达式，块取 1 的列表 |
| binary、group | 左项 0、运算符 1、右项 2。括号取 1 |

树图按前序分配 n0、n1 等 ID。相同名称的变量出现两次仍有两个节点。标注左右操作数、条件、主体和分支角色。显示文本转义反斜杠、双引号和换行，使用普通 DOT 字符串标签。

### D · 指令与控制流

表达式按左、右、根顺序生成临时量。条件为假时跳往备选分支或出口。有 else 时在真分支末尾跳过备选分支。while 的条件求值指令放在循环头标签之后。进入控制语句时先预留自身标签，再处理嵌套语句。

以 [sum.mc](examples/sum.mc) 为例，以下是手工推导的预期结果。循环预留 L1、L2，内部 if 使用 L3。

```text
decl n
decl sum
sum = 0
read n
L1:
%t1 = n > 0
ifFalse %t1 goto L2
%t2 = n > 2
ifFalse %t2 goto L3
%t3 = sum + n
sum = %t3
L3:
%t4 = n - 1
n = %t4
goto L1
L2:
write sum
```

以第一条指令、跳转目标及跳转后的下一条指令为块首。按源顺序编号，校验标签唯一且所有引用有目标。空程序只连 ENTRY 到 EXIT。

| 块 | 末尾行为 | 后继 |
| --- | --- | --- |
| B0 | 读入 n | 顺序至 B1 |
| B1（L1） | 判断 n > 0 | 真至 B2，假至 B5 |
| B2 | 判断 n > 2 | 真至 B3，假至 B4 |
| B3 | 累加 | 顺序至 B4 |
| B4（L3） | 递减并回跳 | 跳至 B1 |
| B5（L2） | 输出 sum | 顺序至 EXIT |

输入 5 时，累加路径只在 n 为 5、4、3 时经过 B3。其余正数也必须经过 B4，否则循环无法结束。手算输出为 12。

## 4. 失败处理与输出

CLI 先检查参数和目录，再加载规则或生成物。错误统一写入 stderr 的单行 JSON，含 stage、file、start、message。没有源位置时 start 为 null。成功时 stdout 列出产物路径。不得清空用户已有目录。

| 退出码 | 条件 | 文件处理 |
| --- | --- | --- |
| 2 | 非空目录、规则错误、未解决冲突、表缺失或版本/批次错误 | 生成在同级临时目录完成，校验后整体发布。失败只清理本次临时文件 |
| 1 | 非法字符或语法错误 | 词法失败不写部分 Token。语法失败仅保留完整 tokens.json |
| 3 | 文件读写或绘图失败 | 先写 Token、AST、TAC，再绘图。保留已完成文件并报告失败环节 |
| 0 | 成功 | scan 只写 tokens.json，compile 交付 SPEC 规定的五份文件 |

规则错误补充规则序号或产生式 ID。生成失败的冲突信息放入诊断，已解决冲突随成功生成物保存。发布前再次检查目标为空，若被占用则退出 2。

## 5. 并行开发与联调

第一轮共同输入为 `int x = 1; write(x);`，无末尾换行。下表可在上游未完成时用于手工构造测试数据。

| 交接 | 预期 |
| --- | --- |
| A → B | 类别依次为 int、IDENT、=、NUMBER、;、write、(、IDENT、)、;、EOF。两个 x 分别从第 5、18 列开始，EOF 在第 21 列 |
| B → C | 初始化声明按第 13 条归约，输出按第 20 条归约。语句列表保持声明在前，输出在后 |
| C → D | Program 含 VarDecl 和 Write。前者 name 为 x，value 为 Number，lexeme 为字符串 1。后者 value 为 Identifier，name 为 x |
| D → 全组 | 三行依次为 decl x、x = 1、write x。控制流为 ENTRY → B0 → EXIT |

| 责任建议 | 可独立推进的工作 | 对应 SPEC 验收 |
| --- | --- | --- |
| A | 词法规则、自动机、扫描器。用规则副本验证优先级与位置 | G2、G4 词法、L1、L2 |
| B | 文法、分析表、生成目录打包。用手工 Token 和记录归约的回调测试 | G3、G4 语法、G5、G6、P3 |
| C | 动作校验、AST、共享绘图工具。用手工右部值验证节点与位置 | P1、P2、D2 |
| D | CLI 调度、IR、CFG 与进程测试。用手工 Program 验证跳转 | I1、I2、D1，牵头 G1 |

**合并顺序**先评审共享类型和首轮样例，再用 G1 验证隔离运行。随后接入规则变更和错误用例，最后用 sum.mc 核对控制流与图片。每次联调记录输入、实际产物、提交号和偏差。上表为分工建议，未指定真实成员或宣告验收通过。
