import * as vscode from 'vscode';
import { LLMProvider } from './provider';
import { OpenAICompatibleProvider } from './openaiCompatible';

export const API_KEY_SECRET = 'devpal.apiKey';

export function createProvider(context: vscode.ExtensionContext): LLMProvider {
  const cfg = vscode.workspace.getConfiguration('devpal');
  const kind = cfg.get<string>('provider') ?? 'ollama';
  const maxTokens = cfg.get<number>('maxTokens', 2048);
  const getApiKey = () => Promise.resolve(context.secrets.get(API_KEY_SECRET));

  if (kind === 'openai-compatible') {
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
    model: cfg.get<string>('ollama.model', 'qwen2.5-coder:7b'),
    maxTokens,
    getApiKey,
  });
}

export function friendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (
    lower.includes('econnrefused') ||
    lower.includes('fetch failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('could not connect') ||
    lower.includes('network')
  ) {
    return 'I could not reach the AI. If you use Ollama: make sure it is running (`ollama serve`) and the model is installed (`ollama pull qwen2.5-coder:7b`). Then run the "DevPal: Check AI connection" command for help.';
  }
  if (lower.includes('401')) {
    return 'The AI rejected the API key. Run "DevPal: Set API key" to update it, or switch provider to Ollama in Settings.';
  }
  if (lower.includes('404') || lower.includes('model not found')) {
    return 'The model was not found on the server. Check the model name in Settings > DevPal.';
  }
  if (lower.includes('429')) {
    return 'The AI is rate-limited right now (free tiers hit limits fast). Wait a minute and try again.';
  }
  if (lower.includes('no base url')) {
    return 'No API base URL is set. Open Settings > DevPal and fill in the "api.baseUrl" for cloud mode.';
  }
  return `Something went wrong: ${msg}`;
}
