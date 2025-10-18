import { request } from 'undici';
import { MessageProvider } from '../../domain/MessageProvider.js';
import {
  SendMessageRequest,
  SendMessageResponse,
  ProviderError,
} from '../../domain/types.js';
import { config } from '../../config.js';
import { logger } from '../../lib/logger.js';

interface FluxchatSendResponse {
  success: boolean;
  message_id?: string;
  error?: {
    code: string;
    message: string;
  };
}

export class FluxchatProvider implements MessageProvider {
  private baseUrl: string;
  private apiKey: string;

  constructor() {
    this.baseUrl = config.FLUXCHAT_BASE_URL;
    this.apiKey = config.FLUXCHAT_API_KEY;
  }

  getProviderName(): string {
    return 'fluxchat';
  }

  async sendText(req: SendMessageRequest): Promise<SendMessageResponse> {
    if (!req.text) {
      throw this.createError('INVALID_REQUEST', 'Text message body is required');
    }

    const payload = {
      to: req.to,
      type: 'text',
      text: {
        body: req.text.body,
      },
    };

    return this.sendRequest(payload, req.to);
  }

  async sendTemplate(req: SendMessageRequest): Promise<SendMessageResponse> {
    if (!req.template) {
      throw this.createError(
        'INVALID_REQUEST',
        'Template message data is required'
      );
    }

    const payload = {
      to: req.to,
      type: 'template',
      template: {
        name: req.template.name,
        language: {
          code: req.template.language,
        },
        components: req.template.components || [],
      },
    };

    return this.sendRequest(payload, req.to);
  }

  private async sendRequest(
    payload: unknown,
    to: string
  ): Promise<SendMessageResponse> {
    const url = `${this.baseUrl}/messages`;

    logger.debug({ url, to }, 'Sending message to FluxChat');

    try {
      const { statusCode, body } = await request(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(payload),
      });

      const response = (await body.json()) as FluxchatSendResponse;

      if (statusCode >= 400 || !response.success) {
        logger.error(
          { statusCode, response, to },
          'FluxChat API error'
        );

        throw this.createError(
          response.error?.code || 'PROVIDER_ERROR',
          response.error?.message || 'Failed to send message'
        );
      }

      logger.info(
        { messageId: response.message_id, to },
        'Message sent via FluxChat'
      );

      return {
        providerMsgId: response.message_id || '',
        status: 'accepted',
      };
    } catch (error) {
      if (this.isProviderError(error)) {
        throw error;
      }

      logger.error({ error, to }, 'Network error sending to FluxChat');

      throw this.createError(
        'NETWORK_ERROR',
        error instanceof Error ? error.message : 'Network request failed'
      );
    }
  }

  private createError(code: string, message: string): ProviderError {
    return {
      code,
      message,
    };
  }

  private isProviderError(error: unknown): error is ProviderError {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      'message' in error
    );
  }
}
