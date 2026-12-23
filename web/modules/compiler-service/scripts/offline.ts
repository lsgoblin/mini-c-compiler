import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { State } from "../../../shared/contract.ts";
import { artifactList } from "../src/artifacts.ts";
import { createService } from "../src/service.ts";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, "..");
const repoRoot = resolve(here, "../../../..");
const apiBase = "http://127.0.0.1:5175";
const pageUrl = "http://127.0.0.1:5174/";
const artifactNames = ["tokens.json", "ast.json", "ast.svg", "tac.txt", "cfg.svg"];

let checks = 0;

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error("检查失败：" + message);
  checks++;
  console.log("  ✓ " + message);
}

const sleep = (ms: number) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

async function post(path: string, body: unknown) {
  const response = await fetch(apiBase + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  return { status: response.status, body: parsed };
}

function ensureRootBuild() {
  if (existsSync(join(repoRoot, "build/src/cli.js"))) return;
  const npmCli = process.env.npm_execpath;
  if (!npmCli) {
    throw new Error("请通过 npm run offline 运行，以便构建第一阶段 CLI");
  }
  console.log("构建第一阶段 CLI…");
  execFileSync(process.execPath, [npmCli, "run", "build"], {
    cwd: repoRoot,
    stdio: "inherit",
  });
}

async function waitForPage(child: ChildProcess, logs: () => string) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error("dev 进程提前退出：\n" + logs());
    }
    try {
      const [health, page] = await Promise.all([
        fetch(apiBase + "/api/health"),
        fetch(pageUrl),
      ]);
      if (health.ok && page.ok) return await page.text();
    } catch {
      // not ready yet
    }
    await sleep(250);
  }
  throw new Error("等待服务就绪超时：\n" + logs());
}

