import { execFileSync } from "node:child_process";
for (const dir of [
  ".",
  "web/modules/file-lexer",
  "web/modules/grammar-diagnostics",
  "web/modules/workbench",
  "web/modules/compiler-service",
  "web/app",
]) {
  execFileSync(
    process.execPath,
    [
      process.env.npm_execpath,
      "ci",
      "--no-audit",
      "--no-fund",
      "--prefer-offline",
    ],
    { cwd: dir, stdio: "inherit" },
  );
}
