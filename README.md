# DevPal AI

[![CI](https://github.com/GhoshCodes201/devpal-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/GhoshCodes201/devpal-ai/actions/workflows/ci.yml)

A **free** AI coding assistant for VS Code that talks to you in plain, simple language,
understands your code and errors, and helps you develop.

- Works fully **offline and free** with local AI (Ollama)
- Or use any free cloud API (Groq, OpenRouter, Google Gemini) with a free API key
- No subscriptions, no paid tokens, no account needed for the local option

## Features

- **Chat sidebar** — ask questions about your code in plain English. Streams answers word by word, renders markdown and code blocks with copy buttons.
- **Explain this code** — select any code, right-click → *DevPal: Explain this code*. Gets a simple step-by-step explanation.
- **Fix this error** — put your cursor on a red/yellow squiggle, run *DevPal: Fix this error*. Gets the cause explained simply + the fixed code.
- **Context aware** — DevPal automatically knows your open file, selected code, and the errors VS Code sees, so it answers about *your* actual code.
- **Check AI connection** — one command to test and diagnose your setup.

## Setup

### Option A — Local & offline (recommended, 100% free)

1. Install [Ollama](https://ollama.com/download).
2. Run the **DevPal: Install model** command (downloads the default model for you),
   or install it in a terminal:
   ```
   ollama pull qwen2.5-coder:0.5b
   ```
3. That's it. DevPal defaults to Ollama.

> For better answers, install the bigger model and point DevPal at it:
> `ollama pull qwen2.5-coder:7b` (~4.7 GB), then set
> Settings → DevPal → `Ollama: Model` to `qwen2.5-coder:7b`.

### Option B — Free cloud API (better models, needs a free key)

1. Get a free API key from one of:
   - **Groq**: https://console.groq.com  (fast, generous free tier)
   - **OpenRouter**: https://openrouter.ai  (many free models)
   - **Google Gemini**: https://aistudio.google.com  (free tier)
2. In VS Code: open **Settings → Extensions → DevPal**.
   - Set `Devpal › Provider` to `openai-compatible`
   - Set `Devpal › Api: Base Url`, e.g.
     - Groq: `https://api.groq.com/openai/v1`
     - OpenRouter: `https://openrouter.ai/api/v1`
     - Gemini: `https://generativelanguage.googleapis.com/v1beta/openai`
   - Set `Devpal › Api: Model`, e.g.
     - Groq: `llama-3.3-70b-versatile`
     - OpenRouter: `meta-llama/llama-3.3-70b-instruct:free`
     - Gemini: `gemini-2.0-flash`
3. Run command **DevPal: Set API key** and paste your key. It is stored securely in VS Code secret storage (never in settings.json).
4. Run **DevPal: Check AI connection** to verify.

## Usage

- Click the **DevPal** icon in the activity bar (left sidebar) to open the chat.
- Or press `Ctrl+Shift+P` and type `DevPal`.
- Right-click code → *DevPal: Explain this code*.
- Put cursor on an error → `Ctrl+Shift+P` → *DevPal: Fix this error*.
- The status bar shows which backend is active.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `devpal.provider` | `ollama` | Backend to use: `ollama` or `openai-compatible` |
| `devpal.ollama.baseUrl` | `http://localhost:11434/v1` | Ollama server URL |
| `devpal.ollama.model` | `qwen2.5-coder:0.5b` | Ollama model (install with *DevPal: Install model*) |
| `devpal.api.baseUrl` | *(empty)* | Cloud API base URL |
| `devpal.api.model` | *(empty)* | Cloud model name |
| `devpal.streamResponses` | `true` | Stream answers word by word |
| `devpal.maxTokens` | `2048` | Max answer length |
| `devpal.systemPrompt` | *(empty)* | Custom instructions for the AI |

## Development

```
npm install
npm run watch        # rebuild on change (press F5 in VS Code to debug)
npm run compile      # one-time build
npm run lint         # type-check
npm test             # smoke tests (mock Ollama, queueing, clear)
npm run package      # build the .vsix file
```

Install the packaged extension:
```
code --install-extension devpal-ai-0.1.2.vsix
```

## Project layout

```
src/
├── extension.ts              # entry point, wires everything
├── providers/                # LLM backends (OpenAI-compatible for Ollama + cloud)
├── chat/                     # chat view, session memory, editor context
├── commands/                 # explain / fix error / check connection / set key
└── webview/                  # chat UI (streaming markdown, copy buttons)
```

## Roadmap

- Chat history persisted per workspace
- Agentic mode: apply suggested fixes to files (with approval)
- Terminal error capture
- Workspace-wide code search context (RAG)

## License

MIT
