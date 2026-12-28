// `<aiconnect-chat>`: the chat module in one of its four forms, chosen by `variant` (`inline`, the
// default, `panel`, `popup` or `page`). The forms that open over the page follow the `open`
// attribute, which the element sets and clears itself as the visitor opens and closes them, and
// announce each change with an `aiconnect-toggle` event, whose `restored` is true when the chat opens again because
// the visitor left it open on the page before. A change the page makes, with `show()`, `hide()` or the attribute, is
// announced too, with `restored` false. The chat keeps its conversation for the rest of the tab's visit, so
// the chat of the next page takes it back, for the same `visitor` when the site names the one signed in.

import type { ComponentType } from 'react';
import { AiChatInline, AiChatPage, AiChatPanel, AiChatPopup } from '@tensorpass/aiconnect-react';
import type { AiChatPanelProps } from '@tensorpass/aiconnect-react';
import { SHARED_ATTRIBUTES } from './moduleAttributes.ts';
import { ModuleElement } from './ModuleElement.tsx';
import type { SharedProps } from './ModuleElement.tsx';

const OVERLAYS: Record<string, ComponentType<AiChatPanelProps>> = {
  panel: AiChatPanel,
  popup: AiChatPopup,
  page: AiChatPage,
};

export class ChatElement extends ModuleElement {
  static observedAttributes = [...SHARED_ATTRIBUTES, 'variant', 'open', 'hide-launcher', 'launcher-label'];

  get open(): boolean {
    return this.hasAttribute('open');
  }

  set open(value: boolean) {
    this.toggleAttribute('open', value);
  }

  show(): void {
    this.open = true;
  }

  hide(): void {
    this.open = false;
  }

  // Whether the chat was open when the page was last told, or null while the element is not on the page. A change of
  // the `open` attribute that the page makes, with `show()`, `hide()`, `open` or the attribute itself, is announced
  // when it differs from this state. The module's own changes record the state before they write the attribute, so
  // they are announced once, by #openChange. The state is taken, with no event, as the element joins the page, which
  // is how an `open` written in the markup, an upgrade and a move of the element announce nothing.
  #announced: boolean | null = null;

  connectedCallback(): void {
    this.#announced = this.open;
    super.connectedCallback();
  }

  disconnectedCallback(): void {
    this.#announced = null;
    super.disconnectedCallback();
  }

  attributeChangedCallback(name?: string): void {
    super.attributeChangedCallback();
    if (name !== 'open' || this.#announced === null || this.#announced === this.open) {
      return;
    }
    this.#announced = this.open;
    // The inline form has no open state to report.
    if (Object.hasOwn(OVERLAYS, this.getAttribute('variant') ?? 'inline')) {
      this.#announce(this.open, false);
    }
  }

  #announce(open: boolean, restored: boolean): void {
    this.dispatchEvent(new CustomEvent('aiconnect-toggle', {
      detail: { open, restored }, bubbles: true, composed: true,
    }));
  }

  #openChange = (open: boolean, { restored }: { restored: boolean }): void => {
    if (this.#announced !== null) {
      this.#announced = open;
    }
    this.open = open;
    this.#announce(open, restored);
  };

  protected module(props: SharedProps) {
    const variant = this.getAttribute('variant') ?? 'inline';
    if (variant === 'inline') {
      return <AiChatInline {...props} />;
    }
    const Overlay = OVERLAYS[variant];
    if (!Overlay) {
      console.error(`<aiconnect-chat> takes the variant inline, panel, popup or page, not ${variant}.`);
      return null;
    }
    const launcherLabel = this.getAttribute('launcher-label') ?? undefined;
    return (
      <Overlay {...props} open={this.open} onOpenChange={this.#openChange}
        hideLauncher={this.hasAttribute('hide-launcher')} launcherLabel={launcherLabel} />
    );
  }
}
