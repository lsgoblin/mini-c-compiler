import type {
  Compiled,
  Failure,
  Generate,
  Generated,
  Run,
  Scanned,
  Service,
} from "../../../docs/projects/contract.ts";

async function post<T>(
  baseUrl: string,
  path: string,
  body: unknown,
): Promise<T> {
  const response = await fetch(baseUrl + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (
    data &&
    typeof data === "object" &&
    (data as { ok?: unknown }).ok === false &&
    Array.isArray((data as { diagnostics?: unknown }).diagnostics)
  ) {
    return data as T;
  }

  if (!response.ok) {
    throw new Error("HTTP " + response.status + " " + response.statusText);
  }
  if (data === null) {
    throw new Error("服务返回了无法解析的响应");
  }
  return data as T;
}

export function createService(baseUrl = ""): Service {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    generate: (input: Generate) =>
      post<Generated | Failure>(base, "/api/generate", input),
    scan: (input: Run) => post<Scanned | Failure>(base, "/api/scan", input),
    compile: (input: Run) =>
      post<Compiled | Failure>(base, "/api/compile", input),
  };
}
