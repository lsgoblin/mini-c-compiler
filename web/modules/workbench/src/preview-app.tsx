import { useEffect, useMemo, useRef, useState } from "react";
import type { PreviewMode } from "./preview-service.ts";
import { PreviewService } from "./preview-service.ts";
import { start } from "./index.ts";
import { createPreviewSlots } from "./preview-panels.tsx";

const modeLabels: Record<PreviewMode, string> = {
  success: "正常响应",
  failure: "失败响应",
  delay: "延迟响应（650ms）",
  "out-of-order": "乱序响应",
};

export function WorkbenchPreviewApp() {
  const service = useMemo(() => new PreviewService(), []);
  const slots = useMemo(() => createPreviewSlots(), []);
  const mount = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<PreviewMode>("success");

  useEffect(() => {
    if (!mount.current) return;
    return start(mount.current, service, slots);
  }, [service, slots]);

  return (
    <div className="mc-preview-page">
      <div className="mc-preview-banner">
        <div>
          <strong>mini-C 可视化工作台 · 独立预览</strong>
          <span> 本地编译服务、Monaco 编辑器与可替换预览面板</span>
        </div>
        <label className="mc-preview-mode">
          <span>响应模式</span>
          <select
            aria-label="预览响应模式"
            value={mode}
            onChange={(event) => {
              const next = event.target.value as PreviewMode;
              service.setMode(next);
              setMode(next);
            }}
          >
            {(Object.keys(modeLabels) as PreviewMode[]).map((value) => (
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
