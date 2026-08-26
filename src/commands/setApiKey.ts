import * as vscode from 'vscode';
import { API_KEY_SECRET } from '../providers';

export function registerSetApiKeyCommand(
  context: vscode.ExtensionContext
): vscode.Disposable {
  return vscode.commands.registerCommand('devpal.setApiKey', async () => {
    let current = '';
    try {
      current = (await context.secrets.get(API_KEY_SECRET)) ?? '';
    } catch {
      void vscode.window.showErrorMessage('DevPal: Could not read stored API key.');
      return;
    }

    const value = await vscode.window.showInputBox({
      title: 'DevPal: Set API key',
      password: true,
      placeHolder: 'sk-...',
      value: current,
      prompt:
        'The key is stored securely in VS Code secret storage and never written to settings.json.',
    });

    if (value === undefined) {
      return;
    }
    if (!value.trim()) {
      try {
        await context.secrets.delete(API_KEY_SECRET);
      } catch {
        void vscode.window.showErrorMessage('DevPal: Could not delete stored API key.');
        return;
      }
      void vscode.window.showInformationMessage('API key removed.');
      return;
    }

    try {
      await context.secrets.store(API_KEY_SECRET, value.trim());
    } catch {
      void vscode.window.showErrorMessage('DevPal: Could not save API key. Check your OS keychain.');
      return;
    }
    void vscode.window.showInformationMessage(
      'API key saved. Run "DevPal: Check AI connection" to test it.'
    );
  });
}
