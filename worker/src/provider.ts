export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface Completion {
  content: string;
  model: string;
}

export interface LlmProvider {
  complete(
    messages: readonly ChatMessage[],
    excludeModels?: readonly string[],
  ): Promise<Completion>;
}

export class ProviderError extends Error {
  readonly status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
  }
}
