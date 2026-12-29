// Stops the keys typed in an element's own fields at its shadow root, so the page's shortcuts do not run on them. Docs
// sites such as VitePress open their search on "/" unless a text field has the focus. They look at the event's target
// or at document.activeElement, and both give the element here, not the field inside it.

const FIELDS = new Set(['INPUT', 'TEXTAREA']);

// What the check reads from a KeyboardEvent, so the tests can pass plain objects.
export interface TypedKey {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  composedPath: () => EventTarget[];
  getModifierState: (key: string) => boolean;
}

/** Whether the key was typed in a field inside `root` and is not one the page still needs. */
export function isTypedInField(event: TypedKey, root: Node): boolean {
  const field = event.composedPath()[0] as Element | undefined;
  // A field the site adds in the footer or in a result card belongs to the page, not to `root`.
  if (!field || !FIELDS.has(field.tagName) || field.getRootNode() !== root) {
    return false;
  }
  // Windows reports AltGr as Ctrl and Alt, and some keyboards need it to type "/" or "@".
  const shortcut = (event.ctrlKey || event.metaKey) && !event.getModifierState('AltGraph');
  // The panel and the popup listen for Escape on the document.
  return event.key !== 'Escape' && !shortcut;
}

export function keepTypedKeys(root: ShadowRoot): void {
  // keyup goes through, so a page that tracks held keys sees the release of the one that opened the chat.
  for (const type of ['keydown', 'keypress'] as const) {
    root.addEventListener(type, (event) => {
      if (isTypedInField(event as KeyboardEvent, root)) {
        event.stopPropagation();
      }
    });
  }
}
