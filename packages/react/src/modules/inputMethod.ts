// Whether a key press belongs to an input method, the keyboard layer that writes Japanese, Chinese or Korean
// by composing a word from several keys. The Enter that confirms the word and the Escape that drops it go to
// the input method, so the modules' own Enter and Escape skip such a press.

export interface PressedKey {
  isComposing: boolean;
  keyCode: number;
}

// The key code browsers give a key press that an input method handles, whatever the key.
const INPUT_METHOD_KEY_CODE = 229;

/**
 * True for a key press an input method handles. Chrome and Firefox send it while the composition runs, with
 * `isComposing` true. Safari ends the composition before the `keydown` of the Enter that confirms it, so that
 * press reads `isComposing` false and only its key code names the input method: WebKit bug 165004, a
 * duplicate of 311717, whose fix was reverted in October 2026 by bug 317127.
 */
export function isImeKey({ isComposing, keyCode }: PressedKey): boolean {
  return isComposing || keyCode === INPUT_METHOD_KEY_CODE;
}
