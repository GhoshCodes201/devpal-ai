import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { LLMProvider } from '../providers/provider';
import { friendlyError } from '../providers';
import { buildContextPrompt, gatherContext } from './context';
import { Session } from './session';

interface DevPalWebview {
  type:
    | 'ready'
    | 'sendMessage'
    | 'clearChat';
  text?: string;
}

export class ChatViewProvider implements vscode.WebviewViewProvider {
  static readonly viewType = 'devpal.chatView';

  private view?: vscode.WebviewView;
  private session: Session;
  private pending: string[] = [];
  private ready = false;

  constructor(
    private readonly ctx: vscode.ExtensionContext,
    private readonly getProvider: () => LLMProvider,
    systemPrompt?: string
  ) {
    this.session = new Session(systemPrompt);
  }

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = { enableScripts: true };
    webviewView.webview.html = this.getHtml();

    webviewView.webview.onDidReceiveMessage(async (msg: DevPalWebview) => {
      switch (msg.type) {
        case 'ready':
          this.ready = true;
          this.postToWebview({ type: 'systemInfo', text: this.describeBackend() });
          this.flushPending();
          break;
        case 'sendMessage':
          if (msg.text?.trim()) {
            await this.handleUserMessage(msg.text);
          }
          break;
        case 'clearChat':
          this.session.clear();
          break;
      }
    });
  }

  getHtml(): string {
    const nonce = getNonce();
    const appPath = path.join(this.ctx.extensionPath, 'dist', 'webview', 'app.js');
    const cssPath = path.join(this.ctx.extensionPath, 'dist', 'webview', 'styles.css');
    let app = '';
    let css = '';
    try {
      app = fs.readFileSync(appPath, 'utf8');
      css = fs.readFileSync(cssPath, 'utf8');
    } catch (err) {
      app = `console.error('DevPal: build missing. Run \`npm run compile\`.')`;
      css = 'body { font-family: sans-serif; }';
    }

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<title>DevPal AI</title>
<style>${css}</style>
</head>
<body>
<div id="root">
  <header id="header">
    <span id="title">DevPal AI</span>
    <button id="clear" title="Clear chat" aria-label="Clear chat">&times;</button>
  </header>
  <div id="messages" role="log" aria-live="polite"></div>
  <div id="chips"></div>
  <form id="form">
    <textarea id="input" rows="1" placeholder="Ask me anything about your code..." autocomplete="off"></textarea>
    <button id="send" type="submit" title="Send">&#9654;</button>
  </form>
  <footer id="status">DevPal AI</footer>
</div>
<script nonce="${nonce}">${app}</script>
</body>
</html>`;
  }

  async revealAndSend(text: string): Promise<void> {
    if (this.ready) {
      this.postToWebview({ type: 'userMessage', text });
      return;
    }
    this.pending.push(text);
    if (!this.view) {
      await vscode.commands.executeCommand('devpal.chatView.focus');
    }
  }

  clear(): void {
    this.session.clear();
    this.postToWebview({ type: 'clearUi' });
  }

  private flushPending(): void {
    const queued = this.pending.splice(0);
    for (const text of queued) {
      this.postToWebview({ type: 'userMessage', text });
    }
  }

  private async handleUserMessage(text: string): Promise<void> {
    const context = gatherContext();
    const contextPrompt = buildContextPrompt(context);
    const finalPrompt = contextPrompt
      ? `${contextPrompt}\n\n${text}`
      : text;

    this.session.addUser(finalPrompt);
    this.postToWebview({ type: 'streamStart' });

    let model = '';
    try {
      const provider = this.getProvider();
      model = provider.modelName();
      const stream = vscode.workspace
        .getConfiguration('devpal')
        .get<boolean>('streamResponses', true);
      let fullText = '';
      const response = await provider.streamChat(
        this.session.toAPI(),
        (chunk) => {
          fullText += chunk.content;
          this.postToWebview({ type: 'streamChunk', fullText });
        },
        stream
      );

      if (!fullText && response) {
        fullText = response;
        this.postToWebview({ type: 'streamChunk', fullText });
      }
      if (!fullText) {
        throw new Error('The AI returned an empty answer.');
      }

      this.session.addAssistant(fullText);
      this.postToWebview({ type: 'streamEnd' });
    } catch (err) {
      this.postToWebview({ type: 'error', message: friendlyError(err, model) });
    }
  }

  private describeBackend(): string {
    try {
      const provider = this.getProvider();
      return `${provider.displayName} · ${provider.modelName() || 'no model set'}`;
    } catch {
      return 'Backend not configured. Open Settings > DevPal.';
    }
  }

  private postToWebview(msg: Record<string, unknown>): void {
    void this.view?.webview.postMessage(msg);
  }
}

function getNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let nonce = '';
  for (let i = 0; i < 32; i++) {
    nonce += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return nonce;
}
