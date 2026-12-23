import helloSource from "../../../shared/samples/hello.mc?raw";
import sumSource from "../../../shared/samples/sum.mc?raw";
import defaultLexerJson from "../../../../rules/lexer.json?raw";

export type SampleId = "empty" | "hello" | "sum";

export type Sample = {
  id: SampleId;
  label: string;
  source: string;
};

export const EMPTY_SOURCE = "";
export const HELLO_SOURCE = helloSource;
export const SUM_SOURCE = sumSource;
export const DEFAULT_LEXER_JSON = defaultLexerJson;

export const SOURCE_SAMPLES: readonly Sample[] = [
  { id: "empty", label: "空程序", source: EMPTY_SOURCE },
  { id: "hello", label: "hello", source: HELLO_SOURCE },
  { id: "sum", label: "sum.mc", source: SUM_SOURCE },
];
