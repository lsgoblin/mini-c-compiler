import grammarText from "../../../../rules/grammar.json?raw";
import lexerText from "../../../../rules/lexer.json?raw";
import sumText from "../../../shared/samples/sum.mc?raw";
import type { Files } from "../../../shared/contract.ts";

export const helloSource = "int x = 1; write(x);\n";
export const comparisonSource =
  "int a = 2;\nint b = 3;\nwrite(a < b);\nwrite(a <= b);\nwrite(a == b);\nwrite(a != b);\nwrite(a >= b);\nwrite(a > b);\n";
export const syntaxErrorSource = "int x = ;\n";
export const lexicalErrorSource = "int x = @;\n";

export const samples = [
  { id: "sum", label: "sum.mc · 循环求和", source: sumText },
  { id: "hello", label: "hello.mc · 声明与输出", source: helloSource },
  { id: "empty", label: "空程序", source: "" },
  {
    id: "comparison",
    label: "比较运算符",
    source: comparisonSource,
  },
  {
    id: "syntax-error",
    label: "语法错误 · 缺表达式",
    source: syntaxErrorSource,
  },
  {
    id: "lexical-error",
    label: "词法错误 · 非法字符",
    source: lexicalErrorSource,
  },
] as const;

export const defaultFiles: Readonly<Files> = Object.freeze({
  source: sumText,
  "lexer.json": lexerText,
  "grammar.json": grammarText,
});

export function freshFiles(): Files {
  return { ...defaultFiles };
}
