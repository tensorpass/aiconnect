// The height of the question box: it grows with its text, up to a limit and up to the room its module has left.

// The tallest the box grows before it scrolls, in pixels.
const MAX_FIELD_HEIGHT = 168;

// The least the box shrinks to, in pixels, which holds one line of text in every form.
const ONE_LINE = 40;

// How far the question box's form reaches past the foot of the module that floats over the page, in pixels. The
// conversation above it gives way first, so the form only does where the header, the files of the question and the
// box itself are taller than the module. An inline chat has no such module and gives 0.
export function overflowOf(field: HTMLTextAreaElement): number {
  const layer = field.closest('.aic-panel, .aic-popup, .aic-page');
  if (!layer || !field.form) {
    return 0;
  }
  return Math.max(0, Math.ceil(field.form.getBoundingClientRect().bottom - layer.getBoundingClientRect().bottom));
}

// Fits the box to its text, rounded up to a whole pixel so a single line never shows a scrollbar, and
// lets it scroll once the text is taller than the box may grow. `data-scrolls` tells forms.css so. The visitor's
// place in a text that scrolls is kept, and a visitor who writes at its end keeps the end in view.
export function fitHeight(field: HTMLTextAreaElement | null): void {
  if (!field) {
    return;
  }
  const { scrollTop } = field;
  field.style.height = 'auto';
  const needed = Math.ceil(field.scrollHeight);
  const wanted = Math.min(needed, MAX_FIELD_HEIGHT);
  field.style.height = `${wanted}px`;
  const height = Math.max(Math.min(wanted, ONE_LINE), wanted - overflowOf(field));
  field.style.height = `${height}px`;
  const scrolls = needed > height;
  field.style.overflowY = scrolls ? 'auto' : 'hidden';
  field.toggleAttribute('data-scrolls', scrolls);
  const atEnd = field.matches(':focus') && field.selectionEnd === field.value.length;
  field.scrollTop = atEnd ? field.scrollHeight : scrollTop;
}
