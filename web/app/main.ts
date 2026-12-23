import { files, lexer } from "../modules/file-lexer/src/index";
import { grammar, diagnostics } from "../modules/grammar-diagnostics/src/index";
import { start } from "../modules/workbench/src/index";
import { createService, ir } from "../modules/compiler-service/src/index";
import "../modules/workbench/src/styles.css";
import "./layout.css";
const dispose = start(
  document.getElementById("root")!,
  createService(),
  { files, lexer, grammar, diagnostics, ir },
  true,
);
window.addEventListener("pagehide", (e) => {
  if (!e.persisted) dispose();
});
