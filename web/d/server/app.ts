import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type {
  Failure,
  Generate,
  Run,
} from "../../../docs/projects/contract.ts";
import { Compiler, type CompilerOptions } from "./compiler.ts";

export type AppOptions = CompilerOptions & {
  maxBodyBytes?: number;
};

const DEFAULT_MAX_BODY_BYTES = 1_000_000;

class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function requestFailure(message: string): Failure {
  return {
    ok: false,
    diagnostics: [
      { stage: "request", file: "request", start: null, message },
    ],
  };
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(text),
    "cache-control": "no-store",
  });
  res.end(text);
}

function readJson(req: IncomingMessage, limit: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;

    req.on("data", (chunk: Buffer) => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        done = true;
        reject(new RequestError(413, "请求体超过大小上限"));
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (done) return;
      done = true;
      if (size === 0) {
        reject(new RequestError(400, "请求体不能为空"));
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new RequestError(400, "请求体不是合法 JSON"));
      }
    });

    req.on("error", (error) => {
      if (done) return;
      done = true;
      reject(error);
    });
  });
}

function objectBody(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new RequestError(400, "请求体必须是 JSON 对象");
  }
  return value as Record<string, unknown>;
}

function onlyFields(body: Record<string, unknown>, allowed: string[]) {
  for (const key of Object.keys(body)) {
    if (!allowed.includes(key)) {
      throw new RequestError(400, "不支持的请求字段：" + key);
    }
  }
}

function stringField(body: Record<string, unknown>, name: string) {
  const value = body[name];
  if (typeof value !== "string") {
    throw new RequestError(400, "字段 " + name + " 必须是字符串");
  }
  return value;
}

type Route = "generate" | "scan" | "compile";

function routeOf(pathname: string): Route | null {
  if (pathname === "/api/generate") return "generate";
  if (pathname === "/api/scan") return "scan";
  if (pathname === "/api/compile") return "compile";
  return null;
}

async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  compiler: Compiler,
  maxBodyBytes: number,
) {
  try {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");

    if (url.pathname === "/api/health") {
      if (req.method !== "GET") {
        throw new RequestError(405, "仅支持 GET");
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    const route = routeOf(url.pathname);
    if (!route) {
      throw new RequestError(404, "接口不存在");
    }
    if (req.method !== "POST") {
      throw new RequestError(405, "仅支持 POST");
    }

    const body = objectBody(await readJson(req, maxBodyBytes));

    if (route === "generate") {
      onlyFields(body, ["lexer", "grammar"]);
      const input: Generate = {
        lexer: stringField(body, "lexer"),
        grammar: stringField(body, "grammar"),
      };
      sendJson(res, 200, await compiler.generate(input));
      return;
    }

    onlyFields(body, ["generationId", "source"]);
    const input: Run = {
      generationId: stringField(body, "generationId"),
      source: stringField(body, "source"),
    };
    const result =
      route === "scan" ? await compiler.scan(input) : await compiler.compile(input);
    sendJson(res, 200, result);
  } catch (error) {
    if (res.headersSent) {
      res.end();
      return;
    }
    if (error instanceof RequestError) {
      sendJson(res, error.status, requestFailure(error.message));
      return;
    }
    console.error(error);
    sendJson(res, 500, requestFailure("服务器内部错误"));
  }
}

export function createApp(options: AppOptions = {}) {
  const compiler = new Compiler(options);
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const server: Server = createServer((req, res) => {
    void handleRequest(req, res, compiler, maxBodyBytes);
  });
  return { server, compiler, maxBodyBytes };
}
