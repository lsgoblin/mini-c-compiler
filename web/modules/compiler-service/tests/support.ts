import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp, type AppOptions } from "../server/app.ts";

const here = dirname(fileURLToPath(import.meta.url));
export const repoRoot = resolve(here, "../../../..");

export const rootFiles = {
  lexer: readFileSync(join(repoRoot, "rules/lexer.json"), "utf8"),
  grammar: readFileSync(join(repoRoot, "rules/grammar.json"), "utf8"),
  sum: readFileSync(
    join(repoRoot, "web/shared/samples/sum.mc"),
    "utf8",
  ),
  hello: readFileSync(
    join(repoRoot, "web/shared/samples/hello.mc"),
    "utf8",
  ),
  // Git on Windows may check the fixture out with CRLF while the compiler
  // emits canonical LF; compare both sides in canonical text form.
  sumTac: readFileSync(
    join(repoRoot, "tests/fixtures/sum.tac"),
    "utf8",
  ).replace(/\r\n/g, "\n"),
};

export async function startServer(options: AppOptions = {}) {
  const app = createApp(options);
  await new Promise<void>((resolveListen) =>
    app.server.listen(0, "127.0.0.1", resolveListen),
  );
  const address = app.server.address();
  if (!address || typeof address === "string") {
    throw new Error("server address unavailable");
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    app,
    async close() {
      await new Promise<void>((resolveClose) =>
        app.server.close(() => resolveClose()),
      );
    },
  };
}

export async function postJson(
  baseUrl: string,
  path: string,
  body: unknown,
) {
  const response = await fetch(baseUrl + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await response.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, body: json };
}

export async function generateStandard(baseUrl: string) {
  const result = await postJson(baseUrl, "/api/generate", {
    lexer: rootFiles.lexer,
    grammar: rootFiles.grammar,
  });
  if (result.status !== 200) {
    throw new Error("generate failed with status " + result.status);
  }
  const body = result.body as
    | { ok: true; generationId: string }
    | { ok: false; diagnostics: unknown[] };
  if (!body.ok) {
    throw new Error("generate failed: " + JSON.stringify(body));
  }
  return body.generationId;
}
