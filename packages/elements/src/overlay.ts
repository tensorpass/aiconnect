// The forms of <aiconnect-chat> that open over the page, by the variant attribute that chooses one. A value
// that is no form of its own, such as `constructor` or `__proto__`, reads none rather than a property
// inherited from the record's prototype.

import type { ComponentType } from 'react';
import { AiChatPage, AiChatPanel, AiChatPopup } from '@tensorpass/aiconnect-react';
import type { AiChatPanelProps } from '@tensorpass/aiconnect-react';

const OVERLAYS: Record<string, ComponentType<AiChatPanelProps>> = {
  panel: AiChatPanel,
  popup: AiChatPopup,
  page: AiChatPage,
};

export function overlayOf(variant: string): ComponentType<AiChatPanelProps> | undefined {
  return Object.hasOwn(OVERLAYS, variant) ? OVERLAYS[variant] : undefined;
}
