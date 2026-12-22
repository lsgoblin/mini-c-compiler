import type { Compiled, State } from "../../../docs/projects/contract.ts";

export type ArtifactName =
  | "tokens.json"
  | "ast.json"
  | "ast.svg"
  | "tac.txt"
  | "cfg.svg";

export type Artifact = {
  name: ArtifactName;
  text: string | null;
  reason: string | null;
};

export const artifactNames: readonly ArtifactName[] = [
  "tokens.json",
  "ast.json",
  "ast.svg",
  "tac.txt",
  "cfg.svg",
];

function jsonText(value: unknown) {
  return JSON.stringify(value, null, 2) + "\n";
}

function renderReason(compiled: Compiled, name: "ast.svg" | "cfg.svg") {
  const warning = compiled.warnings.find((item) => item.file === name);
  return warning ? warning.message : "未生成 " + name;
}

export function artifactList(state: Readonly<State>): Artifact[] {
  const result = state.result;
  const compiled =
    result && "tac" in result ? (result as Compiled) : null;
  const staleReason = state.stale
    ? "结果已过期，请重新编译后再导出"
    : null;

  return artifactNames.map((name) => {
    if (staleReason) {
      return { name, text: null, reason: staleReason };
    }
    if (!result) {
      return {
        name,
        text: null,
        reason: state.failure
          ? "最近一次请求失败，没有可导出的产物"
          : "请先编译",
      };
    }
    if (name === "tokens.json") {
      return { name, text: jsonText(result.tokens), reason: null };
    }
    if (!compiled) {
      return { name, text: null, reason: "请先编译" };
    }
    switch (name) {
      case "ast.json":
        return { name, text: jsonText(compiled.ast), reason: null };
      case "tac.txt":
        return { name, text: compiled.tac, reason: null };
      case "ast.svg":
        return compiled.astSvg === null
          ? { name, text: null, reason: renderReason(compiled, "ast.svg") }
          : { name, text: compiled.astSvg, reason: null };
      case "cfg.svg":
        return compiled.cfgSvg === null
          ? { name, text: null, reason: renderReason(compiled, "cfg.svg") }
          : { name, text: compiled.cfgSvg, reason: null };
    }
  });
}

function mimeOf(name: ArtifactName) {
  if (name.endsWith(".json")) return "application/json";
  if (name.endsWith(".svg")) return "image/svg+xml";
  return "text/plain";
}

export function downloadText(name: ArtifactName, text: string) {
  const blob = new Blob([text], { type: mimeOf(name) + ";charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
