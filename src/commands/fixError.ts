import * as vscode from 'vscode';
import { ChatViewProvider } from '../chat/chatViewProvider';

export function registerFixErrorCommand(
  context: vscode.ExtensionContext,
  chatView: ChatViewProvider
): vscode.Disposable {
  return vscode.commands.registerCommand('devpal.fixError', async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      void vscode.window.showInformationMessage(
        'Open a file with an error first.'
      );
      return;
    }

    const uri = editor.document.uri;
    const position = editor.selection.active;

    const cursorLine = editor.document.lineAt(position.line);
    const problems = vscode.languages.getDiagnostics(uri).filter((d) => {
      if (d.range.contains(position)) {
        return true;
      }
      if (d.range.start.line === position.line) {
        return true;
      }
      return d.range.end.isAfter(cursorLine.range.start) &&
        d.range.start.isBefore(cursorLine.range.end);
    });

    const diagnostic = problems[0];
    if (!diagnostic) {
      void vscode.window.showInformationMessage(
        'No error found at the cursor. Move your cursor onto a red or yellow squiggle (a VS Code error/warning) and try again.'
      );
      return;
    }

    const line = editor.document.lineAt(diagnostic.range.start.line);
    const lineText = line.text.trim();
    const language = editor.document.languageId;

    const start = Math.max(0, diagnostic.range.start.line - 3);
    const end = Math.min(
      editor.document.lineCount - 1,
      diagnostic.range.end.line + 3
    );
    const endLine = editor.document.lineAt(end);
    const surrounding = editor.document
      .getText(new vscode.Range(start, 0, end, endLine.text.length))
      .slice(0, 6000);

    const severity =
      vscode.DiagnosticSeverity[diagnostic.severity] ?? 'Problem';

    const prompt = `I have a ${severity.toLowerCase()} in my ${language} code and need help fixing it.

Problem message: ${diagnostic.message}
It is on line ${diagnostic.range.start.line + 1}: ${lineText}

Here is the code around the error:

\`\`\`${language}
${surrounding}
\`\`\`

Explain the cause in simple words, then give me the fixed code.`;

    try {
      await chatView.revealAndSend(prompt);
    } catch {
      void vscode.window.showErrorMessage('DevPal: Failed to send the error to chat.');
    }
  });
}
