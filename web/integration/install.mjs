import { execFileSync } from "node:child_process";
for (const dir of [
  ".",
  "web/a",
  "web/b",
  "web/c",
  "web/d",
  "web/integration",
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
