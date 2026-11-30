// The Bible's shape, shared by the Bible Reader (components/bible/BibleReader)
// and its routes (/api/bible/*). Client-safe: no secrets, no server imports.

// Every book, in order, with its number of chapters.
export const BIBLE_BOOKS = [
  ['Genesis', 50], ['Exodus', 40], ['Leviticus', 27], ['Numbers', 36], ['Deuteronomy', 34], ['Joshua', 24], ['Judges', 21], ['Ruth', 4],
  ['1 Samuel', 31], ['2 Samuel', 24], ['1 Kings', 22], ['2 Kings', 25], ['1 Chronicles', 29], ['2 Chronicles', 36], ['Ezra', 10], ['Nehemiah', 13],
  ['Esther', 10], ['Job', 42], ['Psalms', 150], ['Proverbs', 31], ['Ecclesiastes', 12], ['Song of Solomon', 8], ['Isaiah', 66], ['Jeremiah', 52],
  ['Lamentations', 5], ['Ezekiel', 48], ['Daniel', 12], ['Hosea', 14], ['Joel', 3], ['Amos', 9], ['Obadiah', 1], ['Jonah', 4], ['Micah', 7],
  ['Nahum', 3], ['Habakkuk', 3], ['Zephaniah', 3], ['Haggai', 2], ['Zechariah', 14], ['Malachi', 4],
  ['Matthew', 28], ['Mark', 16], ['Luke', 24], ['John', 21], ['Acts', 28], ['Romans', 16], ['1 Corinthians', 16], ['2 Corinthians', 13],
  ['Galatians', 6], ['Ephesians', 6], ['Philippians', 4], ['Colossians', 4], ['1 Thessalonians', 5], ['2 Thessalonians', 3], ['1 Timothy', 6],
  ['2 Timothy', 4], ['Titus', 3], ['Philemon', 1], ['Hebrews', 13], ['James', 5], ['1 Peter', 5], ['2 Peter', 3], ['1 John', 5], ['2 John', 1],
  ['3 John', 1], ['Jude', 1], ['Revelation', 22],
];
export const OLD_TESTAMENT_COUNT = 39;

// The standard (USFM) code of each book, in the same order. The text source
// knows every edition by these, where English names fail for some (the
// Tagalog edition has no "Psalms", only "Awit" - or PSA).
const USFM = [
  'GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA', '1KI', '2KI', '1CH', '2CH', 'EZR', 'NEH', 'EST', 'JOB', 'PSA', 'PRO',
  'ECC', 'SNG', 'ISA', 'JER', 'LAM', 'EZK', 'DAN', 'HOS', 'JOL', 'AMO', 'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL',
  'MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL', '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB',
  'JAS', '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV',
];
export const usfmOf = (book) => USFM[BIBLE_BOOKS.findIndex(([b]) => b === book)] || null;

// The Gospels and the other long-form names a reader sees above the chapter.
const LONG_NAMES = {
  Matthew: 'The Gospel of Matthew', Mark: 'The Gospel of Mark', Luke: 'The Gospel of Luke', John: 'The Gospel of John',
  Psalms: 'The Book of Psalms', Proverbs: 'The Book of Proverbs', Acts: 'The Acts of the Apostles', Revelation: 'The Revelation to John',
};
export const longBookName = (book) => LONG_NAMES[book] || `The Book of ${book}`;

// "Psalm 23", never "Psalms 23": the book is Psalms, one of them is a psalm.
export const chapterLabel = (book, chapter) => `${book === 'Psalms' ? 'Psalm' : book} ${chapter}`;

// The translations on offer.
//   source 'api': the exact text, from a public-domain edition (bible-api.com)
//   source 'ai' : written out by the AI. The wording may not match the printed
//                 Bible, and the reader says so; kept because members asked for
//                 these versions and there is no licensed source for them yet.
export const BIBLE_VERSIONS = [
  { id: 'KJV', label: 'KJV', name: 'King James Version', source: 'api', api: 'kjv' },
  { id: 'BSB', label: 'BSB', name: 'Berean Standard Bible', source: 'api', api: 'bsb' },
  { id: 'WEB', label: 'WEB', name: 'World English Bible', source: 'api', api: 'web' },
  { id: 'TAGALOG', label: 'Tagalog', name: 'Ang Dating Biblia', source: 'api', api: 'tagalog' },
  { id: 'NIV', label: 'NIV', name: 'New International Version', source: 'ai' },
  { id: 'NKJV', label: 'NKJV', name: 'New King James Version', source: 'ai' },
  { id: 'AMP', label: 'AMP', name: 'Amplified Bible', source: 'ai' },
  { id: 'CEV', label: 'CEV', name: 'Contemporary English Version', source: 'ai' },
  { id: 'CEBUANO', label: 'Cebuano', name: 'Ang Biblia (Cebuano)', source: 'ai' },
];
export const DEFAULT_VERSION = 'KJV';
export const versionOf = (id) => BIBLE_VERSIONS.find((v) => v.id === String(id || '').toUpperCase()) || BIBLE_VERSIONS[0];

// The book a typed name means: "john", "Jn" is too short to guess, "1 cor",
// "psalm", "song of songs".
const ALIASES = {
  psalm: 'Psalms', ps: 'Psalms', songofsongs: 'Song of Solomon', song: 'Song of Solomon', canticles: 'Song of Solomon',
  mt: 'Matthew', mk: 'Mark', lk: 'Luke', jn: 'John', '1jn': '1 John', '2jn': '2 John', '3jn': '3 John',
};
const squash = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export function findBook(name) {
  const key = squash(name);
  if (!key) return null;
  if (ALIASES[key]) return BIBLE_BOOKS.find(([b]) => b === ALIASES[key]);
  const exact = BIBLE_BOOKS.find(([b]) => squash(b) === key);
  if (exact) return exact;
  if (key.length < 3) return null;
  return BIBLE_BOOKS.find(([b]) => squash(b).startsWith(key)) || null;
}

// "John 3:16", "1 Cor 13", "psalm 23:1-4" -> { book, chapter, verse, to }
export function parseReference(text) {
  const m = String(text || '').trim().match(/^(\d?\s*[a-z][a-z .]*?)\s*(\d+)(?:\s*:\s*(\d+)(?:\s*[-–]\s*(\d+))?)?$/i);
  if (!m) return null;
  const hit = findBook(m[1]);
  if (!hit) return null;
  const chapter = Math.max(1, Math.min(Number(m[2]), hit[1]));
  return { book: hit[0], chapter, verse: m[3] ? Number(m[3]) : null, to: m[4] ? Number(m[4]) : null };
}

// The chapters either side, across book boundaries.
export function neighbourChapters(book, chapter) {
  const i = BIBLE_BOOKS.findIndex(([b]) => b === book);
  if (i < 0) return { prev: null, next: null };
  const [, count] = BIBLE_BOOKS[i];
  const prev = chapter > 1 ? { book, chapter: chapter - 1 }
    : i > 0 ? { book: BIBLE_BOOKS[i - 1][0], chapter: BIBLE_BOOKS[i - 1][1] } : null;
  const next = chapter < count ? { book, chapter: chapter + 1 }
    : i < BIBLE_BOOKS.length - 1 ? { book: BIBLE_BOOKS[i + 1][0], chapter: 1 } : null;
  return { prev, next };
}

export const HIGHLIGHT_COLORS = ['y', 'g', 'b', 'p'];
export const NOTE_MAX = 1000;