async function main() {
  ensureRootBuild();

  const work = mkdtempSync(join(tmpdir(), "mini-c-d-offline-"));
  symlinkSync(
    join(repoRoot, "node_modules"),
    join(work, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );
  const tempRoot = join(work, "temp");
  mkdirSync(tempRoot);
  const cliGenerated = join(work, "generated");
  const cliOut = join(work, "cli-out");
  const downloads = join(work, "downloads");
  mkdirSync(downloads);

  console.log("对照 CLI 编译 sum.mc…");
  execFileSync(
    process.execPath,
    [
      join(repoRoot, "build/src/cli.js"),
      "generate",
      "--lexer",
      join(repoRoot, "rules/lexer.json"),
      "--grammar",
      join(repoRoot, "rules/grammar.json"),
      "--out",
      cliGenerated,
    ],
    { cwd: repoRoot, stdio: "pipe" },
  );
  execFileSync(
    process.execPath,
    [
      join(cliGenerated, "analyze.mjs"),
      "compile",
      "--source",
      join(repoRoot, "web/shared/samples/sum.mc"),
      "--out",
      cliOut,
    ],
    { cwd: repoRoot, stdio: "pipe" },
  );

  let logs = "";
  let child: ChildProcess | null = null;
  let passed = false;

  try {
    try {
      await fetch(apiBase + "/api/health", { signal: AbortSignal.timeout(500) });
      throw new Error("端口 5175 已被占用，请先停止现有服务");
    } catch (error) {
      if (error instanceof Error && error.message.includes("已被占用")) throw error;
    }

    console.log("启动本机 API 与工作台…");
    child = spawn(process.execPath, [join(here, "dev.mjs")], {
      cwd: webRoot,
      env: { ...process.env, MINIC_D_TEMP: tempRoot },
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout?.on("data", (chunk) => (logs += chunk));
    child.stderr?.on("data", (chunk) => (logs += chunk));

    const html = await waitForPage(child, () => logs);
    check(html.includes('<div id="root">'), "工作台返回 HTML");
    check(html.includes("/src/app.tsx"), "工作台加载模块入口");
    const moduleResponse = await fetch(pageUrl + "src/app.tsx");
    check(moduleResponse.ok, "Vite 提供应用模块");
    check(
      !/https?:\/\/(?!127\.0\.0\.1|localhost)/.test(html),
      "工作台不引用外部地址",
    );

    console.log("经 HTTP 客户端走生成、扫描、编译…");
    const service = createService(apiBase);
    const lexer = readFileSync(join(repoRoot, "rules/lexer.json"), "utf8");
    const grammar = readFileSync(join(repoRoot, "rules/grammar.json"), "utf8");
    const sumSource = readFileSync(
      join(repoRoot, "web/shared/samples/sum.mc"),
      "utf8",
    );
    const helloSource = readFileSync(
      join(repoRoot, "web/shared/samples/hello.mc"),
      "utf8",
    );

    const generated = await service.generate({ lexer, grammar });
    check(generated.ok, "生成规则成功");
    check(generated.conflicts.length === 1, "保留 else 冲突并选择移进");
    const generationId = generated.generationId;

    const scanned = await service.scan({ generationId, source: helloSource });
    check(scanned.ok, "扫描 hello.mc 成功");
    check(scanned.tokens.length === 11, "hello.mc 得到 11 个 Token");
    check(
      scanned.tokens.at(-1)?.kind === "EOF",
      "Token 序列以唯一 EOF 结束",
    );

    const compiled = await service.compile({
      generationId,
      source: sumSource,
    });
    check(compiled.ok, "编译 sum.mc 成功");
    check(compiled.warnings.length === 0, "标准样例没有渲染警告");

    const state: State = {
      files: { source: sumSource, "lexer.json": lexer, "grammar.json": grammar },
      generation: generated,
      result: compiled,
      failure: null,
      busy: false,
      stale: false,
    };
    const artifacts = artifactList(state);
    for (const artifact of artifacts) {
      if (artifact.text === null) {
        throw new Error("检查失败：产物不可下载 " + artifact.name);
      }
      writeFileSync(join(downloads, artifact.name), artifact.text);
    }
    check(
      artifacts.map((item) => item.name).join(",") === artifactNames.join(","),
      "下载产物为 tokens.json、ast.json、ast.svg、tac.txt、cfg.svg",
    );

    console.log("与 CLI 逐字节比较五份产物…");
    for (const name of artifactNames) {
      const expected = readFileSync(join(cliOut, name), "utf8");
      const actual = readFileSync(join(downloads, name), "utf8");
      check(actual === expected, name + " 与 CLI 一致");
    }

    console.log("验证异常请求…");
    const malformed = await fetch(apiBase + "/api/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    });
    check(malformed.status === 400, "非法 JSON 返回 400");

    const pathField = await post("/api/generate", {
      lexer,
      grammar,
      outDir: "/tmp/elsewhere",
    });
    check(pathField.status === 400, "拒绝客户端指定路径字段");

    const missingBatch = await post("/api/compile", {
      generationId: "missing",
      source: "",
    });
    check(
      missingBatch.status === 200 &&
        (missingBatch.body as { ok: boolean }).ok === false,
      "无效批次返回 Failure",
    );

    const wrongMethod = await fetch(apiBase + "/api/compile");
    check(wrongMethod.status === 405, "非 POST 请求返回 405");

    const unknownRoute = await fetch(apiBase + "/api/nope");
    check(unknownRoute.status === 404, "未知接口返回 404");

    const oversized = await fetch(apiBase + "/api/compile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        generationId,
        source: " ".repeat(1_100_000),
      }),
    });
    check(oversized.status === 413, "超过大小上限返回 413");

    console.log("验证语法失败与恢复…");
    const syntax = await service.compile({ generationId, source: "int x" });
    check(!syntax.ok, "语法失败返回 Failure");
    check(syntax.tokens?.at(-1)?.kind === "EOF", "语法失败保留完整 Token");
    check(
      syntax.diagnostics[0]?.start?.[0] === 1 &&
        syntax.diagnostics[0]?.start?.[1] === 6,
      "语法诊断定位到第 1 行第 6 列",
    );
    const recovered = await service.compile({
      generationId,
      source: helloSource,
    });
    check(recovered.ok, "修正后重新编译成功");
    check(readdirSync(tempRoot).length === 0, "请求临时目录已清理");

    console.log("停止服务…");
    const exit = new Promise<number | null>((resolveExit) =>
      child!.once("exit", (code) => resolveExit(code)),
    );
    child.kill("SIGTERM");
    const code = await Promise.race([
      exit,
      sleep(8000).then(() => "timeout" as const),
    ]);
    check(code === 0, "SIGTERM 后 dev 进程以退出码 0 停止");

    let stopped = false;
    try {
      await fetch(apiBase + "/api/health", {
        signal: AbortSignal.timeout(1000),
      });
    } catch {
      stopped = true;
    }
    check(stopped, "服务停止后端口不再响应");

    passed = true;
    console.log("\n离线回归通过：" + checks + " 项检查。");
  } finally {
    if (child && child.exitCode === null) child.kill("SIGTERM");
    if (passed) {
      rmSync(work, { recursive: true, force: true });
    } else {
      console.error("\ndev 输出：\n" + logs);
      console.error("工作目录保留在 " + work);
    }
  }
}

await main();
