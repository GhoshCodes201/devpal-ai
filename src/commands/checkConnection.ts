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
      let provider: LLMProvider;
      let model: string;
      try {
        provider = getProvider();
        model = provider.modelName();
      } catch (err) {
        void vscode.window.showErrorMessage(friendlyError(err));
        return;
      }

      const displayName = provider.displayName;
      try {
        await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `DevPal: checking connection (${displayName} · ${model || 'no model'})...`,
            cancellable: false,
          },
          async () => {
            await provider.ping();
          }
        );
        void vscode.window.showInformationMessage(
          `DevPal is connected via ${displayName} (model: ${model || 'none'}). You are good to go!`
        );
      } catch (err) {
        void vscode.window.showErrorMessage(friendlyError(err, model));
      }
    }
  );
}
