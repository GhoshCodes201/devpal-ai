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

  const systemPrompt = vscode.workspace
    .getConfiguration('devpal')
    .get<string>('systemPrompt', '');

  const chatViewProvider = new ChatViewProvider(
    context,
    getProvider,
    systemPrompt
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
      await vscode.commands.executeCommand('devpal.chatView.focus');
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

  const model = getProvider().modelName();
  const provider = getProvider().displayName;
  if (model || provider) {
    statusBarItem.text = `$(comment-discussion) DevPal: ${provider}${model ? ` · ${model}` : ''}`;
  }
}

export function deactivate(): void {}
