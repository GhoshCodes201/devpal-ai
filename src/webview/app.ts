import { marked } from 'marked';

interface VsCodeApi {
  postMessage(msg: Record<string, unknown>): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

const vscode = acquireVsCodeApi();

marked.setOptions({ breaks: true, gfm: true });

const messagesEl = document.getElementById('messages') as HTMLElement;
const formEl = document.getElementById('form') as HTMLFormElement;
const inputEl = document.getElementById('input') as HTMLTextAreaElement;
const sendBtn = document.getElementById('send') as HTMLButtonElement;
const statusEl = document.getElementById('status') as HTMLElement;
const clearBtn = document.getElementById('clear') as HTMLButtonElement;
const chipsEl = document.getElementById('chips') as HTMLElement;

let assistantStreamEl: HTMLElement | null = null;
let busy = false;

const CHIPS = [
  'Explain the code I have selected',
  'What does my current file do?',
  'Fix the error at my cursor',
  'Help me plan this feature',
];

function scrollToBottom(): void {
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function sanitize(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const banned = 'script,iframe,object,embed,link,style,meta,base,form';
  doc.querySelectorAll(banned).forEach((el) => el.remove());
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = (attr.value || '').toLowerCase().trim();
      if (
        name.startsWith('on') ||
        (name === 'href' &&
          (val.startsWith('javascript:') || val.startsWith('data:')))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return doc.body.innerHTML;
}

function renderMarkdown(md: string): string {
  const raw = marked.parse(md, { async: false }) as string;
  return sanitize(raw);
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

function addCopyButtons(container: HTMLElement): void {
  container.querySelectorAll('pre').forEach((pre) => {
    if (pre.querySelector('.copy-btn')) {
      return;
    }
    const btn = document.createElement('button');
    btn.className = 'copy-btn';
    btn.textContent = 'Copy';
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const code = pre.querySelector('code')?.textContent ?? '';
      await copyText(code);
      btn.textContent = 'Copied!';
      setTimeout(() => {
        btn.textContent = 'Copy';
      }, 1200);
    });
    pre.prepend(btn);
  });
}

function addUserMessage(text: string): void {
  const row = document.createElement('div');
  row.className = 'msg user';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = text;
  row.appendChild(bubble);
  messagesEl.appendChild(row);
  scrollToBottom();
}

function addWelcome(): void {
  const row = document.createElement('div');
  row.className = 'msg assistant';
  const bubble = document.createElement('div');
  bubble.className = 'welcome';
  bubble.innerHTML =
    '<h3>Hi, I\'m DevPal!</h3><p>I help you with your code in plain, simple language. Select some code and click "Explain this code" in the right-click menu, or ask me anything below. Running on: <b></b></p>';
  row.appendChild(bubble);
  messagesEl.appendChild(row);
}

function startAssistantMessage(): void {
  const row = document.createElement('div');
  row.className = 'msg assistant';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.innerHTML = '<span class="typing">thinking...</span>';
  row.appendChild(bubble);
  messagesEl.appendChild(row);
  assistantStreamEl = bubble;
  scrollToBottom();
}

function updateStream(fullText: string): void {
  if (!assistantStreamEl) {
    return;
  }
  assistantStreamEl.innerHTML = fullText.trim()
    ? renderMarkdown(fullText)
    : '<span class="typing">thinking...</span>';
  addCopyButtons(assistantStreamEl);
  scrollToBottom();
}

function endAssistantMessage(fullText: string): void {
  if (!assistantStreamEl) {
    startAssistantMessage();
  }
  if (fullText.trim()) {
    assistantStreamEl!.innerHTML = renderMarkdown(fullText);
    addCopyButtons(assistantStreamEl!);
  } else {
    assistantStreamEl!.innerHTML =
      '<span class="typing">(no response)</span>';
  }
  assistantStreamEl = null;
  scrollToBottom();
}

function showError(message: string): void {
  if (assistantStreamEl) {
    assistantStreamEl.remove();
    assistantStreamEl = null;
  }
  const row = document.createElement('div');
  row.className = 'msg error';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = message;
  row.appendChild(bubble);
  messagesEl.appendChild(row);
  scrollToBottom();
}

function setBusy(value: boolean): void {
  busy = value;
  sendBtn.disabled = value;
  inputEl.disabled = value;
  statusEl.textContent = value
    ? 'Thinking...'
    : 'DevPal AI — free assistant';
}

function send(text: string): void {
  const trimmed = text.trim();
  if (!trimmed || busy) {
    return;
  }
  addUserMessage(trimmed);
  inputEl.value = '';
  autoGrow();
  setBusy(true);
  vscode.postMessage({ type: 'sendMessage', text: trimmed });
}

function autoGrow(): void {
  inputEl.style.height = 'auto';
  inputEl.style.height = Math.min(inputEl.scrollHeight, 140) + 'px';
}

function initChips(): void {
  for (const label of CHIPS) {
    const btn = document.createElement('button');
    btn.className = 'chip';
    btn.textContent = label;
    btn.addEventListener('click', () => send(label));
    chipsEl.appendChild(btn);
  }
}

clearBtn.addEventListener('click', () => {
  messagesEl.innerHTML = '';
  addWelcome();
  setStatusText('');
  vscode.postMessage({ type: 'clearChat' });
});

formEl.addEventListener('submit', (e) => {
  e.preventDefault();
  send(inputEl.value);
});

inputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    send(inputEl.value);
  }
});

inputEl.addEventListener('input', autoGrow);

window.addEventListener('message', (event: MessageEvent) => {
  const msg = event.data as Record<string, unknown>;
  switch (msg.type) {
    case 'userMessage': {
      const text = String(msg.text ?? '');
      if (!text.trim()) {
        return;
      }
      addUserMessage(text);
      setBusy(true);
      vscode.postMessage({ type: 'sendMessage', text });
      break;
    }
    case 'streamStart':
      startAssistantMessage();
      break;
    case 'streamChunk':
      updateStream(String(msg.fullText ?? ''));
      break;
    case 'streamEnd':
      endAssistantMessage(String(msg.fullText ?? ''));
      setBusy(false);
      break;
    case 'error':
      showError(String(msg.message ?? 'Something went wrong.'));
      setBusy(false);
      break;
    case 'systemInfo':
      setStatusText(String(msg.text ?? ''));
      break;
    case 'clearUi':
      messagesEl.innerHTML = '';
      addWelcome();
      setStatusText('');
      break;
  }
});

function setStatusText(text: string): void {
  statusEl.textContent = text || 'DevPal AI';
  const welcomeBold = messagesEl.querySelector('.welcome b');
  if (welcomeBold && text) {
    welcomeBold.textContent = text;
  }
}

addWelcome();
initChips();
vscode.postMessage({ type: 'ready' });
