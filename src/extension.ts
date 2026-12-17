import * as vscode from 'vscode';
import { ChatViewProvider } from './chat/chatViewProvider';
import { registerCheckConnectionCommand } from './commands/checkConnection';
import { registerExplainCommand } from './commands/explain';
import { registerFixErrorCommand } from './commands/fixError';
import { registerInstallModelCommand } from './commands/installModel';
import { registerSetApiKeyCommand } from './commands/setApiKey';
import { createProvider } from './providers';

export function activate(context: vscode.ExtensionContext): void {
  const getProvider = () => createProvider(context);

  const getSystemPrompt = () =>
    vscode.workspace
      .getConfiguration('devpal')
      .get<string>('systemPrompt', '') ?? '';

  const chatViewProvider = new ChatViewProvider(
    context,
    getProvider,
    getSystemPrompt
  );

  const statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
    100
  );
  statusBarItem.text = '$(comment-discussion) DevPal';
  statusBarItem.tooltip = 'DevPal AI — open chat';
  statusBarItem.command = 'devpal.focusChat';
  statusBarItem.show();

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      ChatViewProvider.viewType,
      chatViewProvider,
      { webviewOptions: { retainContextWhenHidden: true } }
    ),
    vscode.commands.registerCommand('devpal.focusChat', async () => {
      try {
        await vscode.commands.executeCommand(
          'vscode.view.show',
          ChatViewProvider.viewType,
          { focus: true }
        );
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        void vscode.window.showErrorMessage(
          `DevPal: Could not open the chat view. ${reason}`
        );
      }
    }),
    registerExplainCommand(context, chatViewProvider),
    registerFixErrorCommand(context, chatViewProvider),
    registerCheckConnectionCommand(context, getProvider),
    registerInstallModelCommand(context, getProvider),
    registerSetApiKeyCommand(context),
    vscode.commands.registerCommand('devpal.clearChat', () => {
      chatViewProvider.clear();
    }),
    statusBarItem
  );

  try {
    const providerInstance = getProvider();
    const model = providerInstance.modelName();
    const providerName = providerInstance.displayName;
    statusBarItem.text = `$(comment-discussion) DevPal: ${providerName}${model ? ` · ${model}` : ''}`;
  } catch {
    // status bar already shows default text
  }
}

export function deactivate(): void {}
