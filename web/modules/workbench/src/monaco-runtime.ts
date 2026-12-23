import * as monaco from "monaco-editor/editor/editor.api";
import "monaco-editor/languages/features/json/register.js";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import JsonWorker from "monaco-editor/languages/features/json/json.worker?worker";
import type { FileKey, Files, Pos } from "../../../shared/contract.ts";

const workerScope = globalThis as typeof globalThis & {
  MonacoEnvironment?: {
    getWorker(moduleId: string, label: string): Worker;
  };
};

workerScope.MonacoEnvironment = {
  getWorker(_moduleId, label) {
    if (label === "json") return new JsonWorker();
    return new EditorWorker();
  },
};

const MINI_C = "mini-c";
let languageRegistered = false;

function registerMiniCLanguage() {
  if (languageRegistered) return;
  languageRegistered = true;
  monaco.languages.register({
    id: MINI_C,
    extensions: [".mc"],
    aliases: ["mini-C", "mini-c"],
  });
  monaco.languages.setLanguageConfiguration(MINI_C, {
    brackets: [
      ["{", "}"],
      ["(", ")"],
    ],
    autoClosingPairs: [
      { open: "{", close: "}" },
      { open: "(", close: ")" },
    ],
    surroundingPairs: [
      { open: "{", close: "}" },
      { open: "(", close: ")" },
    ],
  });
  monaco.languages.setMonarchTokensProvider(MINI_C, {
    keywords: [
      "int",
      "if",
      "else",
      "while",
      "read",
      "write",
    ],
    operators: [
      "+",
      "-",
      "*",
      "/",
      "<",
      ">",
      "<=",
      ">=",
      "==",
      "!=",
      "=",
    ],
    tokenizer: {
      root: [
        [/[a-zA-Z_][a-zA-Z0-9_]*/, { cases: { "@keywords": "keyword", "@default": "identifier" } }],
        [/[0-9]+/, "number"],
        [/<=|>=|==|!=|[+\-*/<>=]/, "operator"],
        [/[(){};]/, "delimiter"],
        [/[ \t\r\n]+/, "white"],
        [/@/, "invalid"],
      ],
    },
  });
}

function defineTheme() {
  monaco.editor.defineTheme("mini-c-light", {
    base: "vs",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "0b6e65", fontStyle: "bold" },
      { token: "number", foreground: "b45309" },
      { token: "operator", foreground: "375a7f" },
      { token: "delimiter", foreground: "64748b" },
      { token: "comment", foreground: "6b7f8c", fontStyle: "italic" },
      { token: "invalid", foreground: "b42318", fontStyle: "underline" },
    ],
    colors: {
      "editor.background": "#fbfdfd",
      "editor.foreground": "#172b34",
      "editorLineNumber.foreground": "#8aa0aa",
      "editorLineNumber.activeForeground": "#0b6e65",
      "editor.lineHighlightBackground": "#eef7f5",
      "editor.selectionBackground": "#cce9e4",
      "editor.inactiveSelectionBackground": "#e0f1ee",
      "editorCursor.foreground": "#0b6e65",
      "editorIndentGuide.background1": "#e4edef",
      "editorIndentGuide.activeBackground1": "#b8d6d2",
    },
  });
}

export interface EditorAdapter {
  setFile(file: FileKey): void;
  syncFiles(files: Readonly<Files>): void;
  focus(start: Pos | null): void;
  dispose(): void;
}

export function createLocalEditor(
  container: HTMLElement,
  initialFiles: Readonly<Files>,
  initialFile: FileKey,
  onEdit: (file: FileKey, text: string) => void,
): EditorAdapter {
  registerMiniCLanguage();
  defineTheme();

  const models = new Map<FileKey, monaco.editor.ITextModel>();
  const positions = new Map<FileKey, monaco.Position>();
  let currentFile = initialFile;
  let switching = false;
  let syncing = false;

  function createModel(file: FileKey) {
    const model = monaco.editor.createModel(
      initialFiles[file],
      file === "source" ? MINI_C : "json",
      monaco.Uri.parse(`inmemory://mini-c/${file}`),
    );
    models.set(file, model);
    return model;
  }

  const initialModel = createModel(initialFile);
  for (const file of ["source", "lexer.json", "grammar.json"] as const) {
    if (file !== initialFile) createModel(file);
  }

  const editor = monaco.editor.create(container, {
    model: initialModel,
    theme: "mini-c-light",
    automaticLayout: true,
    ariaLabel: "mini-C 源码与规则编辑器",
    fontFamily:
      '"Cascadia Code", "JetBrains Mono", Consolas, "Courier New", monospace',
    fontSize: 14,
    lineHeight: 22,
    minimap: { enabled: false },
    padding: { top: 14, bottom: 14 },
    scrollBeyondLastLine: false,
    smoothScrolling: true,
    wordWrap: "off",
    tabSize: 2,
    insertSpaces: true,
    bracketPairColorization: { enabled: true },
    guides: { bracketPairs: true, indentation: true },
    fixedOverflowWidgets: true,
    renderLineHighlight: "all",
    overviewRulerBorder: false,
  });

  const contentSubscription = editor.onDidChangeModelContent(() => {
    if (switching || syncing) return;
    onEdit(currentFile, editor.getValue());
  });
  const cursorSubscription = editor.onDidChangeCursorPosition((event) => {
    positions.set(currentFile, event.position);
  });

  return {
    setFile(file) {
      if (file === currentFile) return;
      const next = models.get(file);
      if (!next) return;
      const current = editor.getPosition();
      if (current) positions.set(currentFile, current);
      switching = true;
      currentFile = file;
      editor.setModel(next);
      const remembered = positions.get(file);
      if (remembered) editor.setPosition(remembered);
      switching = false;
    },
    syncFiles(files) {
      syncing = true;
      try {
        for (const [file, model] of models) {
          if (model.getValue() !== files[file]) model.setValue(files[file]);
        }
      } finally {
        syncing = false;
      }
    },
    focus(start) {
      if (!start) return;
      const model = models.get(currentFile);
      if (!model) return;
      const [requestedLine, requestedColumn] = start;
      const lineNumber = Math.max(
        1,
        Math.min(model.getLineCount(), Math.trunc(requestedLine)),
      );
      const column = Math.max(
        1,
        Math.min(
          model.getLineMaxColumn(lineNumber),
          Math.trunc(requestedColumn),
        ),
      );
      const position = new monaco.Position(lineNumber, column);
      editor.setPosition(position);
      editor.revealPositionInCenterIfOutsideViewport(position);
      positions.set(currentFile, position);
      editor.focus();
    },
    dispose() {
      contentSubscription.dispose();
      cursorSubscription.dispose();
      editor.dispose();
      for (const model of models.values()) model.dispose();
      models.clear();
    },
  };
}
