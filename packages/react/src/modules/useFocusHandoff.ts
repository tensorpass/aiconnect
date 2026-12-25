// Hands the focus to the module's field, the question box or the search bar, when a control that held it leaves
// the page: Stop once the answer ends, New chat, a suggested question, Try again, a file's Remove or the
// dictation bar. Without it the focus falls to the page's body, outside the popup when the popup is open, and a
// keyboard or screen reader visitor has to find their way back. The chat frame and the search bar give their
// field through ModuleField. Send stays but turns disabled once a question waits for the connection, and hands the
// focus it held to the connection step under that question.

import { createContext, useCallback, useContext, useLayoutEffect, useRef } from 'react';
import type { RefCallback, RefObject } from 'react';
import { pointsByTouch } from './mediaQuery.ts';
import { activeElement, FOCUSABLE } from './useFocusTrap.ts';

// The field the module's controls hand the focus to.
export const ModuleField = createContext<RefObject<HTMLElement | null> | null>(null);

// Whether nothing in the page holds the focus, as after the focused element left it. A control inside a shadow
// root that took the focus shows as its host, so it counts as holding it.
function focusIsLost(document: Document): boolean {
  return document.activeElement === null || document.activeElement === document.body;
}

/**
 * A ref for a control, or a group of controls, that leaves the page once used. React 19 runs the ref's cleanup
 * before it takes the element out, while the element still holds the focus. The field gets it once the commit
 * ends, since a field that comes back in the same commit, as the question box does when the dictation bar
 * leaves, has its ref attached after the control is removed. A cleanup that leaves the element in the page, as
 * StrictMode's check does, moves nothing. On a touch screen the field stays unfocused, since focusing it there
 * opens the keyboard.
 */
export function useFocusHandoff<T extends HTMLElement>(): RefCallback<T> {
  const field = useContext(ModuleField);
  return useCallback((control: T | null) => {
    if (!control || !field) {
      return undefined;
    }
    return () => {
      if (!control.contains(activeElement(control))) {
        return;
      }
      const document = control.ownerDocument;
      queueMicrotask(() => {
        if (!control.isConnected && focusIsLost(document) && !pointsByTouch()) {
          field.current?.focus();
        }
      });
    };
  }, [field]);
}

// Focuses the step's first control, or the step while none takes the focus from Send, which opens no keyboard. A
// control the page's code moves the focus on from leaves it there. A control that took the focus and then leaves the
// step, as Connect does once the wallet's window opens, hands it to the step, unless the visitor moved off it first:
// a blur that leaves the control in place, without the focus, is the visitor's.
function focusStep(step: HTMLElement, send: HTMLElement) {
  const control = step.querySelector<HTMLElement>(FOCUSABLE);
  control?.focus();
  if (!control || activeElement(control) !== control) {
    if (activeElement(send) === send || focusIsLost(step.ownerDocument)) {
      step.focus();
    }
    return;
  }
  const observer = new MutationObserver(() => {
    if (step.isConnected && control.isConnected) {
      return;
    }
    observer.disconnect();
    if (step.isConnected && focusIsLost(step.ownerDocument)) {
      step.focus();
    }
  });
  observer.observe(step, { childList: true, subtree: true });
  control.addEventListener('blur', () => queueMicrotask(() => {
    if (control.isConnected && activeElement(control) !== control) {
      observer.disconnect();
    }
  }));
}

/**
 * A ref for Send, which turns disabled while a question waits for the connection (`held`). A Send that held the focus
 * hands it to the waiting step's first control, or to the step while it has none. Whether Send held it is read before
 * it turns disabled, since a browser may take the focus off a disabled button at once: React runs a ref's cleanup
 * before it writes the element's new attributes. Nothing moves once another element has the focus. A blur listener
 * would not tell a browser's blur of a disabled button from the visitor's.
 */
export function useHeldFocusHandoff(held: boolean) {
  const button = useRef<HTMLButtonElement | null>(null);
  const hadFocus = useRef(false);
  // A new callback for each value of `held`, so the one from before the wait is cleaned up as the wait starts.
  const ref = useCallback((send: HTMLButtonElement | null) => {
    button.current = send;
    return send && !held ? () => {
      hadFocus.current = activeElement(send) === send;
    } : undefined;
  }, [held]);
  // Runs after every commit, so what one commit read never serves a later one.
  useLayoutEffect(() => {
    const send = button.current;
    const owned = hadFocus.current;
    hadFocus.current = false;
    if (!owned || !held || !send || (activeElement(send) !== send && !focusIsLost(send.ownerDocument))) {
      return;
    }
    const step = send.closest('.aic-module')?.querySelector<HTMLElement>('.aic-pending-step');
    if (step) {
      focusStep(step, send);
    }
  });
  return ref;
}
