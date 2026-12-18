import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acceptsType, attachmentsOn, checkAttachment, fitsQuestion, mediaTypeOf } from './attachmentPolicy.ts';


test('reads a Markdown or CSV file the browser left untyped from its extension', () => {
  assert.equal(mediaTypeOf({ name: 'notes.md', type: '' }), 'text/markdown');
  assert.equal(mediaTypeOf({ name: 'data.CSV', type: 'application/vnd.ms-excel' }), 'text/csv');
  assert.equal(mediaTypeOf({ name: 'photo.jpg', type: 'image/jpeg' }), 'image/jpeg');
});

test('reads a PDF or an image the browser left untyped from its extension', () => {
  assert.deepEqual(checkAttachment({ name: 'menu.pdf', type: '', size: 10 }, {}, 0),
    { ok: true, kind: 'pdf', mediaType: 'application/pdf' });
  assert.deepEqual(checkAttachment({ name: 'photo.PNG', type: 'application/octet-stream', size: 10 }, {}, 0),
    { ok: true, kind: 'image', mediaType: 'image/png' });
  assert.deepEqual(checkAttachment({ name: 'scan.jpg', type: '', size: 10 }, {}, 0),
    { ok: true, kind: 'image', mediaType: 'image/jpeg' });
  assert.deepEqual(checkAttachment({ name: 'notes.pdf', type: 'application/zip', size: 10 }, {}, 0),
    { ok: false, refusal: 'type' });
  assert.equal(mediaTypeOf({ name: 'photo.png', type: 'image/jpeg' }), 'image/jpeg');
});

test('takes images, PDFs and text files, and refuses other types', () => {
  assert.deepEqual(checkAttachment({ name: 'a.png', type: 'image/png', size: 10 }, {}, 0),
    { ok: true, kind: 'image', mediaType: 'image/png' });
  assert.equal(checkAttachment({ name: 'a.pdf', type: 'application/pdf', size: 10 }, {}, 0).ok, true);
  assert.deepEqual(checkAttachment({ name: 'a.zip', type: 'application/zip', size: 10 }, {}, 0),
    { ok: false, refusal: 'type' });
});

test('follows the site\'s kinds and types', () => {
  const pdf = { name: 'a.pdf', type: 'application/pdf', size: 10 };
  assert.deepEqual(checkAttachment(pdf, { files: false }, 0), { ok: false, refusal: 'type' });
  assert.equal(acceptsType('image/png', { accept: ['image/*'] }), true);
  assert.equal(acceptsType('application/pdf', { accept: ['image/*'] }), false);
});

test('matches media types with parameters and letter case in accept and kind checks', () => {
  const utf8Log = new File(['hello'], 'app.log', { type: 'text/plain;charset=utf-8' });
  assert.deepEqual(checkAttachment(utf8Log, { accept: ['text/plain'] }, 0),
    { ok: true, kind: 'text', mediaType: 'text/plain;charset=utf-8' });
  assert.equal(acceptsType('text/plain; charset=UTF-8', { accept: ['text/plain'] }), true);
  assert.equal(acceptsType('text/plain;charset=utf-8', { accept: ['text/*'] }), true);
  assert.equal(acceptsType('image/png', { accept: ['IMAGE/PNG'] }), true);
  assert.equal(acceptsType('image/png', { accept: ['IMAGE/*'] }), true);
  assert.deepEqual(checkAttachment({ name: 'photo', type: 'IMAGE/PNG', size: 10 }, { accept: ['image/png'] }, 0),
    { ok: true, kind: 'image', mediaType: 'IMAGE/PNG' });
  assert.equal(acceptsType('text/plain;charset=iso-8859-1', { accept: ['text/plain'] }), false);
});

test('caps the count of files, the size the page reads and the size of a question', () => {
  const image = { name: 'a.png', type: 'image/png', size: 600 };
  assert.deepEqual(checkAttachment(image, { maxFiles: 2 }, 2), { ok: false, refusal: 'count' });
  const huge = { ...image, size: 60 * 1024 * 1024 };
  assert.deepEqual(checkAttachment(huge, {}, 0), { ok: false, refusal: 'size' });
  assert.equal(fitsQuestion(500, 600, { maxBytes: 1000 }), false);
  assert.equal(fitsQuestion(400, 600, { maxBytes: 1000 }), true);
});

test('is off without a policy or with both kinds off', () => {
  assert.equal(attachmentsOn(undefined), false);
  assert.equal(attachmentsOn({}), true);
  assert.equal(attachmentsOn({ images: false, files: false }), false);
});
