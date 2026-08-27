import { marked } from 'marked';
import hljs from 'highlight.js/lib/common';

interface VsCodeApi {
  postMessage(msg: Record<string, unknown>): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

const vscode = acquireVsCodeApi();

marked.use({ breaks: true, gfm: true });

const messagesEl = document.getElementById('messages') as HTMLElement;
const formEl = document.getElementById('form') as HTMLFormElement;
const inputEl = document.getElementById('input') as HTMLTextAreaElement;
const sendBtn = document.getElementById('send') as HTMLButtonElement;
const statusEl = document.getElementById('status') as HTMLElement;
const clearBtn = document.getElementById('clear') as HTMLButtonElement;
const chipsEl = document.getElementById('chips') as HTMLElement;
const connEl = document.getElementById('conn') as HTMLElement;
const connLabel = connEl.querySelector('.conn-label') as HTMLElement;

let assistantStreamEl: HTMLElement | null = null;
let busy = false;
let setupDismissed = (window as unknown as Record<string, unknown>).__setupDismissed === true;

const ICON_SPARKLE = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 2l2.4 6.1 6.1 2.4-6.1 2.4L12 19l-2.4-6.1L3.5 10.5l6.1-2.4L12 2z" fill="url(#dp-grad)"/></svg>`;
const ICON_SPARKLE_LG = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 2l2.4 6.1 6.1 2.4-6.1 2.4L12 19l-2.4-6.1L3.5 10.5l6.1-2.4L12 2z" fill="#fff"/></svg>`;
const ICON_USER = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4zm0 2c-3.9 0-8 1.9-8 5v1h16v-1c0-3.1-4.1-5-8-5z"/></svg>`;
const ICON_ERROR = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm1 15h-2v-2h2zm0-4h-2V7h2z"/></svg>`;
const ICON_SEND = `<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.4 20.4L20.8 12 3.4 3.6l.1 6.5L15 12l-11.5 1.9 0 6.5z" fill="currentColor"/></svg>`;
const ICON_STOP = `<svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/></svg>`;
const ICON_COPY = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
const ICON_CHECK = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6 9 17l-5-5"/></svg>`;
const ICON_DOWN = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M19 12l-7 7-7-7"/></svg>`;

const CHIPS = [
  'Explain the code I have selected',
  'What does my current file do?',
  'Fix the error at my cursor',
  'Help me plan this feature',
];

const TYPING_HTML =
  '<span class="typing"><span class="dot"></span><span class="dot"></span><span class="dot"></span></span>';

function scrollToBottom(smooth = false): void {
  messagesEl.scrollTo({
    top: messagesEl.scrollHeight,
    behavior: smooth ? 'smooth' : 'auto',
  });
}

function sanitize(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const banned = 'script,iframe,object,embed,link,style,meta,base,form';
  doc.querySelectorAll(banned).forEach((el) => el.remove());
  const uriAttrs = ['href', 'src', 'action', 'formaction', 'xlink:href', 'poster', 'srcset'];
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = (attr.value || '').toLowerCase().replace(/[\s\t]+/g, '');
      if (name === 'style' || name.startsWith('on')) {
        el.removeAttribute(attr.name);
      } else if (uriAttrs.includes(name) && (val.startsWith('javascript:') || val.startsWith('data:'))) {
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
    return;
  } catch {
    // fallback to execCommand
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  try {
    ta.select();
    document.execCommand('copy');
  } finally {
    ta.remove();
  }
}

function enhanceCodeBlocks(container: HTMLElement): void {
  container.querySelectorAll('pre').forEach((pre) => {
    if (pre.parentElement?.classList.contains('code-wrap')) {
      return;
    }
    const code = pre.querySelector('code');
    if (!code) {
      return;
    }
    try {
      hljs.highlightElement(code);
    } catch {
      // ignore highlight failures
    }

    const lang = document.createElement('span');
    lang.className = 'code-lang';
    const match = code.className.match(/language-([\w-]+)/);
    lang.textContent = match ? match[1] : 'code';

    const btn = document.createElement('button');
    btn.className = 'copy-btn';
    btn.textContent = 'Copy';
    btn.addEventListener('click', async () => {
      await copyText(code.textContent ?? '');
      btn.textContent = 'Copied!';
      btn.classList.add('copied');
      setTimeout(() => {
        btn.textContent = 'Copy';
        btn.classList.remove('copied');
      }, 1200);
    });

    const header = document.createElement('div');
    header.className = 'code-header';
    header.appendChild(lang);
    header.appendChild(btn);

    const wrap = document.createElement('div');
    wrap.className = 'code-wrap';
    pre.replaceWith(wrap);
    wrap.appendChild(header);
    wrap.appendChild(pre);
  });
}

function addMsgActions(bubble: HTMLElement): void {
  if (bubble.querySelector('.msg-actions')) {
    return;
  }
  const actions = document.createElement('div');
  actions.className = 'msg-actions';

  const copy = document.createElement('button');
  copy.className = 'msg-action';
  copy.title = 'Copy answer';
  copy.setAttribute('aria-label', 'Copy answer');
  copy.innerHTML = ICON_COPY;
  copy.addEventListener('click', async () => {
    await copyText(bubble.textContent ?? '');
    copy.innerHTML = ICON_CHECK;
    copy.classList.add('copied');
    setTimeout(() => {
      copy.innerHTML = ICON_COPY;
      copy.classList.remove('copied');
    }, 1200);
  });

  actions.appendChild(copy);
  bubble.appendChild(actions);
}

function removeWelcome(): void {
  messagesEl.querySelector('.welcome-msg')?.remove();
}

function dismissSetupBox(): void {
  const box = messagesEl.querySelector('.setup-box');
  if (box) {
    (box as HTMLElement).style.opacity = '0';
    (box as HTMLElement).style.transform = 'translateY(-8px)';
    setTimeout(() => box.remove(), 200);
  }
  setupDismissed = true;
  vscode.postMessage({ type: 'dismissSetup' });
}

function addUserMessage(text: string): void {
  const msg = document.createElement('div');
  msg.className = 'msg user';

  const avatar = document.createElement('div');
  avatar.className = 'avatar avatar-user';
  avatar.innerHTML = ICON_USER;

  const col = document.createElement('div');
  col.className = 'user-col';
  const label = document.createElement('span');
  label.className = 'avatar-label';
  label.textContent = 'You';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = text;
  col.appendChild(label);
  col.appendChild(bubble);

  msg.appendChild(avatar);
  msg.appendChild(col);
  messagesEl.appendChild(msg);
  scrollToBottom();
}

function addWelcome(): void {
  const wrap = document.createElement('div');
  wrap.className = 'msg welcome-msg';
  const setupHtml = setupDismissed ? '' : `
    <div class="setup-box">
      <h2>Quick Setup</h2>
      <ol>
        <li><strong>Choose a provider</strong> &mdash; Ollama (free, offline) or a cloud API (Groq, OpenRouter, Gemini).<br><code>Settings &gt; DevPal &gt; Provider</code></li>
        <li><strong>Set a model</strong> &mdash; Run <code>DevPal: Install model</code> for Ollama, or set <code>api.model</code> for cloud.</li>
        <li><strong>(Cloud only) Set your API key</strong> &mdash; Run <code>DevPal: Set API key</code>.</li>
        <li><strong>Done!</strong> Ask about your code or click a suggestion below.</li>
      </ol>
      <button class="setup-dismiss">Got it</button>
    </div>`;
  wrap.innerHTML = `
    <div class="welcome">
      <div class="welcome-logo" aria-hidden="true">${ICON_SPARKLE_LG}</div>
      <h1>Hi, I'm DevPal</h1>
      <p class="tagline">Your free AI coding buddy. Ask about your code, get errors fixed, and plan features &mdash; all in plain language.</p>
      <span class="welcome-status"><span class="conn-dot" aria-hidden="true"></span><span class="welcome-status-label">Connecting&hellip;</span></span>
    </div>${setupHtml}`;
  messagesEl.appendChild(wrap);
  const dismissBtn = wrap.querySelector('.setup-dismiss');
  if (dismissBtn) {
    dismissBtn.addEventListener('click', dismissSetupBox);
  }
}

function startAssistantMessage(): void {
  if (assistantStreamEl) {
    assistantStreamEl.closest('.msg')?.remove();
    assistantStreamEl = null;
  }
  const msg = document.createElement('div');
  msg.className = 'msg assistant';

  const avatar = document.createElement('div');
  avatar.className = 'avatar avatar-devpal';
  avatar.innerHTML = ICON_SPARKLE;

  const col = document.createElement('div');
  col.className = 'assistant-col';
  const label = document.createElement('span');
  label.className = 'avatar-label';
  label.textContent = 'DevPal';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.innerHTML = TYPING_HTML;
  col.appendChild(label);
  col.appendChild(bubble);

  msg.appendChild(avatar);
  msg.appendChild(col);
  messagesEl.appendChild(msg);
  assistantStreamEl = bubble;
  scrollToBottom();
}

let pendingFullText: string | null = null;
let streamRafId = 0;

function scheduleStreamUpdate(fullText: string): void {
  pendingFullText = fullText;
  if (!streamRafId) {
    streamRafId = requestAnimationFrame(() => {
      streamRafId = 0;
      if (pendingFullText !== null) {
        updateStream(pendingFullText);
        pendingFullText = null;
      }
    });
  }
}

function updateStream(fullText: string): void {
  if (!assistantStreamEl) {
    return;
  }
  assistantStreamEl.innerHTML = fullText.trim()
    ? renderMarkdown(fullText) + '<span class="cursor" aria-hidden="true"></span>'
    : TYPING_HTML;
  enhanceCodeBlocks(assistantStreamEl);
  scrollToBottom();
}

function endAssistantMessage(fullText: string, stopped: boolean): void {
  if (!assistantStreamEl) {
    return;
  }
  const bubble = assistantStreamEl;
  if (fullText.trim()) {
    bubble.innerHTML = renderMarkdown(fullText);
    enhanceCodeBlocks(bubble);
    addMsgActions(bubble);
    if (stopped) {
      const note = document.createElement('span');
      note.className = 'stop-note';
      note.textContent = 'Generation stopped';
      bubble.appendChild(note);
    }
  } else {
    bubble.innerHTML = stopped
      ? '<span class="stop-note">Generation stopped</span>'
      : '<span class="typing">(no response)</span>';
  }
  assistantStreamEl = null;
  scrollToBottom();
}

function showError(message: string): void {
  if (assistantStreamEl) {
    assistantStreamEl.remove();
    assistantStreamEl = null;
  }
  const msg = document.createElement('div');
  msg.className = 'msg error';

  const avatar = document.createElement('div');
  avatar.className = 'avatar-error';
  avatar.innerHTML = ICON_ERROR;

  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = message;

  msg.appendChild(avatar);
  msg.appendChild(bubble);
  messagesEl.appendChild(msg);
  scrollToBottom();
}

function setBusy(value: boolean): void {
  busy = value;
  inputEl.disabled = value;
  sendBtn.classList.toggle('busy', value);
  sendBtn.title = value ? 'Stop generation' : 'Send';
  sendBtn.setAttribute('aria-label', value ? 'Stop generation' : 'Send');
  sendBtn.innerHTML = value ? ICON_STOP : ICON_SEND;
  statusEl.textContent = value ? 'Working\u2026' : 'DevPal AI \u2014 free assistant';
  connEl.classList.toggle('busy', value);
}

function send(text: string): void {
  const trimmed = text.trim();
  if (!trimmed || busy) {
    return;
  }
  removeWelcome();
  chipsEl.classList.add('hidden');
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

function setConn(status: 'ok' | 'error', label: string): void {
  connEl.classList.remove('ok', 'error', 'busy');
  connEl.classList.add(status);
  connLabel.textContent = label || '\u2026';

  const ws = messagesEl.querySelector('.welcome-status');
  if (ws) {
    ws.classList.remove('ok', 'error');
    ws.classList.add(status);
    const wsLabel = ws.querySelector('.welcome-status-label');
    if (wsLabel) {
      wsLabel.textContent = label || '\u2026';
    }
  }
}

function setStatusText(text: string): void {
  statusEl.textContent = text || statusEl.dataset.modelInfo || 'DevPal AI';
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

function initScrollButton(): void {
  const btn = document.createElement('button');
  btn.className = 'scroll-bottom';
  btn.title = 'Scroll to bottom';
  btn.setAttribute('aria-label', 'Scroll to bottom');
  btn.innerHTML = ICON_DOWN;
  btn.addEventListener('click', () => scrollToBottom(true));
  messagesEl.appendChild(btn);

  messagesEl.addEventListener('scroll', () => {
    const atBottom =
      messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight <
      120;
    btn.classList.toggle('visible', !atBottom);
  });
}

clearBtn.addEventListener('click', () => {
  messagesEl.querySelectorAll('.msg').forEach((el) => el.remove());
  const scrollBtn = messagesEl.querySelector('.scroll-bottom') as HTMLElement | null;
  if (scrollBtn) {
    scrollBtn.classList.remove('visible');
  }
  assistantStreamEl = null;
  addWelcome();
  chipsEl.classList.remove('hidden');
  setBusy(false);
  setStatusText('');
  vscode.postMessage({ type: 'clearChat' });
});

formEl.addEventListener('submit', (e) => {
  e.preventDefault();
  if (busy) {
    vscode.postMessage({ type: 'stop' });
    return;
  }
  send(inputEl.value);
});

inputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (busy) {
      vscode.postMessage({ type: 'stop' });
      return;
    }
    send(inputEl.value);
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && busy) {
    vscode.postMessage({ type: 'stop' });
  }
});

inputEl.addEventListener('input', autoGrow);

window.addEventListener('message', (event: MessageEvent) => {
  const msg = event.data as Record<string, unknown>;
  switch (msg.type) {
    case 'userMessage': {
      const text = String(msg.text ?? '');
      if (!text.trim() || busy) {
        return;
      }
      removeWelcome();
      chipsEl.classList.add('hidden');
      addUserMessage(text);
      setBusy(true);
      vscode.postMessage({ type: 'sendMessage', text });
      break;
    }
    case 'streamStart':
      startAssistantMessage();
      break;
    case 'streamChunk':
      scheduleStreamUpdate(String(msg.fullText ?? ''));
      break;
    case 'streamEnd':
      endAssistantMessage(String(msg.fullText ?? ''), false);
      setBusy(false);
      break;
    case 'streamStopped': {
      const fullText = String(msg.fullText ?? '');
      if (!assistantStreamEl) {
        setBusy(false);
        break;
      }
      endAssistantMessage(fullText, true);
      setBusy(false);
      break;
    }
    case 'error':
      showError(String(msg.message ?? 'Something went wrong.'));
      setBusy(false);
      break;
    case 'systemInfo': {
      const infoText = String(msg.text ?? '');
      statusEl.dataset.modelInfo = infoText || 'DevPal AI';
      setStatusText(infoText);
      setConn(String(msg.status ?? '') === 'ok' ? 'ok' : 'error', infoText);
      break;
    }
    case 'clearUi':
      messagesEl.querySelectorAll('.msg').forEach((el) => el.remove());
      assistantStreamEl = null;
      addWelcome();
      chipsEl.classList.remove('hidden');
      setBusy(false);
      setStatusText('');
      break;
  }
});

addWelcome();
initChips();
initScrollButton();
inputEl.focus();
vscode.postMessage({ type: 'ready' });
