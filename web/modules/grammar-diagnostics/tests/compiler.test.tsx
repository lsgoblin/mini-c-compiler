import React from "react";
import { it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  rmSync,
  existsSync,
} from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { createHost, examples } from "../src/host";
import { Grammar, Diagnostics } from "../src/panels";
import { standard, offset, locate } from "../src/model";

it("CLI 生成、规则变更、P3 与面板逐项一致", async () => {
  const tmp = mkdtempSync(resolve(".regression-"));
  try {
    const invoke = (status: number, ...args: string[]) => {
      const r = spawnSync(process.execPath, args, {
        cwd: tmp,
        encoding: "utf8",
      });
      expect(r.status, r.stderr + r.stdout).toBe(status);
      return r.stderr;
    };
    const json = (path: string) =>
      JSON.parse(readFileSync(resolve(tmp, path), "utf8"));
    invoke(
      0,
      resolve("node_modules/typescript/bin/tsc"),
      "-p",
      resolve("../../../tsconfig.json"),
      "--outDir",
      tmp,
    );
    const host = createHost(() => {});
    const generate = async (text: string, out: string, status = 0) => {
      writeFileSync(tmp + "/grammar.json", text);
      host.edit("grammar.json", text);
      await host.run("generate");
      const err = invoke(
        status,
        "src/cli.js",
        "generate",
        "--lexer",
        resolve("../../../rules/lexer.json"),
        "--grammar",
        "grammar.json",
        "--out",
        out,
      );
      if (status) {
        const d = JSON.parse(err);
        expect(host.get().failure?.diagnostics[0]).toMatchObject({
          ...d,
          start: expect.any(Array),
        });
        expect(renderToStaticMarkup(<Diagnostics host={host} />)).toContain(
          d.message,
        );
        expect(existsSync(tmp + "/" + out)).toBe(false);
      } else
        expect(host.get().generation?.conflicts).toEqual(
          json(out + "/conflicts.json"),
        );
    };
    let count = 0;
    async function compile(out: string, source: string, status = 0) {
      host.edit("source", source);
      await host.run("compile");
      writeFileSync(tmp + "/source", source);
      const dest = "output" + count++;
      const err = invoke(
        status,
        out + "/analyze.mjs",
        "compile",
        "--source",
        "source",
        "--out",
        dest,
      );
      const { result, failure } = host.get();
      expect((result ?? failure)?.tokens).toEqual(json(dest + "/tokens.json"));
      if (status) {
        const d = JSON.parse(err);
        expect(failure?.diagnostics[0]).toMatchObject(d);
        expect(result).toBeNull();
        expect(renderToStaticMarkup(<Diagnostics host={host} />)).toContain(
          d.start.join(":"),
        );
        expect(existsSync(tmp + "/" + dest + "/ast.json")).toBe(false);
        expect(existsSync(tmp + "/" + dest + "/tac.txt")).toBe(false);
        return d;
      }
      expect(failure).toBeNull();
      expect(result).toMatchObject({
        ast: json(dest + "/ast.json"),
        tac: readFileSync(tmp + "/" + dest + "/tac.txt", "utf8"),
      });
    }
    await generate(standard, "valid");
    expect(json("valid/parser.json").productions).toHaveLength(37);
    expect(json("valid/conflicts.json")).toMatchObject([
      { lookahead: "else", chosen: { kind: "shift" } },
    ]);
    const html = renderToStaticMarkup(<Grammar host={host} />);
    expect(html.match(/class="production"/g)).toHaveLength(37);
    expect(html).toContain("已解决");
    await compile("valid", examples["标准程序"]);
    for (const key of ["缺少分号", "缺少右花括号"]) {
      const d = await compile("valid", examples[key], 1);
      expect(d.message).toContain("EOF");
      expect(offset(examples[key], d.start)).toBe(examples[key].length);
    }
    const g = JSON.parse(standard);
    g.productions.splice(12, 1);
    await generate(JSON.stringify(g), "changed");
    await compile("changed", "int x;");
    expect((await compile("changed", "int x = 1;", 1)).start).toEqual([1, 7]);
    await generate(standard, "restored");
    await compile("restored", "int x = 1;");
    const batch = json("restored/parser.json");
    const bad = JSON.parse(standard);
    bad.productions[12].rhs[2] = "MISSING";
    await generate(JSON.stringify(bad), "unknown", 2);
    const dup = JSON.parse(standard);
    dup.productions.push({ ...dup.productions[35], id: 38 });
    await generate(JSON.stringify(dup), "duplicate", 2);
    expect(json("restored/parser.json")).toEqual(batch);
    invoke(
      0,
      "restored/analyze.mjs",
      "compile",
      "--source",
      "source",
      "--out",
      "still-valid",
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}, 30000);
it("定位使用码点列号，支持压缩后的文法", () => {
  expect(offset("🌲x\na", [1, 2])).toBe(2);
  expect(locate('{"productions":[{"id":13}]}', 13)).toEqual([1, 17]);
});
it("无冲突时显示真实状态，编辑规则后禁用原批次", async () => {
  const host = createHost(() => {});
  const g = JSON.parse(standard);
  g.productions = g.productions.filter(
    (p: { action: string }) => p.action !== "ifElse",
  );
  host.edit("grammar.json", JSON.stringify(g));
  await host.run("generate");
  expect(renderToStaticMarkup(<Grammar host={host} />)).toContain("无冲突");
  host.edit("grammar.json", "{");
  await host.run("generate");
  expect(host.get().generation).toBeNull();
  expect(host.get().failure?.diagnostics[0].file).toBe("grammar.json");
  await host.run("compile");
  expect(host.get().result).toBeNull();
});
