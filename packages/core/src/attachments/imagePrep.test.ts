// Image preparation falls back to JPEG and releases the decoded bitmap even when a browser operation fails.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { preparedImage, UnreadableFileError } from './imagePrep.ts';

interface BrowserOptions {
  webp?: Blob | null;
  jpeg?: Blob | null;
  noContext?: boolean;
  readError?: DOMException;
  decodeError?: DOMException;
}

type Painting = { kind: 'draw' } | { kind: 'fill'; color: string; rectangle: number[] };

interface Encoding {
  type: string;
  width: number;
  height: number;
  painting: Painting[];
}

// Each test restores the descriptors it found, including when its assertions fail.
function replaceGlobal(t: TestContext, name: string, value: unknown): void {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  t.after(() => {
    if (original) {
      Object.defineProperty(globalThis, name, original);
    } else {
      Reflect.deleteProperty(globalThis, name);
    }
  });
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
}

// The canvas records what a JPEG would contain, including the background painted before the image.
function playedCanvas(options: BrowserOptions, encodings: Encoding[]) {
  const painting: Painting[] = [];
  const context = {
    fillStyle: '',
    fillRect(x: number, y: number, width: number, height: number) {
      painting.push({ kind: 'fill', color: this.fillStyle, rectangle: [x, y, width, height] });
    },
    drawImage() {
      painting.push({ kind: 'draw' });
    },
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => (options.noContext ? null : context),
    toBlob(done: (blob: Blob | null) => void, type: string) {
      encodings.push({ type, width: canvas.width, height: canvas.height, painting: [...painting] });
      const {
        webp = new Blob(['webp'], { type: 'image/webp' }),
        jpeg = new Blob(['jpeg'], { type: 'image/jpeg' }),
      } = options;
      done(type === 'image/webp' ? webp : jpeg);
    },
  };
  return canvas;
}

// FileReader finishes asynchronously, as it does in the page, so cleanup must wait for its result or error.
function fileReader(options: BrowserOptions, events: string[]) {
  return class PlayedFileReader {
    result: string | null = null;
    error: DOMException | null = null;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;

    readAsDataURL(blob: Blob) {
      events.push('read');
      if (options.readError) {
        this.error = options.readError;
        queueMicrotask(() => {
          events.push('read failed');
          this.onerror?.();
        });
        return;
      }
      void blob.arrayBuffer().then((bytes) => {
        this.result = `data:${blob.type};base64,${Buffer.from(bytes).toString('base64')}`;
        events.push('read finished');
        this.onload?.();
      });
    }
  };
}

function browser(t: TestContext, options: BrowserOptions = {}) {
  const events: string[] = [];
  const encodings: Encoding[] = [];
  replaceGlobal(t, 'createImageBitmap', async () => {
    if (options.decodeError) {
      throw options.decodeError;
    }
    events.push('decoded');
    return { width: 12, height: 6, close: () => events.push('closed') };
  });
  replaceGlobal(t, 'document', { createElement: () => playedCanvas(options, encodings) });
  replaceGlobal(t, 'FileReader', fileReader(options, events));
  return { events, encodings, photo: new Blob(['source photo'], { type: 'image/png' }) };
}

test('a prepared image returns its encoded data URL and closes the bitmap after reading it', async (t) => {
  const { photo, events, encodings } = browser(t);
  const image = await preparedImage(photo, 'photo.png');
  assert.deepEqual(image, { type: 'image', url: 'data:image/webp;base64,d2VicA==' });
  assert.deepEqual(encodings.map(({ type }) => type), ['image/webp']);
  assert.deepEqual(events, ['decoded', 'read', 'read finished', 'closed']);
});

for (const webp of [null, new Blob(['png'], { type: 'image/png' })]) {
  const returned = webp ? 'a different format' : 'no blob';
  test(`a WebP encoder that returns ${returned} falls back to JPEG with a white background`, async (t) => {
    const { photo, events, encodings } = browser(t, { webp });
    const image = await preparedImage(photo, 'photo.png');
    assert.deepEqual(image, { type: 'image', url: 'data:image/jpeg;base64,anBlZw==' });
    const jpeg = encodings.find(({ type }) => type === 'image/jpeg');
    assert.ok(jpeg);
    assert.deepEqual(jpeg.painting, [
      { kind: 'fill', color: '#fff', rectangle: [0, 0, jpeg.width, jpeg.height] },
      { kind: 'draw' },
    ]);
    assert.deepEqual(events, ['decoded', 'read', 'read finished', 'closed']);
  });
}

test('an image that neither encoder can write rejects and closes its bitmap', async (t) => {
  const { photo, events } = browser(t, { webp: null, jpeg: null });
  await assert.rejects(preparedImage(photo, 'photo.png'), {
    message: 'The browser could not encode the image',
  });
  assert.deepEqual(events, ['decoded', 'closed']);
});

test('a missing drawing context rejects and closes the decoded bitmap', async (t) => {
  const { photo, events } = browser(t, { noContext: true });
  await assert.rejects(preparedImage(photo, 'photo.png'), {
    message: 'The browser gave no 2D canvas',
  });
  assert.deepEqual(events, ['decoded', 'closed']);
});

test('a failed image read preserves the browser error and closes its bitmap after the failure', async (t) => {
  const readError = new DOMException('The encoded image could not be read', 'NotReadableError');
  const { photo, events } = browser(t, { readError });
  await assert.rejects(preparedImage(photo, 'photo.png'), (error) => error === readError);
  assert.deepEqual(events, ['decoded', 'read', 'read failed', 'closed']);
});

test('an undecodable image names the attachment and never tries to draw, read or close a bitmap', async (t) => {
  const decodeError = new DOMException('Invalid image data', 'InvalidStateError');
  const { photo, events, encodings } = browser(t, { decodeError });
  await assert.rejects(preparedImage(photo, 'holiday.heic'), (error) => (
    error instanceof UnreadableFileError && error.message === 'The browser could not read holiday.heic'
  ));
  assert.deepEqual(encodings, []);
  assert.deepEqual(events, []);
});
