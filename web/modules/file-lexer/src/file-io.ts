/** 读取浏览器 File 为 UTF-8 文本，并去掉可能的 BOM。 */
export async function readFileAsText(file: File): Promise<string> {
  let text: string;
  if (typeof file.text === "function") {
    text = await file.text();
  } else {
    text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(reader.error ?? new Error("读取文件失败"));
      reader.readAsText(file, "utf-8");
    });
  }
  return text.replace(/^\uFEFF/, "");
}

/** 以 UTF-8 下载文本文件。 */
export function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
