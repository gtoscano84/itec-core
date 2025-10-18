import { SendMessageRequest, SendMessageResponse } from './types.js';

/**
 * MessageProvider interface - abstraction for WhatsApp providers
 * Implementations: FluxChat, Meta Cloud API, BSP
 */
export interface MessageProvider {
  /**
   * Send a text message
   */
  sendText(request: SendMessageRequest): Promise<SendMessageResponse>;

  /**
   * Send a template message
   */
  sendTemplate(request: SendMessageRequest): Promise<SendMessageResponse>;

  /**
   * Provider name for logging and metrics
   */
  getProviderName(): string;
}
