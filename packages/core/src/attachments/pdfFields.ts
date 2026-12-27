// The values a visitor saved in the fields of a PDF form. A PDF keeps them beside the content of the page, so the text
// pdf.js reads there has the label of a field without its value. Each value is put back where a reader sees it.

type PdfLoading = ReturnType<typeof import('pdfjs-dist').getDocument>;
export type PdfPage = Awaited<ReturnType<Awaited<PdfLoading['promise']>['getPage']>>;
type PageItem = Awaited<ReturnType<PdfPage['getTextContent']>>['items'][number];
type TextItem = Extract<PageItem, { str: string }>;

// What pdf.js says of a form field, whose annotations it leaves untyped.
interface Field {
  subtype: string;
  rect: number[];
  hidden?: boolean;
  password?: boolean;
  fieldName: string;
  alternativeText?: string;
  fieldValue?: string | string[] | null;
  checkBox?: boolean;
  radioButton?: boolean;
  // The value a box takes once it is ticked.
  exportValue?: string | null;
  buttonValue?: string | null;
  options?: { exportValue: string; displayValue: string }[];
}

// A place on the page as it is seen, turned upright, measured from its top left corner.
interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const EMPTY_BOX = '[ ]';

function seenBox(page: PdfPage, [x1, y1, x2, y2]: number[]): Box {
  const viewport = page.getViewport({ scale: 1 });
  const [left, top] = viewport.convertToViewportPoint(x1, y1);
  const [right, bottom] = viewport.convertToViewportPoint(x2, y2);
  return {
    left: Math.min(left, right),
    right: Math.max(left, right),
    top: Math.min(top, bottom),
    bottom: Math.max(top, bottom),
  };
}

// A text of the page that can stand for a field: its index among the items, and where it is seen.
interface Label extends Box {
  index: number;
  str: string;
  height: number;
  isRtl: boolean;
  // Whether it holds a letter or a digit, unlike the dots that lead to an amount.
  isWorded: boolean;
}

const isWorded = (str: string) => /[\p{L}\p{N}]/u.test(str);

// The texts written along the lines of the page. A text written up a margin runs along many lines and names none.
function labelsOf(page: PdfPage, items: TextItem[]): Label[] {
  return items.flatMap(({ str, dir, transform: [a, b, , , x, y], width, height }, index) => {
    // An item starts at the foot of its first letter and runs along the direction its transform gives.
    const size = Math.hypot(a, b) || 1;
    const [alongX, alongY] = [(a / size) * width, (b / size) * width];
    const run = seenBox(page, [x, y, x + alongX, y + alongY]);
    if (!str.trim() || run.bottom - run.top > run.right - run.left) {
      return [];
    }
    const box = seenBox(page, [x, y, x + alongX - (b / size) * height, y + alongY + (a / size) * height]);
    return [{ ...box, index, str, height: box.bottom - box.top, isRtl: dir === 'rtl', isWorded: isWorded(str) }];
  });
}

const isTick = ({ checkBox, radioButton }: Field) => Boolean(checkBox || radioButton);

// The value as the page shows it: a tick for a box, and the text of a choice rather than the code it stands for.
function shownValue(field: Field): string {
  const { fieldValue, options } = field;
  if (isTick(field)) {
    return fieldValue && fieldValue === (field.exportValue ?? field.buttonValue) ? '[x]' : EMPTY_BOX;
  }
  return [fieldValue ?? []].flat()
    .map((value) => options?.find(({ exportValue }) => exportValue === value)?.displayValue ?? value)
    .join(', ')
    .replace(/\r\n?/g, '\n')
    .trim();
}

// Whether a reader may see the field, wherever it is. pdf.js gives no rect to a comment without a size, so the subtype
// is read first.
function isShown({ subtype, rect, hidden, password }: Field): boolean {
  return subtype === 'Widget' && !hidden && !password && rect[0] < rect[2] && rect[1] < rect[3];
}

// How much of the field is in the visible part of the page. The value may be in any part of its box, so only a field
// that is there whole surely shows it.
function seenPart({ view: [left, bottom, right, top] }: PdfPage, [x1, y1, x2, y2]: number[]): 'all' | 'some' | 'none' {
  if (x1 >= left && x2 <= right && y1 >= bottom && y2 <= top) {
    return 'all';
  }
  return x1 < right && x2 > left && y1 < top && y2 > bottom ? 'some' : 'none';
}

const isOnLine = (field: Box, { top, bottom, height }: Label) =>
  Math.min(field.bottom, bottom) - Math.max(field.top, top) >= Math.min(field.bottom - field.top, height) / 2;

