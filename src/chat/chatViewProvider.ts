import * as vscode from 'vscode';
import * as crypto from 'crypto';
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
    | 'displayUserMessage'
    | 'clearChat'
    | 'stop'
    | 'dismissSetup';
  text?: string;
}

interface BackendInfo {
  text: string;
  status: 'ok' | 'error';
}

export class ChatViewProvider implements vscode.WebviewViewProvider {
  static readonly viewType = 'devpal.chatView';

  private view?: vscode.WebviewView;
  private session: Session;
  private pending: string[] = [];
  private ready = false;
  private controller?: AbortController;
  private processing = false;
  private queue: string[] = [];
  private generation = 0;

  constructor(
    private readonly ctx: vscode.ExtensionContext,
    private readonly getProvider: () => LLMProvider,
    private readonly getSystemPrompt?: () => string
  ) {
    this.session = new Session(typeof getSystemPrompt === 'function' ? getSystemPrompt() : undefined);
  }

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = { enableScripts: true };
    webviewView.webview.html = this.getHtml();

    webviewView.webview.onDidReceiveMessage(async (msg: DevPalWebview) => {
      switch (msg.type) {
        case 'ready':
          this.ready = true;
          this.postToWebview({
            type: 'systemInfo',
            ...this.describeBackend(),
          });
          this.flushPending();
          break;
        case 'sendMessage':
          if (msg.text?.trim()) {
            this.enqueue(msg.text);
          }
          break;
        case 'clearChat':
          this.clear();
          break;
        case 'stop':
          this.controller?.abort();
          break;
        case 'dismissSetup':
          void this.ctx.workspaceState.update('devpal.setupDismissed', true);
          break;
      }
    });
  }

  getHtml(): string {
    const nonce = getNonce();
    const setupDismissed = this.ctx.workspaceState.get<boolean>('devpal.setupDismissed', false);
    const appPath = path.join(this.ctx.extensionPath, 'dist', 'webview', 'app.js');
    const cssPath = path.join(this.ctx.extensionPath, 'dist', 'webview', 'styles.css');
    let app = '';
    let css = '';
    try {
      app = fs.readFileSync(appPath, 'utf8');
      css = fs.readFileSync(cssPath, 'utf8');
    } catch {
      return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';">
<title>DevPal AI</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 0; padding: 24px; background: #1e1e1e; color: #cccccc; }
  .build-error { max-width: 640px; }
  code { background: #333; padding: 2px 4px; border-radius: 3px; }
</style>
</head>
<body>
  <div class="build-error">
    <strong>DevPal: build files are missing.</strong>
    <p>Expected <code>dist/webview/app.js</code> and <code>dist/webview/styles.css</code> next to the extension.</p>
    <p>Run <code>npm run compile</code> in the extension folder, then reload the window.</p>
  </div>
</body>
</html>`;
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
    <div class="brand">
      <span class="logo" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="dp-grad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
              <stop stop-color="#818cf8"/>
              <stop offset="0.5" stop-color="#a78bfa"/>
              <stop offset="1" stop-color="#22d3ee"/>
            </linearGradient>
          </defs>
          <path d="M12 2l2.4 6.1 6.1 2.4-6.1 2.4L12 19l-2.4-6.1L3.5 10.5l6.1-2.4L12 2z" fill="url(#dp-grad)"/>
        </svg>
      </span>
      <span id="title">DevPal <span class="grad">AI</span></span>
    </div>
    <div class="header-actions">
      <span id="conn" class="conn" role="status" aria-live="polite">
        <span class="conn-dot" aria-hidden="true"></span>
        <span class="conn-label">Connecting&hellip;</span>
      </span>
      <button id="clear" title="Clear chat" aria-label="Clear chat">
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 3v1H4v2h16V4h-5V3H9zM6 8l1 12h10l1-12H6zm3.2 2h1.6l-.4 8H9.6l-.4-8zm4.4 0h1.6l-.4 8H14l-.4-8z" fill="currentColor"/>
        </svg>
      </button>
    </div>
  </header>
  <div id="messages" role="log" aria-live="polite"></div>
  <div id="chips" role="presentation"></div>
  <form id="form">
    <textarea id="input" rows="1" placeholder="Ask me anything about your code&hellip;" autocomplete="off" aria-label="Message DevPal"></textarea>
    <button id="send" type="submit" title="Send" aria-label="Send">
      <svg id="send-icon" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3.4 20.4L20.8 12 3.4 3.6l.1 6.5L15 12l-11.5 1.9 0 6.5z" fill="currentColor"/>
      </svg>
    </button>
  </form>
  <footer id="status" role="status" aria-live="polite">DevPal AI</footer>
</div>
<script nonce="${nonce}">window.__setupDismissed=${setupDismissed ? 'true' : 'false'};</script>
<script nonce="${nonce}">${app}</script>
</body>
</html>`;
  }

  async revealAndSend(text: string): Promise<void> {
    if (!this.view || !this.ready) {
      this.pending.push(text);
      if (!this.view) {
        await vscode.commands.executeCommand(
          'vscode.view.show',
          ChatViewProvider.viewType,
          { focus: true }
        );
      }
      return;
    }
    this.postToWebview({ type: 'displayUserMessage', text });
    this.enqueue(text);
  }

  clear(): void {
    const prompt = this.getSystemPrompt?.();
    this.generation++;
    this.queue.length = 0;
    this.pending.length = 0;
    this.controller?.abort();
    this.session = new Session(prompt);
    this.postToWebview({ type: 'clearUi' });
  }

  private enqueue(text: string): void {
    this.queue.push(text);
    this.runQueue();
  }

  private runQueue(): void {
    if (this.processing) {
      return;
    }
    this.processing = true;
    void (async () => {
      try {
        while (this.queue.length > 0) {
          const text = this.queue.shift()!;
          try {
            await this.handleUserMessage(text);
          } catch (err) {
            this.postToWebview({ type: 'error', message: friendlyError(err) });
          }
        }
      } finally {
        this.processing = false;
      }
    })();
  }

  private flushPending(): void {
    const queued = this.pending.splice(0);
    for (const text of queued) {
      this.postToWebview({ type: 'displayUserMessage', text });
      this.enqueue(text);
    }
  }

  private async handleUserMessage(text: string): Promise<void> {
    const generation = this.generation;

    const context = gatherContext();
    const contextPrompt = buildContextPrompt(context);
    const finalPrompt = contextPrompt
      ? `${contextPrompt}\n\n${text}`
      : text;

    this.session.addUser(finalPrompt);
    this.postToWebview({ type: 'streamStart' });

    const controller = new AbortController();
    this.controller = controller;

    let model = '';
    let fullText = '';
    let aborted = false;
    try {
      const provider = this.getProvider();
      model = provider.modelName();
      const stream = vscode.workspace
        .getConfiguration('devpal')
        .get<boolean>('streamResponses', true);
      const response = await provider.streamChat(
        this.session.toAPI(),
        (chunk) => {
          fullText += chunk.content;
          this.postToWebview({ type: 'streamChunk', fullText });
        },
        stream,
        controller.signal
      );

      if (!fullText && response) {
        fullText = response;
        this.postToWebview({ type: 'streamChunk', fullText });
      }
      if (!fullText && !controller.signal.aborted) {
        throw new Error('The AI returned an empty answer.');
      }
    } catch (err) {
      if (controller.signal.aborted) {
        aborted = true;
      } else {
        this.postToWebview({ type: 'error', message: friendlyError(err, model) });
      }
    } finally {
      this.controller = undefined;
    }

    const stillCurrent = generation === this.generation;
    if (aborted || controller.signal.aborted) {
      this.postToWebview({ type: 'streamStopped', fullText });
      if (fullText.trim() && stillCurrent) {
        this.session.addAssistant(fullText);
      }
    } else if (fullText.trim() && stillCurrent) {
      this.session.addAssistant(fullText);
      this.postToWebview({ type: 'streamEnd', fullText });
    }
  }

  private describeBackend(): BackendInfo {
    try {
      const provider = this.getProvider();
      const model = provider.modelName();
      if (!model) {
        return {
          text: 'No model set',
          status: 'error',
        };
      }
      return {
        text: `${provider.displayName} · ${model}`,
        status: 'ok',
      };
    } catch {
      return {
        text: 'Backend not configured',
        status: 'error',
      };
    }
  }

  private postToWebview(msg: Record<string, unknown>): void {
    void this.view?.webview.postMessage(msg);
  }
}

function getNonce(): string {
  return crypto.randomBytes(24).toString('base64');
}
