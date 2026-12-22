import { useEffect, useState } from "react";

type Props = {
  svg: string;
  alt: string;
};

export function SvgImage({ svg, alt }: Props) {
  const [source, setSource] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (typeof URL.createObjectURL === "function") {
      const url = URL.createObjectURL(
        new Blob([svg], { type: "image/svg+xml;charset=utf-8" }),
      );
      setSource(url);
      return () => URL.revokeObjectURL(url);
    }
    setSource(
      "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg),
    );
    return undefined;
  }, [svg]);

  if (failed) {
    return (
      <div className="mc-result-message mc-result-message-error" role="alert">
        图片资源加载失败。AST JSON 与 Token 仍然可用。
      </div>
    );
  }
  if (!source) {
    return <div className="mc-result-message">正在准备隔离的图片资源…</div>;
  }
  return (
    <div className="mc-svg-frame">
      <img
        src={source}
        alt={alt}
        data-testid="ast-svg-image"
        onError={() => setFailed(true)}
      />
    </div>
  );
}
