/**
 * Ambient type declarations for optional AI provider SDKs.
 * These modules are dynamically imported at runtime — if not installed,
 * the provider's dynamic import throws a clear "install X" error.
 */

declare module 'openai' {
  interface ChatCompletionMessage {
    content: string | null;
  }
  interface ChatCompletionChoice {
    message: ChatCompletionMessage;
  }
  interface ChatCompletion {
    choices: ChatCompletionChoice[];
  }
  interface CompletionCreateParams {
    model: string;
    max_tokens?: number;
    temperature?: number;
    response_format?: { type: string };
    messages: Array<{ role: string; content: string }>;
  }
  interface Completions {
    create(params: CompletionCreateParams): Promise<ChatCompletion>;
  }
  interface Chat {
    completions: Completions;
  }
  class OpenAI {
    chat: Chat;
    constructor(config: { apiKey?: string; baseURL?: string });
  }
  export default OpenAI;
}

declare module '@google/generative-ai' {
  interface GenerateContentResult {
    response: { text(): string };
  }
  interface GenerativeModel {
    generateContent(prompt: string): Promise<GenerateContentResult>;
  }
  interface GenerationConfig {
    maxOutputTokens?: number;
    temperature?: number;
    responseMimeType?: string;
  }
  interface ModelParams {
    model: string;
    systemInstruction?: string;
    generationConfig?: GenerationConfig;
  }
  export class GoogleGenerativeAI {
    constructor(apiKey: string);
    getGenerativeModel(params: ModelParams): GenerativeModel;
  }
}
