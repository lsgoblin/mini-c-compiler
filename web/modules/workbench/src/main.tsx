import { createRoot } from "react-dom/client";
import { WorkbenchPreviewApp } from "./preview-app.tsx";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");

createRoot(root).render(<WorkbenchPreviewApp />);
