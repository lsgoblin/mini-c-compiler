import {
  existsSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  statSync,
} from "node:fs";
import { check, SourceError, type Diagnostic } from "./types.js";
export const json = (file: string): unknown =>
  JSON.parse(readFileSync(file, "utf8"));
export function save(file: string, data: unknown) {
  writeFileSync(
    file,
    typeof data === "string" ? data : JSON.stringify(data, null, 2) + "\n",
    { flag: "wx" },
  );
}
export function empty(path: string) {
  check(
    !existsSync(path) ||
      (statSync(path).isDirectory() && !readdirSync(path).length),
    "expected empty output directory",
  );
}
export function options(names: string[], commands: string[]) {
  const [command, ...args] = process.argv.slice(2);
  check(
    command && commands.includes(command) && args.length === names.length * 2,
    "expected " + commands.join("|") + " --" + names.join(" --"),
  );
  const opts: Record<string, string> = Object.create(null);
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i]!,
      name = flag.slice(2),
      value = args[i + 1]!;
    check(
      flag.startsWith("--") &&
        names.includes(name) &&
        !opts[name] &&
        value &&
        !value.startsWith("--"),
      "invalid option " + flag,
    );
    opts[name] = value;
  }
  empty(opts.out!);
  return { command, opts };
}
export function fail(stage: string, file: string, error: unknown) {
  const diagnostic: Diagnostic = {
    stage,
    file,
    start: error instanceof SourceError ? error.start : null,
    message: error instanceof Error ? error.message : String(error),
  };
  console.error(JSON.stringify(diagnostic));
  process.exitCode =
    error instanceof SourceError
      ? 1
      : stage === "render" ||
          (stage !== "tables" && error instanceof Error && "code" in error)
        ? 3
        : 2;
}
