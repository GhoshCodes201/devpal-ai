'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const bundlePath = path.join(__dirname, '.build', 'extension.cjs');

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function waitFor(predicate, label, timeout = 5000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (predicate()) {
        resolve();
        return;
      }
      if (Date.now() - started > timeout) {
        reject(new Error(`Timed out waiting for ${label}`));
        return;
      }
      setTimeout(tick, 10);
    };
    tick();
  });
}

function lastUserText(payload) {
  for (let i = payload.messages.length - 1; i >= 0; i -= 1) {
    if (payload.messages[i].role === 'user') {
      return payload.messages[i].content;
    }
  }
  return '';
}

async function main() {
  await esbuild.build({
    entryPoints: [path.join(root, 'src', 'extension.ts')],
    outfile: bundlePath,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    alias: { vscode: path.join(__dirname, 'vscode-mock.mjs') },
    logLevel: 'warning',
  });

  const extension = require(bundlePath);
  const { state, vscode } = globalThis.__devpalMock;

  const requests = state.requests;
  const server = http.createServer((req, res) => {
    if (req.method !== 'POST' || !req.url.endsWith('/chat/completions')) {
      res.writeHead(404);
      res.end('not found');
      return;
    }

    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      const payload = JSON.parse(body);
      requests.push(payload);
      const delayMs = state.delays[requests.length - 1] ?? 100;
      const answer = `Echo: ${lastUserText(payload)}`;

      setTimeout(() => {
        if (payload.stream) {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          });
          for (let i = 0; i < answer.length; i += 4) {
            res.write(
              `data: ${JSON.stringify({
                choices: [{ delta: { content: answer.slice(i, i + 4) } }],
              })}\n\n`
            );
          }
          res.write('data: [DONE]\n\n');
          res.end();
        } else {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ choices: [{ message: { content: answer } }] }));
        }
      }, delayMs);
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  const context = {
    subscriptions: [],
    extensionPath: root,
    workspaceState: vscode.workspace.workspaceState,
    secrets: vscode.workspace.secrets,
  };

  const openView = (provider) => {
    const messages = [];
    let onMessage;
    const view = {
      webview: {
        options: undefined,
        html: '',
        postMessage: (msg) => messages.push(msg),
        onDidReceiveMessage: (callback) => {
          onMessage = callback;
          return { dispose() {} };
        },
      },
    };
    provider.resolveWebviewView(view);
    return {
      messages,
      send: (msg) => onMessage(msg),
    };
  };

  try {
    state.config.devpal = {
      provider: 'ollama',
      ollama: {
        baseUrl: `http://127.0.0.1:${port}/v1`,
        model: 'test-model',
      },
      api: { baseUrl: '', model: '' },
      streamResponses: false,
      maxTokens: 128,
      systemPrompt: '',
    };
    state.delays.length = 0;
    requests.length = 0;
    state.infoMessages.length = 0;
    state.errorMessages.length = 0;
    state.activeTextEditor = undefined;

    await extension.activate(context);

    const provider = state.webviewProviders.get('devpal.chatView');
    assert.ok(provider, 'webview provider is registered');

    await vscode.commands.executeCommand('devpal.focusChat');
    assert.deepEqual(state.lastViewShow, [
      'devpal.chatView',
      { focus: true },
    ]);

    state.failViewShow = true;
    state.errorMessages.length = 0;
    await vscode.commands.executeCommand('devpal.focusChat');
    await waitFor(() => state.errorMessages.length === 1, 'focus error message');
    assert.match(state.errorMessages[0][0], /Could not open the chat view/);
    state.failViewShow = false;
    state.errorMessages.length = 0;

    const chat = openView(provider);
    chat.send({ type: 'ready' });
    await waitFor(
      () => chat.messages.some((msg) => msg.type === 'systemInfo'),
      'system info'
    );
    const info = chat.messages.find((msg) => msg.type === 'systemInfo');
    assert.equal(info.status, 'ok');
    assert.match(info.text, /test-model/);

    await vscode.commands.executeCommand('devpal.checkConnection');
    await waitFor(
      () =>
        state.infoMessages.some((args) => String(args[0]).includes('connected')),
      'connection success message'
    );
    assert.equal(state.errorMessages.length, 0);

    state.config.devpal.streamResponses = true;
    state.requests.length = 0;
    state.delays.length = 0;
    state.delays.push(800, 100);
    chat.send({ type: 'clearChat' });
    chat.messages.length = 0;
    chat.send({ type: 'sendMessage', text: 'first' });
    chat.send({ type: 'sendMessage', text: 'second' });

    await waitFor(
      () => chat.messages.filter((msg) => msg.type === 'streamEnd').length === 2,
      'two streamed answers',
      6000
    );
    const ends = chat.messages.filter((msg) => msg.type === 'streamEnd');
    assert.equal(ends[0].fullText, 'Echo: first');
    assert.equal(ends[1].fullText, 'Echo: second');
    assert.deepEqual(
      requests.slice(-2).map(lastUserText),
      ['first', 'second']
    );

    state.requests.length = 0;
    state.delays.length = 0;
    state.delays.push(800, 100);
    chat.send({ type: 'clearChat' });
    chat.messages.length = 0;
    chat.send({ type: 'sendMessage', text: 'first' });
    await delay(150);
    state.activeTextEditor = {
      document: {
        fileName: '/tmp/example.js',
        languageId: 'javascript',
        getText: () => 'const a = 1;',
        lineAt: () => ({ text: 'const a = 1;' }),
        uri: vscode.Uri.file('/tmp/example.js'),
      },
      selection: {
        active: { line: 0, character: 0 },
        isEmpty: true,
        start: { line: 0, character: 0 },
        end: { line: 0, character: 0 },
      },
    };
    await vscode.commands.executeCommand('devpal.explain');

    await waitFor(
      () => chat.messages.filter((msg) => msg.type === 'streamEnd').length === 2,
      'queued explanation',
      6000
    );
    const commandEnds = chat.messages.filter((msg) => msg.type === 'streamEnd');
    assert.equal(commandEnds[0].fullText, 'Echo: first');
    assert.match(commandEnds[1].fullText, /Please explain the following javascript/);
    assert.match(commandEnds[1].fullText, /const a = 1;/);
    assert.equal(state.errorMessages.length, 0);

    state.requests.length = 0;
    state.delays.length = 0;
    state.delays.push(2000, 100);
    state.activeTextEditor = undefined;
    chat.send({ type: 'clearChat' });
    chat.messages.length = 0;
    chat.send({ type: 'sendMessage', text: 'old' });
    await delay(200);
    chat.send({ type: 'clearChat' });
    await delay(200);
    chat.send({ type: 'sendMessage', text: 'new' });

    await waitFor(
      () =>
        chat.messages.some(
          (msg) => msg.type === 'streamEnd' && msg.fullText === 'Echo: new'
        ),
      'answer after clear',
      6000
    );
    assert.ok(
      !chat.messages.some(
        (msg) => msg.type === 'streamEnd' && msg.fullText === 'Echo: old'
      ),
      'cleared answer was not completed'
    );
    assert.equal(state.errorMessages.length, 0);

    console.log('All DevPal tests passed.');
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});