import * as vscode from 'vscode';

const MAX_FILE_LINES = 400;

export interface CodeContext {
  filePath?: string;
  language?: string;
  selection?: string;
  diagnostics: string[];
  fileContent?: string;
  _lineCount?: number;
}

export function gatherContext(): CodeContext {
  const editor = vscode.window.activeTextEditor;
  const ctx: CodeContext = { diagnostics: [] };

  if (!editor) {
    return ctx;
  }

  ctx.filePath = editor.document.fileName;
  ctx.language = editor.document.languageId;

  if (!editor.selection.isEmpty) {
    ctx.selection = editor.document.getText(editor.selection);
  }

  const content = editor.document.getText();
  if (content.trim()) {
    const lines = content.split('\n');
    ctx.fileContent = lines.slice(0, MAX_FILE_LINES).join('\n');
    ctx._lineCount = lines.length;
  }

  ctx.diagnostics = collectDiagnostics(editor);
  return ctx;
}

function collectDiagnostics(editor: vscode.TextEditor): string[] {
  const out: string[] = [];
  const all = vscode.languages.getDiagnostics(editor.document.uri);
  const problems = all.filter(
    (d) => d.severity <= vscode.DiagnosticSeverity.Warning
  );
  for (const p of problems.slice(0, 10)) {
    try {
      const severity =
        vscode.DiagnosticSeverity[p.severity] ?? 'Unknown';
      const line = editor.document.lineAt(p.range.start.line).text.trim();
      out.push(`${severity}: ${p.message} (line ${p.range.start.line + 1}: ${line})`);
    } catch {
      // lineAt may fail if document changed since diagnostics were computed
    }
  }
  return out;
}

export function buildContextPrompt(ctx: CodeContext): string {
  if (!ctx.filePath && !ctx.selection && !ctx.fileContent && ctx.diagnostics.length === 0) {
    return '';
  }

  const parts: string[] = [];
  parts.push('Here is what I see in your editor right now:');
  parts.push(`- Current file: ${ctx.filePath ?? 'none'}`);
  parts.push(`- Language: ${ctx.language ?? 'unknown'}`);

  if (ctx.selection && ctx.selection.trim()) {
    parts.push(`- Selected code:\n\`\`\`\n${ctx.selection}\n\`\`\``);
  }

  if (ctx.fileContent && ctx.fileContent.trim()) {
    const lineCount = (ctx as CodeContext & { _lineCount?: number })._lineCount;
    const truncated = lineCount != null && lineCount > MAX_FILE_LINES;
    const note = truncated ? ` (first ${MAX_FILE_LINES} lines)` : '';
    parts.push(
      `- Current file content${note}:\n\`\`\`${ctx.language ?? ''}\n${ctx.fileContent}\n\`\`\``
    );
  }

  if (ctx.diagnostics.length > 0) {
    parts.push(
      `- Errors/problems detected by VS Code:\n${ctx.diagnostics
        .map((d) => `  * ${d}`)
        .join('\n')}`
    );
  }

  parts.push('');
  parts.push('Use this context to answer my question.');
  return parts.join('\n');
}
