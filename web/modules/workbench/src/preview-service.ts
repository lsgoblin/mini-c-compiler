import type {
  Compiled,
  Failure,
  Generate,
  Generated,
  Run,
  Scanned,
  Service,
} from "../../../shared/contract.ts";
import { LocalService } from "./local-service.ts";

export type PreviewMode =
  | "success"
  | "failure"
  | "delay"
  | "out-of-order";

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export class PreviewService implements Service {
  readonly local: Service;
  private mode: PreviewMode = "success";
  private runTicket = 0;

  constructor(local: Service = new LocalService()) {
    this.local = local;
  }

  getMode() {
    return this.mode;
  }

  setMode(mode: PreviewMode) {
    this.mode = mode;
    this.runTicket = 0;
  }

  private async dispatch<T>(
    op: keyof Service,
    call: () => Promise<T | Failure>,
  ): Promise<T | Failure> {
    if (this.mode === "failure") {
      return {
        ok: false,
        diagnostics: [
          {
            stage: op,
            file: op === "generate" ? "grammar.json" : "source",
            start: op === "generate" ? null : [1, 1],
            message: `预览响应：${op} 请求返回失败`,
          },
        ],
      };
    }
    if (this.mode === "delay") {
      await wait(650);
      return call();
    }
    if (this.mode === "out-of-order" && op !== "generate") {
      const ticket = ++this.runTicket;
      await wait(ticket % 2 === 1 ? 1400 : 120);
      return call();
    }
    return call();
  }

  generate(input: Generate): Promise<Generated | Failure> {
    return this.dispatch("generate", () => this.local.generate(input));
  }

  scan(input: Run): Promise<Scanned | Failure> {
    return this.dispatch("scan", () => this.local.scan(input));
  }

  compile(input: Run): Promise<Compiled | Failure> {
    return this.dispatch("compile", () => this.local.compile(input));
  }
}
