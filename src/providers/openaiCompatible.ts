import { ChatMessage, LLMProvider, StreamChunk } from './provider';

export interface OpenAICompatibleOptions {
  displayName: string;
  baseUrl: string;
  model: string;
  maxTokens: number;
  getApiKey: () => Promise<string | undefined>;
}

interface SSEJson {
  choices?: Array<{
    delta?: { content?: string };
    message?: { content?: string };
  }>;
}

export class OpenAICompatibleProvider implements LLMProvider {
  readonly displayName: string;

  constructor(private readonly opts: OpenAICompatibleOptions) {
    this.displayName = opts.displayName;
  }

  modelName(): string {
    return this.opts.model;
  }

  private endpoint(): string {
    let base = this.opts.baseUrl.trim();
    if (!base) {
      throw new Error('No base URL configured. Check the DevPal settings.');
    }
    base = base.replace(/\/+$/, '');
    return `${base}/chat/completions`;
  }

  async streamChat(
    messages: ChatMessage[],
    onChunk: (chunk: StreamChunk) => void,
    stream: boolean,
    signal?: AbortSignal
  ): Promise<string> {
    const apiKey = await this.opts.getApiKey();

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    const body = {
      model: this.opts.model,
      messages,
      stream,
      temperature: 0.3,
      max_tokens: this.opts.maxTokens,
    };

    const res = await fetch(this.endpoint(), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `HTTP ${res.status}${text ? `: ${text.slice(0, 400)}` : ''}`
      );
    }

    if (!stream || !res.body) {
      const data = (await res.json()) as SSEJson;
      const content = data?.choices?.[0]?.message?.content ?? '';
      if (content) {
        onChunk({ content });
      }
      return content;
    }

    return this.readStream(res.body, onChunk, signal);
  }

  private async readStream(
    body: ReadableStream<Uint8Array>,
    onChunk: (chunk: StreamChunk) => void,
    signal?: AbortSignal
  ): Promise<string> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';

    const abort = () => {
      void reader.cancel();
    };
    signal?.addEventListener('abort', abort, { once: true });

    try {
      for (;;) {
        if (signal?.aborted) {
          break;
        }
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) {
            continue;
          }
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === '[DONE]') {
            continue;
          }
          try {
            const json = JSON.parse(payload) as SSEJson;
            const delta = json?.choices?.[0]?.delta?.content;
            if (delta) {
              full += delta;
              onChunk({ content: delta });
            }
          } catch {
            // ignore partial JSON lines
          }
        }
      }
    } finally {
      signal?.removeEventListener('abort', abort);
    }

    return full;
  }

  async ping(): Promise<void> {
    const reply = await this.streamChat(
      [{ role: 'user', content: 'Reply with exactly: OK' }],
      () => {},
      false
    );
    if (!reply.trim()) {
      throw new Error('The AI returned an empty reply.');
    }
  }
}