// Whether the page itself writes the value in the box of the field, as a form printed over its own fields does. The
// place of each character is estimated from its rank in its text, since pdf.js can join a label and a value in one.
function isWritten(value: string, field: Box, labels: Label[]): boolean {
  let written = '';
  const places: number[] = [];
  for (const { str, left, right, isRtl } of labels.filter((label) => isOnLine(field, label))) {
    const step = (right - left) / str.length;
    for (let rank = 0; rank <= str.length; rank += 1) {
      places.push(isRtl ? right - step * (rank + 0.5) : left + step * (rank + 0.5));
    }
    written += `${str} `;
  }
  const characters = [...value.replace(/\s/g, '')].map((character) => character.replace(/[\\^$.*+?()[\]{}|]/, '\\$&'));
  // A value found inside a longer word or number, such as 1250 in 11250, is another value.
  const whole = `(?<![\\p{L}\\p{N}\\-]|\\p{N}[.,])${characters.join('\\s*')}(?![\\p{L}\\p{N}]|[.,]\\p{N})`;
  return [...written.matchAll(new RegExp(whole, 'gu'))].some(({ index, 0: { length } }) => {
    const middle = (places[index] + places[index + length - 1]) / 2;
    return middle >= field.left && middle <= field.right;
  });
}

interface Place {
  index: number;
  isBefore: boolean;
  distance: number;
}

const nearest = (places: Place[]) => places.toSorted((one, other) => one.distance - other.distance)[0];

// The two edges of the boxes of one column are this close, in points.
const COLUMN_EDGE = 3;

const isSameColumn = (one: Box, other: Box) =>
  Math.abs(one.left - other.left) <= COLUMN_EDGE && Math.abs(one.right - other.right) <= COLUMN_EDGE;

// A text farther from a field than this many times its height is not taken for its label.
const LABEL_REACH = 6;

// Whether the text is near enough to the field on its line to stand for it, counting the fields between them as no
// distance. A sign such as the "$" of an amount belongs to the first field after it only.
function isLabelOf(label: Label, field: Box, boxes: Box[]): boolean {
  const [from, to] = label.left < field.left ? [label.right, field.left] : [field.right, label.left];
  const between = boxes
    .filter((box) => box !== field && isOnLine(box, label))
    .reduce((sum, box) => sum + Math.max(0, Math.min(box.right, to) - Math.max(box.left, from)), 0);
  // A worded label may still reach a later field on the line; a sign may not, unless it stands after the field.
  const isNext = label.isWorded || between === 0 || label.left >= field.left;
  return isNext && to - from - between <= LABEL_REACH * label.height;
}

// The place on the line of the field: after the text that starts before it, else before the text that follows it. A
// tick goes with the nearest text of the two, since its text stands on either side.
function placeOnLine(field: Field, box: Box, boxes: Box[], labels: Label[]): Place | undefined {
  const middle = (box.left + box.right) / 2;
  const places = labels
    .filter((label) => isOnLine(box, label) && isLabelOf(label, box, boxes))
    .map(({ index, left, right, isRtl }) => {
      const lead = isRtl ? right - middle : middle - left;
      const distance = isTick(field) ? Math.max(box.left - right, left - box.right) : Math.abs(lead);
      return { index, isBefore: lead < 0, distance };
    });
  return nearest(places.filter(({ isBefore }) => isTick(field) || !isBefore)) ?? nearest(places);
}

const isOver = (one: Box, other: Box) => one.left < other.right && one.right > other.left;

// Whether another field follows this one down its column with no text between them, as in a table.
function isStacked(field: Box, boxes: Box[], labels: Label[]): boolean {
  return boxes.some((other) => other.top >= field.bottom && isSameColumn(other, field)
    && !labels.some((label) => isOver(label, field) && label.top >= field.top && label.bottom <= other.bottom));
}

// A caption starts where its field does, or inside it by this many times its height, as an indented line.
const CAPTION_INDENT = 3;

// The place at the end of the caption of the field, the line of text right above it, no farther than a line. It says
// whether the caption is indented.
function placeUnder(field: Box, labels: Label[]): Place & { isIndented: boolean } | undefined {
  const above = labels
    .filter((label) => label.isWorded && label.top < field.top && isOver(label, field))
    .map((label) => ({ ...label, gap: field.top - label.bottom }))
    .filter(({ gap, height }) => gap <= height);
  const distance = Math.min(...above.map(({ gap }) => gap));
  const line = above.filter(({ gap, height }) => gap - distance < height / 2);
  const indents = line
    .map(({ left, right, height, isRtl }) => (isRtl ? field.right - right : left - field.left) / height)
    .filter((indent) => indent >= -1 && indent <= CAPTION_INDENT);
  const isIndented = indents.every((indent) => indent > 1);
  return indents.length ? { index: line.at(-1)!.index, isBefore: false, distance, isIndented } : undefined;
}

