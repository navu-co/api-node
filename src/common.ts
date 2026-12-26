export type ConversationType = 'guide' | 'live-chat';


export interface GeoLocationDescriptor {
  countryCode?: string;
  region?: string;
  city?: string;
}

export interface ResourceDescriptor {
  url?: string;
  imageUrl?: string;
  section?: string;
  title?: string;
  description?: string;
  author?: string;
  published?: number;
  lastModified?: number;
  language?: string;
}

export interface DurationDescriptor {
  timeToStart: number;
  totalTimeToComplete: number;
}

export type VisitorFlag =
  | 'ad-click'
  | 'llm-click'
  | 'affiliate'
  | 'contact-extra-click'
  | 'contact-message'
  | 'crm-account'
  | 'crm-identity'
  | 'domain'
  | 'email-click'
  | 'form-submit'
  | 'guide-entry'
  | 'guide-question'
  | 'catalog'
  | 'high-value'
  | 'identity'
  | 'link-click'
  | 'live-chat-requested'
  | 'mql'
  | 'multi-day'
  | 'navu-click'
  | 'navu-close'
  | 'navu-open'
  | 'navu-preview'
  | 'navu-user'
  | 'navu-viewer'
  | 'qualified'
  | 'site-search'
  | 'a2a'
  | 'mcp'
  | 'simulated';

export type PageviewFlag =
  | 'ad-click'
  | 'llm-click'
  | 'client-side-navigation'
  | 'contact-extra-click'
  | 'contact-message'
  | 'crm-account'
  | 'crm-identity'
  | 'domain'
  | 'email-click'
  | 'form-submit'
  | 'guide-entry'
  | 'guide-question'
  | 'catalog'
  | 'identity'
  | 'link-click'
  | 'live-chat-requested'
  | 'mql'
  | 'navu-click'
  | 'navu-close'
  | 'navu-open'
  | 'navu-preview'
  | 'navu-user'
  | 'navu-viewer'
  | 'qualified'
  | 'site-search'
  | 'a2a'
  | 'mcp'
  | 'simulated';

export type QuestionFlag =
  | 'custom-skill'
  | 'tool'
  | 'catalog'
  | 'provider-web-search'
  | 'navigation'
  | 'identification'
  | 'email'
  | 'notification'
  | 'note'
  | 'out-of-scope'
  | 'thumbs-up'
  | 'thumbs-down'
  | 'unanswered'
  | 'assisted-entry'
  | 'preview'
  | 'malicious'
  | 'a2a'
  | 'mcp'
  | 'simulated';
