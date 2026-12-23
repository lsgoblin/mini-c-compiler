import { files, lexer } from "../a/src/index";
import { grammar, diagnostics } from "../b/src/index";
import { start } from "../c/src/index";
import { createService, ir } from "../d/src/index";
import "../c/src/styles.css";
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
