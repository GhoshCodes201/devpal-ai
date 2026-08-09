export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface StreamChunk {
  content: string;
}

export interface LLMProvider {
  readonly displayName: string;
  modelName(): string;
  streamChat(
    messages: ChatMessage[],
    onChunk: (chunk: StreamChunk) => void,
    stream: boolean,
    signal?: AbortSignal
  ): Promise<string>;
  ping(): Promise<void>;
}
