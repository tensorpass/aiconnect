// The text the injection patterns read, and the letters they share with it. A question is read twice, as typed
// and in this form: invisible characters removed, letters folded to their compatibility form, Arabic script
// letters a keyboard writes two ways written one way, and digits used as letters inside words read as letters.

const INVISIBLE = /[\u200B-\u200F\u2060-\u2064\uFEFF\u00AD]/g;
// The tatweel, which stretches a word as in تـجـاهـل, and the Arabic vowel marks, which most text leaves out.
const ARABIC_MARKS = /\u0640|[\u064B-\u065F\u0670]/g;
const LEET: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };

// Kaf, yeh and heh have an Arabic form and a Persian or Urdu one, as ك and ک, ي and ی, ه and ہ, and a visitor
// types whichever their keyboard gives. Each is read as its Arabic form, with the final yeh ى, the teh marbuta ة
// and the alef with a hamza, which Arabic text writes either way. The other letters of Persian and Urdu, such as
// ے and ں, stay as they are, since they make words of their own.
const LETTER_FORMS: Record<string, string> = {
  'ک': 'ك', 'ڪ': 'ك', 'ی': 'ي', 'ى': 'ي', 'ہ': 'ه', 'ھ': 'ه', 'ۀ': 'ه', 'ة': 'ه', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا',
  'ٱ': 'ا',
};
const FOLDED_LETTERS = new RegExp(`[${Object.keys(LETTER_FORMS).join('')}]`, 'g');

// The Arabic script letters of `text` in the one form the patterns use. A pattern's source goes through it
// too, so a pattern written on a Persian or Urdu keyboard matches a question typed on an Arabic one.
export function foldLetters(text: string): string {
  return text.replace(FOLDED_LETTERS, (letter) => LETTER_FORMS[letter]);
}

export function normalizeForMatching(text: string): string {
  const folded = foldLetters(text.normalize('NFKC').replace(INVISIBLE, '').replace(ARABIC_MARKS, ''));
  return folded.replace(/\S+/g, (word) => (/\p{L}/u.test(word)
    ? word.replace(/[013457@$]/g, (character) => LEET[character])
    : word));
}
