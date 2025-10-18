import { MessageProvider } from '../domain/MessageProvider.js';
import { FluxchatProvider } from './fluxchat/FluxchatProvider.js';

export type ProviderType = 'fluxchat' | 'meta' | 'bsp';

/**
 * Factory to get the appropriate provider instance
 */
export class ProviderFactory {
  private static instances: Map<ProviderType, MessageProvider> = new Map();

  static getProvider(providerType: ProviderType): MessageProvider {
    let provider = this.instances.get(providerType);

    if (!provider) {
      provider = this.createProvider(providerType);
      this.instances.set(providerType, provider);
    }

    return provider;
  }

  private static createProvider(providerType: ProviderType): MessageProvider {
    switch (providerType) {
      case 'fluxchat':
        return new FluxchatProvider();
      case 'meta':
        throw new Error('Meta Cloud API provider not implemented yet');
      case 'bsp':
        throw new Error('BSP provider not implemented yet');
      default:
        throw new Error(`Unknown provider type: ${providerType}`);
    }
  }
}
