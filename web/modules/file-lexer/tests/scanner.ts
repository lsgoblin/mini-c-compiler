import { buildScanner } from "../../../../src/lexer/build.js";
import { scan } from "../../../../src/lexer/scan.js";
import type { Scanner, Token } from "../../../../src/shared/types.js";
import { DEFAULT_LEXER_JSON } from "../src/samples";

export function scannerFrom(lexerJson = DEFAULT_LEXER_JSON): Scanner {
  return buildScanner(
    JSON.parse(lexerJson),
    { schemaVersion: 1, generationId: "test" },
    true,
  );
}

export function scanWith(
  source: string,
  lexerJson = DEFAULT_LEXER_JSON,
): Token[] {
  return scan(scannerFrom(lexerJson), source);
}

/** G2：把词法规则中的 read 改为 input。 */
export function modifiedReadRules(): string {
  const rules = JSON.parse(DEFAULT_LEXER_JSON) as Array<{
    kind: string;
    pattern: string;
    skip?: boolean;
  }>;
  return JSON.stringify(
    rules.map((rule) =>
      rule.kind === "read" ? { ...rule, kind: "input", pattern: "input" } : rule,
    ),
  );
}
