# A · 词法与文件

[总览](README.md) · 复核 B · 负责 web/src/features/lexer、web/src/features/files 与对应测试。

- [ ] **W01 词法样例与文件约定**（可开始）
  复用 tests/fixtures/hello.mc 和 hello.ts，补充空文件、CRLF、非法字符样例。交给 C 和 D，两个 x 分别位于第 5、18 列，EOF 在第 21 列。
- [ ] **W05 源码导入、保存与示例切换**（W01、W03）
  支持本地 UTF-8 文件、空程序及 sum.mc。切换前保护未保存编辑，取消操作不丢内容，导出后再导入保持源码一致。
- [ ] **W09 词法规则与 Token 面板**（W01、W04、W07）
  通过共享编辑器加载、恢复 lexer.json。按顺序显示类别、词素与起止位置，点击定位源代码。可先接模拟响应。
- [ ] **W13 扫描联调与回归**（W05、W08、W09）
  验证 if 与 ifx、等号与双等号、CRLF 后非法字符定位。改 read 为 input 后重新生成，验证 Read，再恢复标准规则。记录 G2、L1、L2 的 Web 结果。
