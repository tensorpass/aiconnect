// A text file that names no encoding is read in the code page of a language the visitor reads, when its letters make
// words there. The bytes of each file are those the code page gives its text, listed in hexadecimal.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeText } from './textEncoding.ts';

const read = (hex: string, ...languages: string[]) => decodeText(
  new Uint8Array(Buffer.from(hex, 'hex')).buffer, languages,
);
const windows1252 = (text: string) => Buffer.from(text, 'latin1').toString('hex');

for (const [language, hex, text] of [
  ['ru', 'd2eee2e0f03bd6e5ede00d0ad7b8f0edfbe920f7e0e93b31203230300d0acecece20abc7c0d0dfbb3b39303020880d0a',
    'Товар;Цена\r\nЧёрный чай;1 200\r\nООО «ЗАРЯ»;900 €\r\n'],
  ['kk-KZ', 'c0f2fb3bc1e0e0f1fb0d0ad8e0e93b31203230300d0acde0ed3b3135300d0a', 'Аты;Баасы\r\nШай;1 200\r\nНан;150\r\n'],
  ['el', 'd0f1effafced3bd4e9ecde0d0aa2f3f0f1ef20f4f5f1df3b342c353020800d0a', 'Προϊόν;Τιμή\r\nΆσπρο τυρί;4,50 €\r\n'],
  ['he-IL', 'eee5f6f83beee7e9f80d0afae420f9e7e5f83b313220a40d0a', 'מוצר;מחיר\r\nתה שחור;12 ₪\r\n'],
  ['ar', 'c7e1e3e4cacc3bc7e1d3dad10d0ad4c7ed20c3d3e6cfba2031320d0a', 'المنتج;السعر\r\nشاي أسود؛ 12\r\n'],
  ['th', 'cad4b9a4e9d23bc3d2a4d20d0aaad2b4d33b34300d0a', 'สินค้า;ราคา\r\nชาดำ;40\r\n'],
  ['ja', '8fa495693b89bf8a690d0a8d67928382c582b73b3430300d0a', '商品;価格\r\n紅茶です;400\r\n'],
  ['ko', 'bbf3c7b03bb0a1b0dd0d0ac8abc2f73b343030300d0a', '상품;가격\r\n홍차;4000\r\n'],
  ['zh-CN', 'c9ccc6b73bbcdbb8f10d0abaecb2e83b34300d0a', '商品;价格\r\n红茶;40\r\n'],
  ['zh-TW', 'b0d3ab7e3bbbf9aee60d0aacf5aff93b34300d0a', '商品;價格\r\n紅茶;40\r\n'],
]) {
  test(`a file in the Windows code page of ${language} keeps its letters`, () => {
    assert.equal(read(hex, language), text);
    assert.equal(read(hex, 'en-US', language, 'en'), text);
  });
}

test('a French text stays French for a visitor who reads another script', () => {
  const written = 'Produit;Prix\r\nCr\xE8me br\xFBl\xE9e;4,50 \x80\r\n'
    + '\xAB\xA0CAF\xC9\xA0\xBB d\xE9j\xE0 vu;12 \xA3\r\n';
  for (const language of ['fr', 'ru', 'el', 'he', 'ar', 'th', 'ja', 'ko', 'zh-CN', 'zh-TW']) {
    assert.equal(read(windows1252(written), language),
      'Produit;Prix\r\nCrème brûlée;4,50 €\r\n«\xA0CAFÉ\xA0» déjà vu;12 £\r\n', language);
  }
});

test('a letter that two bytes of a code page happen to make in UTF-8 does not keep the file in UTF-8', () => {
  // "É" and the no-break space after it are the two bytes of a UTF-8 letter, "ɠ".
  assert.equal(read(windows1252('CAF\xC9\xA0: cr\xE8me br\xFBl\xE9e')), 'CAFÉ\xA0: crème brûlée');
});

test('a UTF-8 text with a damaged end stays UTF-8 for a visitor who reads its script', () => {
  const cut = Buffer.from('Чёрный чай;1 200 €').subarray(0, -1).toString('hex');
  assert.equal(read(cut, 'ru'), 'Чёрный чай;1 200 \uFFFD');
});

test('a short UTF-8 text stays UTF-8 when what an older program wrote in it is not strict UTF-8', () => {
  for (const [name, bytes] of [
    ['an emoji in two halves, as CESU-8 writes it', 'eda0bdedb880'],
    ['half an emoji', 'eda0bd'],
    ['the marks of letters lost before, and a cut letter', 'efbfbdefbfbdefbfbdefbfbdc3'],
  ]) {
    const text = read(Buffer.from('Qué día ').toString('hex') + bytes, 'es', 'ru');
    assert.ok(text.startsWith('Qué día \uFFFD'), `${name}: ${text}`);
  }
});
