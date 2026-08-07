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
      const tokenSource = new vscode.CancellationTokenSource();

      const ok = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `DevPal: checking connection (${provider.displayName} · ${model || 'no model'})...`,
          cancellable: true,
        },
        async (_progress, token) => {
          token.onCancellationRequested(() => tokenSource.cancel());
          return provider.ping();
        }
      );

      if (ok) {
        void vscode.window.showInformationMessage(
          `DevPal is connected via ${provider.displayName} (model: ${model || 'none'}). You are good to go!`
        );
      } else {
        void vscode.window.showErrorMessage(
          friendlyError(
            new Error('DevPal could not reach the AI backend. Open Settings > DevPal to fix the configuration.')
          )
        );
      }
    }
  );
}
