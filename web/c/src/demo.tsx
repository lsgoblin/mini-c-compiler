import { useEffect, useMemo, useRef, useState } from "react";
import type { DemoMode } from "./demo-service.ts";
import { DemoService } from "./demo-service.ts";
import { start } from "./index.ts";
import { createPlaceholderSlots } from "./placeholders.tsx";

const modeLabels: Record<DemoMode, string> = {
  success: "成功",
  failure: "失败",
  delay: "延迟响应（650ms）",
  "out-of-order": "乱序响应",
};

export function DemoApp() {
  const service = useMemo(() => new DemoService(), []);
  const slots = useMemo(() => createPlaceholderSlots(), []);
  const mount = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<DemoMode>("success");

  useEffect(() => {
    if (!mount.current) return;
    return start(mount.current, service, slots);
  }, [service, slots]);

  return (
    <div className="mc-demo-page">
      <div className="mc-demo-banner">
        <div>
          <strong>第二阶段 · C 组独立演示</strong>
          <span> 本地 Monaco + 第一阶段编译器内核 + 五个可替换占位面板</span>
        </div>
        <label className="mc-demo-mode">
          <span>响应模式</span>
          <select
            aria-label="演示响应模式"
            value={mode}
            onChange={(event) => {
              const next = event.target.value as DemoMode;
              service.setMode(next);
              setMode(next);
            }}
          >
            {(Object.keys(modeLabels) as DemoMode[]).map((value) => (
              <option key={value} value={value}>
                {modeLabels[value]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div ref={mount} data-testid="workbench-mount" />
    </div>
  );
}
