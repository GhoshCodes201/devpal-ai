import * as vscode from 'vscode';
import { LLMProvider } from '../providers/provider';

export function registerInstallModelCommand(
  context: vscode.ExtensionContext,
  getProvider: () => LLMProvider
): vscode.Disposable {
  return vscode.commands.registerCommand('devpal.installModel', async () => {
    const provider = getProvider();
    const model = provider.modelName();

    if (provider.displayName !== 'Ollama (local)') {
      void vscode.window.showInformationMessage(
        'This command installs local Ollama models. Switch "Devpal > Provider" to ollama if you want to use it.'
      );
      return;
    }
    if (!model) {
      void vscode.window.showInformationMessage(
        'No model is configured. Open Settings > DevPal and set the "Ollama: Model".'
      );
      return;
    }

    const answer = await vscode.window.showInformationMessage(
      `Download model "${model}" with Ollama? This may take a few minutes and needs some disk space.`,
      { modal: true },
      'Download'
    );
    if (answer !== 'Download') {
      return;
    }

    const terminal = vscode.window.createTerminal({
      name: 'DevPal: Install model',
      message: `Downloading ${model} via ollama pull...`,
    });
    terminal.show(true);
    terminal.sendText(`ollama pull "${model.replace(/"/g, '\\"')}"`);

    void vscode.window.showInformationMessage(
      `Downloading "${model}". When it finishes, run "DevPal: Check AI connection" to confirm.`
    );
  });
}
