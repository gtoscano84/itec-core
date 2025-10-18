// Domain types for messaging

export type MessageType = 'text' | 'template' | 'media';
export type MessageDirection = 'in' | 'out';
export type MessageStatus =
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'received';

export interface TextMessage {
  body: string;
}

export interface TemplateComponent {
  type: string;
  parameters?: unknown[];
}

export interface TemplateMessage {
  name: string;
  language: string;
  components?: TemplateComponent[];
}

export interface SendMessageRequest {
  to: string; // Phone number in E.164 format
  type: MessageType;
  text?: TextMessage;
  template?: TemplateMessage;
}

export interface SendMessageResponse {
  providerMsgId: string;
  status: 'accepted' | 'queued';
}

export interface ProviderError {
  code: string;
  message: string;
  details?: unknown;
}
