// Hands the focus to the module's field, the question box or the search bar, when a control that held it leaves
// the page: Stop once the answer ends, New chat, a suggested question, Try again, a file's Remove or the
// dictation bar. Without it the focus falls to the page's body, outside the popup when the popup is open, and a
// keyboard or screen reader visitor has to find their way back. The chat frame and the search bar give their
// field through ModuleField.

import { createContext, useCallback, useContext } from 'react';
import type { RefCallback, RefObject } from 'react';
import { pointsByTouch } from './mediaQuery.ts';
import { activeElement } from './useFocusTrap.ts';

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
