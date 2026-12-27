import assert from 'node:assert/strict';
import test from 'node:test';
import { heldAddresses } from './heldAddresses.mjs';

test('a field the guard holds back is named, with the field that holds it', () => {
  assert.deepEqual(heldAddresses('{"shop":{"name":"Lena","website":"www.maison-lena.example"}}'),
    [{ at: 'shop.website', value: 'www.maison-lena.example' }]);
  assert.deepEqual(heldAddresses('{"contact":"mailto:hello@shop.example"}'),
    [{ at: 'contact', value: 'mailto:hello@shop.example' }]);
  assert.deepEqual(heldAddresses('{"url":"HTTPS://www.maison-lena.example"}'),
    [{ at: 'url', value: 'HTTPS://www.maison-lena.example' }]);
  assert.deepEqual(heldAddresses('{"url":" https://www.maison-lena.example "}'),
    [{ at: 'url', value: ' https://www.maison-lena.example ' }]);
  assert.deepEqual(heldAddresses('{"shops":[{"website":"www.maison-lena.example"}]}'),
    [{ at: 'shops[0].website', value: 'www.maison-lena.example' }]);
  assert.deepEqual(heldAddresses('{"note":"Visit www.maison-lena.example for the menu"}'),
    [{ at: 'note', value: 'Visit www.maison-lena.example for the menu' }]);
});

test('a whole https address, a whole email address, ordinary strings and a plain text are left alone', () => {
  assert.deepEqual(heldAddresses('{"website":"https://www.maison-lena.example","email":"hello@shop.example"}'), []);
  assert.deepEqual(heldAddresses('{"version":"1.2.3","name":"Lena","note":"www was invented in 1989"}'), []);
  assert.deepEqual(heldAddresses('Order 1234567890123456789 was sent.'), []);
  assert.deepEqual(heldAddresses('"https://shop.example"'), []);
});
