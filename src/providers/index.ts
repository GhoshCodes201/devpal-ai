import * as vscode from 'vscode';
import { LLMProvider } from './provider';
import { OpenAICompatibleProvider } from './openaiCompatible';

export const API_KEY_SECRET = 'devpal.apiKey';

export const DEFAULT_OLLAMA_MODEL = 'qwen2.5-coder:0.5b';

export function createProvider(context: vscode.ExtensionContext): LLMProvider {
  const cfg = vscode.workspace.getConfiguration('devpal');
  const kind = cfg.get<string>('provider') ?? 'ollama';
  const maxTokens = cfg.get<number>('maxTokens', 2048);
  const getApiKey = () => Promise.resolve(context.secrets.get(API_KEY_SECRET));

  if (kind === 'openai-compatible') {
    const model = cfg.get<string>('api.model', '');
    if (!model) {
      throw new Error('No model configured. Open Settings > DevPal and set "api.model".');
    }
    return new OpenAICompatibleProvider({
      displayName: 'Cloud API',
      baseUrl: cfg.get<string>('api.baseUrl', ''),
      model: cfg.get<string>('api.model', ''),
      maxTokens,
      getApiKey,
    });
  }

  return new OpenAICompatibleProvider({
    displayName: 'Ollama (local)',
    baseUrl: cfg.get<string>('ollama.baseUrl', 'http://localhost:11434/v1'),
    model: cfg.get<string>('ollama.model', DEFAULT_OLLAMA_MODEL),
    maxTokens,
    getApiKey,
  });
}

export function friendlyError(err: unknown, model?: string): string {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (
    lower.includes('econnrefused') ||
    lower.includes('fetch failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('could not connect') ||
    lower.includes('network')
  ) {
    return 'I could not reach the AI. If you use Ollama, make sure it is running (`ollama serve`). Then run the "DevPal: Check AI connection" command for help.';
  }
  if (/\b401\b/.test(lower) || lower.includes('unauthorized')) {
    return 'The AI rejected the API key. Run "DevPal: Set API key" to update it, or switch provider to Ollama in Settings.';
  }
  if (/\b404\b/.test(lower) || lower.includes('model not found')) {
    const m = model ? `"${model}"` : 'the configured model';
    return `The model ${m} is not installed yet. Fix it with one of these:\n\n1. Run the "DevPal: Install model" command, or\n2. In a terminal: ollama pull ${model || '<model-name>'}\n\nThen run "DevPal: Check AI connection" to confirm.`;
  }
  if (/\b429\b/.test(lower)) {
    return 'The AI is rate-limited right now (free tiers hit limits fast). Wait a minute and try again.';
  }
  if (lower.includes('no base url')) {
    return 'No API base URL is set. Open Settings > DevPal and fill in the "api.baseUrl" for cloud mode.';
  }
  return `Something went wrong: ${msg}`;
}
