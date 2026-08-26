import { ChatMessage } from '../providers/provider';

const MAX_HISTORY = 20;

export const DEFAULT_SYSTEM_PROMPT = `You are DevPal, a friendly and patient senior developer assistant that lives inside VS Code.

Rules for every answer:
- Always answer in plain, simple English. Avoid jargon. If you must use a technical term, explain it in one short sentence.
- Keep answers short and to the point. Use code blocks when you show code.
- When the user shows an error, first explain the cause simply, then give a step-by-step fix with code.
- When the user asks about their code, read the context block they share and answer based only on that.
- If you are not sure, say so honestly. Never invent file paths, commands, or APIs.
- Be encouraging and practical.`;

export class Session {
  private messages: ChatMessage[] = [];

  constructor(systemPrompt?: string) {
    const prompt = (systemPrompt ?? '').trim();
    this.messages.push({
      role: 'system',
      content: prompt || DEFAULT_SYSTEM_PROMPT,
    });
  }

  addUser(content: string): void {
    this.messages.push({ role: 'user', content });
    this.trim();
  }

  addAssistant(content: string): void {
    if (content.trim()) {
      this.messages.push({ role: 'assistant', content });
      this.trim();
    }
  }

  clear(): void {
    const system = this.messages[0];
    this.messages = system ? [system] : [];
  }

  toAPI(): ChatMessage[] {
    return [...this.messages];
  }

  private trim(): void {
    if (this.messages.length > MAX_HISTORY) {
      const system = this.messages[0];
      const rest = this.messages.slice(1);
      const trimmed = rest.slice(-(MAX_HISTORY - 1));
      if (trimmed.length >= 2 && trimmed[0].role === trimmed[1].role) {
        this.messages = [system, ...trimmed.slice(1)];
      } else {
        this.messages = [system, ...trimmed];
      }
    }
  }
}
