// Ask Joy's search sample questions against the built PDFs, the way she will:
// pdf.js text -> sections (chunkText) -> BM25 (searchKnowledge), copied from
// web/src/lib/joyKnowledge.js. Usage: node test_search.mjs questions.txt
// questions.txt: one per line, "audience | question" (audience: everyone, members, leaders).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const lib = await import('file:///d:/JSCI/jsci/web/node_modules/pdfjs-dist/legacy/build/pdf.mjs');
const CHUNK_TARGET = 1100;
async function pdfText(buffer) {
  const doc = await lib.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    let text = '';
    for (const it of items) { text += it.str || ''; text += it.hasEOL ? '\n' : (it.str && !/\s$/.test(it.str) ? ' ' : ''); }
    pages.push(text);
  }
  await doc.destroy();
  return pages.join('\n\n');
}
const normalizeText = (t) => String(t || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[ \t\u00a0]+/g, ' ').split('\n').map((l) => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
function chunkText(text) {
  const paras = String(text || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks = []; let cur = '';
  const push = () => { if (cur.trim()) chunks.push(cur.trim()); cur = ''; };
  for (const p of paras) {
    if (p.length > CHUNK_TARGET * 1.5) {
      const sentences = p.match(/[^.!?\n]+(?:[.!?]+|\n|$)\s*/g) || [p];
      for (const s of sentences) { if (cur && cur.length + s.length > CHUNK_TARGET) push(); cur += s; while (cur.length > CHUNK_TARGET * 1.5) { chunks.push(cur.slice(0, CHUNK_TARGET).trim()); cur = cur.slice(CHUNK_TARGET); } }
      continue;
    }
    if (cur && cur.length + p.length + 2 > CHUNK_TARGET) push();
    cur += (cur ? '\n\n' : '') + p;
  }
  push(); return chunks;
}
const STOP = new Set(`
a an the is are was were be been being am to of in on at for and or but nor with by from as into onto about above
it its this that these those there here what whats when where who whom whose which why how do does did done can
could would should will shall may might must i im me my mine we our ours us you your yours he him his she her hers
they them their theirs if so than then just also too very any some all each every more most much many such only own
same not no yes ok okay please pls tell know want like get give got have has had having let lets make need show see
one two thing things something anything hi hello hey thanks thank good morning afternoon evening joy
po ba ang ng sa mga ko mo na si ni kay ito iyan yan yung iyong ano paano kailan saan sino bakit pwede puwede gusto
ug og nga unsa unsaon kanus kanusa asa kinsa ngano ako ikaw siya kami kita sila naa wala diha dinhi kini kana
`.split(/\s+/).filter(Boolean));
const stem = (w) => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
const tokenize = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter((w) => w && (w.length > 1 || /\d/.test(w)) && !STOP.has(w)).map(stem);

const AUD = JSON.parse(readFileSync('audiences.json', 'utf8')); // { "file name": "members" }
const rows = [];
for (const f of readdirSync('pdf').filter((x) => x.endsWith('.pdf'))) {
  const title = f.replace(/\.pdf$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const text = normalizeText(await pdfText(readFileSync(join('pdf', f))));
  // Postgres refuses U+0000 in text ("unsupported Unicode escape sequence"), and
  // pdf.js produces it for any glyph without a Unicode mapping.
  const bad = [...text].filter((c) => /[\u0000-\u0008\u000b\u000c\u000e-\u001f�]/.test(c));
  if (bad.length) { console.error(`UPLOAD WOULD FAIL: ${f} has ${bad.length} control/unknown characters (${[...new Set(bad)].map((c) => `U+${c.charCodeAt(0).toString(16).padStart(4, '0')}`).join(', ')})`); process.exitCode = 1; }
  chunkText(text).forEach((content, idx) => rows.push({ title, idx, content, audience: AUD[f.replace(/\.pdf$/, '')] || 'everyone' }));
}
const df = new Map();
rows.forEach((r) => { const words = tokenize(`${r.title} ${r.content}`); r.tf = new Map(); words.forEach((w) => r.tf.set(w, (r.tf.get(w) || 0) + 1)); r.tf.forEach((_, w) => df.set(w, (df.get(w) || 0) + 1)); r.len = words.length || 1; });
const avgLen = rows.reduce((n, r) => n + r.len, 0) / rows.length;
const READS = { everyone: ['everyone'], members: ['everyone', 'members'], leaders: ['everyone', 'members', 'leaders'] };
function search(q, audiences, max = 4, maxChars = 5000) {
  const weights = new Map(); tokenize(q).forEach((w) => weights.set(w, 1));
  const asked = [...weights.keys()]; const scored = [];
  for (const row of rows) {
    if (!audiences.includes(row.audience)) continue;
    let score = 0; let matched = 0;
    weights.forEach((weight, w) => { const f = row.tf.get(w); if (!f) return; const d = df.get(w) || 0; const idf = Math.log(1 + (rows.length - d + 0.5) / (d + 0.5)); score += weight * idf * ((f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (row.len / avgLen)))); matched += 1; });
    const needed = asked.length <= 2 ? 1 : Math.ceil(asked.length * 0.4);
    if (score > 0 && matched >= needed) scored.push({ row, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const out = []; let used = 0;
  for (const { row, score } of scored) { if (out.length >= max) break; if (used + row.content.length > maxChars && out.length > 0) break; out.push({ row, score }); used += row.content.length; }
  return out;
}
const lens = rows.map((r) => r.content.length);
console.log(`${rows.length} sections from ${new Set(rows.map((r) => r.title)).size} documents; longest ${Math.max(...lens)} chars, average ${Math.round(lens.reduce((a, b) => a + b, 0) / lens.length)}`);
for (const line of readFileSync(process.argv[2] || 'questions.txt', 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))) {
  const [aud, q] = line.includes('|') ? line.split('|').map((s) => s.trim()) : ['members', line];
  const hits = search(q, READS[aud] || READS.members);
  console.log(`\n[${aud}] ${q}`);
  if (!hits.length) console.log('   (nothing found)');
  hits.forEach(({ row, score }) => {
    const heads = row.content.split('\n\n').map((p) => p.split('\n').find((l) => l && !/^(SANCTUARYHUB|Also asked)/.test(l)) || '').slice(0, 3).join(' / ');
    console.log(`   ${score.toFixed(2).padStart(6)}  ${row.title} #${row.idx}: ${heads.slice(0, 110)}`);
  });
}
