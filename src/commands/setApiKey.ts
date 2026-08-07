import * as vscode from 'vscode';
import { API_KEY_SECRET } from '../providers';

export function registerSetApiKeyCommand(
  context: vscode.ExtensionContext
): vscode.Disposable {
  return vscode.commands.registerCommand('devpal.setApiKey', async () => {
    const current = (await context.secrets.get(API_KEY_SECRET)) ?? '';
    const value = await vscode.window.showInputBox({
      title: 'DevPal: Set API key',
      password: true,
      placeHolder: 'sk-...',
      value: current || '',
      prompt:
        'The key is stored securely in VS Code secret storage and never written to settings.json.',
    });

    if (value === undefined) {
      return;
    }
    if (!value.trim()) {
      await context.secrets.delete(API_KEY_SECRET);
      void vscode.window.showInformationMessage('API key removed.');
      return;
    }

    await context.secrets.store(API_KEY_SECRET, value.trim());
    void vscode.window.showInformationMessage(
      'API key saved. Run "DevPal: Check AI connection" to test it.'
    );
  });
}
