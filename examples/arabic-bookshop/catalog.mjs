// The bookshop's catalog and its one search tool, which the MCP server of server.mjs serves to the chat. The
// catalog and the tool's description are in Arabic, since the page and its visitors are: the model reads the
// moods of the enum, and an English mood word would find no book.

export const BOOKS = [
  { title: 'ذاكرة الجسد', author: 'أحلام مستغانمي', mood: ['رومانسي', 'حزين'], pages: 320 },
  { title: 'عزازيل', author: 'يوسف زيدان', mood: ['غامض', 'تاريخي'], pages: 400 },
  { title: 'يوتوبيا', author: 'أحمد خالد توفيق', mood: ['ساخر', 'خفيف'], pages: 200 },
  { title: 'رجال في الشمس', author: 'غسان كنفاني', mood: ['حزين', 'هادي'], pages: 120 },
  { title: 'مالك الحزين', author: 'إبراهيم عبد المجيد', mood: ['تاريخي', 'هادي'], pages: 300 },
];

// The catalog's mood words, offered to the model as the only values of `mood`: a word outside them, such as
// مرح for the catalog's ساخر, would find no book.
export const MOODS = [...new Set(BOOKS.flatMap((book) => book.mood))].sort();

// A limit above the longest book filters nothing, so the schema stops there.
const LONGEST_BOOK = Math.max(...BOOKS.map((book) => book.pages));

export const SEARCH_BOOKS = 'search_books';

export const BOOK_TOOLS = [
  {
    name: SEARCH_BOOKS,
    description: 'يبحث في كتالوج المكتبة عن كتب حسب المزاج وعدد الصفحات الأقصى.',
    inputSchema: {
      type: 'object',
      properties: {
        mood: { type: 'string', enum: MOODS, description: 'المزاج الذي يطلبه الزائر. اتركه فارغًا لأي مزاج.' },
        maxPages: {
          type: 'number',
          maximum: LONGEST_BOOK,
          description: 'أقصى عدد صفحات يقبله الزائر. اتركه فارغًا لأي عدد.',
        },
      },
    },
    // readOnlyHint tells an MCP client that the search only reads the catalog, so the client may run it without
    // asking the visitor first.
    annotations: { readOnlyHint: true },
  },
];

export function searchBooks(args) {
  const mood = typeof args.mood === 'string' ? args.mood.toLowerCase() : null;
  const maxPages = typeof args.maxPages === 'number' ? args.maxPages : Infinity;
  return BOOKS.filter((book) => (!mood || book.mood.includes(mood)) && book.pages <= maxPages);
}
