import * as vscode from 'vscode';
import { LLMProvider } from '../providers/provider';
import { friendlyError } from '../providers';

export function registerCheckConnectionCommand(
  context: vscode.ExtensionContext,
  getProvider: () => LLMProvider
): vscode.Disposable {
  return vscode.commands.registerCommand(
    'devpal.checkConnection',
    async () => {
      const provider = getProvider();
      const model = provider.modelName();

      try {
        await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `DevPal: checking connection (${provider.displayName} · ${model || 'no model'})...`,
            cancellable: false,
          },
          async () => {
            await provider.ping();
          }
        );
        void vscode.window.showInformationMessage(
          `DevPal is connected via ${provider.displayName} (model: ${model || 'none'}). You are good to go!`
        );
      } catch (err) {
        void vscode.window.showErrorMessage(friendlyError(err, model));
      }
    }
  );
}
