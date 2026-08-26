import * as vscode from 'vscode';
import { ChatViewProvider } from '../chat/chatViewProvider';

export function registerExplainCommand(
  context: vscode.ExtensionContext,
  chatView: ChatViewProvider
): vscode.Disposable {
  return vscode.commands.registerCommand('devpal.explain', async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      void vscode.window.showInformationMessage(
        'Open a file first, then try "Explain this code" again.'
      );
      return;
    }

    const text = editor.selection.isEmpty
      ? editor.document.getText()
      : editor.document.getText(editor.selection);

    if (!text.trim()) {
      void vscode.window.showInformationMessage(
        'Select some code (or open a file) and try again.'
      );
      return;
    }

    const language = editor.document.languageId;
    const snippet = text.trim().slice(0, 6000);
    const prompt = `Please explain the following ${language} code in plain, simple English. Tell me what it does step by step, and point out anything that could be a problem:\n\n\`\`\`${language}\n${snippet}\n\`\`\``;

    try {
      await chatView.revealAndSend(prompt);
    } catch {
      void vscode.window.showErrorMessage('DevPal: Failed to send the code to chat.');
    }
  });
}
