import { describe, it, expect, beforeEach, vi } from 'vitest';
import { FluxchatProvider } from '../../providers/fluxchat/FluxchatProvider.js';
import { request } from 'undici';

// Mock undici
vi.mock('undici', () => ({
  request: vi.fn(),
}));

describe('FluxchatProvider', () => {
  let provider: FluxchatProvider;

  beforeEach(() => {
    provider = new FluxchatProvider();
    vi.clearAllMocks();
  });

  it('should send text message successfully', async () => {
    const mockResponse = {
      success: true,
      message_id: 'wamid.test123',
    };

    vi.mocked(request).mockResolvedValue({
      statusCode: 200,
      body: {
        json: async () => mockResponse,
      },
    } as any);

    const result = await provider.sendText({
      to: '+51999999999',
      type: 'text',
      text: {
        body: 'Hello World',
      },
    });

    expect(result).toEqual({
      providerMsgId: 'wamid.test123',
      status: 'accepted',
    });

    expect(request).toHaveBeenCalledWith(
      expect.stringContaining('/messages'),
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
        }),
      })
    );
  });

  it('should send template message successfully', async () => {
    const mockResponse = {
      success: true,
      message_id: 'wamid.template456',
    };

    vi.mocked(request).mockResolvedValue({
      statusCode: 200,
      body: {
        json: async () => mockResponse,
      },
    } as any);

    const result = await provider.sendTemplate({
      to: '+51999999999',
      type: 'template',
      template: {
        name: 'order_reminder',
        language: 'es',
        components: [],
      },
    });

    expect(result).toEqual({
      providerMsgId: 'wamid.template456',
      status: 'accepted',
    });
  });

  it('should handle provider errors', async () => {
    const mockResponse = {
      success: false,
      error: {
        code: 'INVALID_PHONE',
        message: 'Invalid phone number format',
      },
    };

    vi.mocked(request).mockResolvedValue({
      statusCode: 400,
      body: {
        json: async () => mockResponse,
      },
    } as any);

    await expect(
      provider.sendText({
        to: 'invalid',
        type: 'text',
        text: {
          body: 'Test',
        },
      })
    ).rejects.toMatchObject({
      code: 'INVALID_PHONE',
      message: 'Invalid phone number format',
    });
  });

  it('should handle network errors', async () => {
    vi.mocked(request).mockRejectedValue(new Error('Network timeout'));

    await expect(
      provider.sendText({
        to: '+51999999999',
        type: 'text',
        text: {
          body: 'Test',
        },
      })
    ).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      message: 'Network timeout',
    });
  });

  it('should return provider name', () => {
    expect(provider.getProviderName()).toBe('fluxchat');
  });
});