// Where a value is read: under its caption, else on its line. The text a tick stands for is beside it, and an indented
// text may caption nothing, so for these the line comes first. The text above a stack of fields is the heading of them
// all and captions none. A value has no place when no text is surely its label.
function placeOf(field: Field, box: Box, boxes: Box[], labels: Label[]): Place | undefined {
  const under = isStacked(box, boxes, labels) ? undefined : placeUnder(box, labels);
  const isLineFirst = isTick(field) || under?.isIndented;
  return (isLineFirst ? undefined : under) ?? placeOnLine(field, box, boxes, labels) ?? under;
}

// What the form itself says the field is, unless it holds no letter or digit and so says nothing.
const descriptionOf = ({ alternativeText = '' }: Field) => (isWorded(alternativeText) ? alternativeText.trim() : '');

// The descriptions that more than one field name uses, such as "Format mm/dd/yyyy" on each date.
// A radio group keeps one name, so its buttons do not make its description shared.
function sharedDescriptionsOf(fields: Field[]): Set<string> {
  const names = new Map<string, string>();
  const shared = new Set<string>();
  for (const field of fields) {
    const description = descriptionOf(field);
    if (!description) {
      continue;
    }
    const seen = names.get(description);
    if (seen === undefined) {
      names.set(description, field.fieldName);
    } else if (seen !== field.fieldName) {
      shared.add(description);
    }
  }
  return shared;
}

// The value under the description of its field, else its name. The buttons of a radio group share its name, so each one
// says its choice. Fields that share a description say their name too.
function namedValue(field: Field, value: string, shared: Set<string>): string {
  const { fieldName, radioButton, buttonValue } = field;
  const description = descriptionOf(field);
  const name = description && shared.has(description) ? `${description} (${fieldName})` : description || fieldName;
  return `${name}: ${value}${radioButton && buttonValue ? ` ${buttonValue}` : ''}`;
}

const isFilled = (value: string) => Boolean(value) && value !== EMPTY_BOX;

export interface FilledPage {
  // The text of the page with the values of its form, or nothing when no field is filled in.
  filled?: string;
  // Whether a value is left out because the edge of the page cuts its field.
  isCut: boolean;
}

// A field with a description goes under it, since a text near the field may name something else: only a field without
// one is named by its place. These values, and those without a label, go last.
export async function filledPage(page: PdfPage, content: PageItem[]): Promise<FilledPage> {
  const shown = ((await page.getAnnotations()) as Field[])
    .filter(isShown)
    .map((field) => ({ field, box: seenBox(page, field.rect), value: shownValue(field) }));
  const isCut = shown.some(({ field, value }) => isFilled(value) && seenPart(page, field.rect) === 'some');
  const fields = shown.filter(({ field }) => seenPart(page, field.rect) === 'all');
  if (!fields.some(({ value }) => isFilled(value))) {
    return { isCut };
  }
  const items = content.filter((item) => 'str' in item);
  const labels = labelsOf(page, items);
  const boxes = fields.map(({ box }) => box);
  const texts = items.map(({ str }) => str);
  const shared = sharedDescriptionsOf(fields.map(({ field }) => field));
  const unplaced: string[] = [];
  fields
    .filter(({ box, value }) => value && !isWritten(value, box, labels))
    .map(({ field, box, value }) => (
      { field, value, place: descriptionOf(field) ? undefined : placeOf(field, box, boxes, labels) }))
    // The values beside one text are read from the nearest to the farthest.
    .sort((one, other) => (one.place?.distance ?? 0) - (other.place?.distance ?? 0))
    .forEach(({ field, value, place }) => {
      if (!place) {
        unplaced.push(namedValue(field, value, shared));
      } else if (place.isBefore) {
        texts[place.index] = `${value} ${texts[place.index]}`;
      } else {
        texts[place.index] += ` ${value}`;
      }
    });
  const text = texts.map((str, index) => (items[index].hasEOL ? `${str}\n` : str)).join('').trim();
  return { filled: [text, ...unplaced].filter(Boolean).join('\n'), isCut };
}
