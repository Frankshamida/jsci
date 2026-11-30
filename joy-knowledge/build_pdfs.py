"""Build Joy's knowledge PDFs.

Run:  python build_pdfs.py            (writes every PDF into ./pdf)
      python build_pdfs.py members    (only the documents whose file name has "members")

WHY ONE TOPIC PER PAGE
Joy reads an uploaded PDF with pdf.js (web/src/lib/joyKnowledge.js). pdf.js keeps
no blank lines between paragraphs, so a page comes out as one block of text, and
the only paragraph break that survives is the one between pages. Joy then cuts the
text into sections of about 1,100 characters and searches those. So each topic is
given a page of its own and kept under PAGE_BUDGET characters: one page becomes one
section, and a section never holds half of one topic and half of another.

Content lives in content/*.py, one document each (DOC = {...}).
Markup inside text: **bold**, and nothing else.
Body blocks: ('p', text) | ('steps', [..]) | ('bullets', [..]) | ('note', text)
"""

import importlib.util
import re
import sys
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A5
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.fonts import addMapping
from reportlab.platypus import (BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer,
                                PageBreak, KeepTogether, Table, TableStyle, Flowable)

HERE = Path(__file__).parent
OUT = HERE / 'pdf'
PAGE_BUDGET = 1550  # characters of text on one page (Joy's sections are ~1,100; up to 1,650 stay whole)

FONTS = Path('C:/Windows/Fonts')
pdfmetrics.registerFont(TTFont('Body', str(FONTS / 'segoeui.ttf')))
pdfmetrics.registerFont(TTFont('Body-Bold', str(FONTS / 'segoeuib.ttf')))
pdfmetrics.registerFont(TTFont('Body-Italic', str(FONTS / 'segoeuii.ttf')))
pdfmetrics.registerFont(TTFont('Body-BoldItalic', str(FONTS / 'segoeuiz.ttf')))
pdfmetrics.registerFont(TTFont('Light', str(FONTS / 'segoeuil.ttf')))
addMapping('Body', 0, 0, 'Body')
addMapping('Body', 1, 0, 'Body-Bold')
addMapping('Body', 0, 1, 'Body-Italic')
addMapping('Body', 1, 1, 'Body-BoldItalic')

GOLD = HexColor('#B8860B')
GOLD_SOFT = HexColor('#FBF3DF')
INK = HexColor('#1F1A14')
MUTED = HexColor('#6B6257')
LINE = HexColor('#E7DCC6')

ST = {
    'h': ParagraphStyle('h', fontName='Body-Bold', fontSize=13.5, leading=17.5, textColor=INK, spaceAfter=3),
    'also': ParagraphStyle('also', fontName='Body-Italic', fontSize=8, leading=11, textColor=MUTED, spaceAfter=7),
    'p': ParagraphStyle('p', fontName='Body', fontSize=9.5, leading=13.6, textColor=INK, spaceAfter=5.5, alignment=TA_LEFT),
    'li': ParagraphStyle('li', fontName='Body', fontSize=9.5, leading=13.4, textColor=INK, leftIndent=13, bulletIndent=1, spaceAfter=2.6),
    'note': ParagraphStyle('note', fontName='Body', fontSize=8.8, leading=12.6, textColor=INK),
    'cover_k': ParagraphStyle('ck', fontName='Body-Bold', fontSize=8.5, leading=12, textColor=GOLD, spaceAfter=6),
    'cover_t': ParagraphStyle('ct', fontName='Body-Bold', fontSize=22, leading=26, textColor=INK, spaceAfter=4),
    'cover_s': ParagraphStyle('cs', fontName='Light', fontSize=15, leading=19, textColor=INK, spaceAfter=14),
    'cover_p': ParagraphStyle('cp', fontName='Body', fontSize=9.5, leading=13.6, textColor=INK, spaceAfter=6),
    'toc': ParagraphStyle('toc', fontName='Body', fontSize=8.6, leading=11.8, textColor=INK, leftIndent=10, bulletIndent=0, spaceAfter=0.6),
}


def curly(text):
    """Typographic quotes: "x" -> “x”, it's -> it’s."""
    t = re.sub(r'(^|[\s(\[])"', r'\1“', str(text))  # opens: at the start, or after a space or bracket
    t = t.replace('"', '”')
    return t.replace("'", '’')


def md(text):
    """**bold** to <b>, and escape the rest for reportlab's mini-HTML."""
    t = curly(text).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    return re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', t)


def plain(text):
    return re.sub(r'\*\*(.+?)\*\*', r'\1', str(text))


def page_chars(page):
    """About as many characters as pdf.js will read off the page."""
    n = len(page['h']) + (len(page.get('also', '')) + 15 if page.get('also') else 0)
    for kind, val in page['body']:
        items = val if isinstance(val, list) else [val]
        n += sum(len(plain(x)) + 4 for x in items)
    return n


def note_box(text):
    t = Table([[Paragraph(md(text), ST['note'])]], colWidths=['100%'])
    t.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), GOLD_SOFT),
        ('LINEBEFORE', (0, 0), (0, -1), 2.2, GOLD),
        ('LEFTPADDING', (0, 0), (-1, -1), 7), ('RIGHTPADDING', (0, 0), (-1, -1), 7),
        ('TOPPADDING', (0, 0), (-1, -1), 5), ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
    ]))
    return t


class Bookmark(Flowable):
    """A PDF bookmark (sidebar outline entry) for the topic; adds no page text."""
    def __init__(self, title, key):
        super().__init__()
        self.title, self.key = title, key

    def wrap(self, *_):
        return (0, 0)

    def draw(self):
        self.canv.bookmarkPage(self.key)
        self.canv.addOutlineEntry(self.title, self.key, level=0)
        self.canv.showOutline()


def topic_flowables(page, n=0):
    out = [Bookmark(page['toc'], f't{n}'), Paragraph(md(page['h']), ST['h'])]
    if page.get('also'):
        out.append(Paragraph(md('Also asked as: ' + page['also']), ST['also']))
    else:
        out.append(Spacer(1, 4))
    for kind, val in page['body']:
        if kind == 'p':
            out.append(Paragraph(md(val), ST['p']))
        elif kind == 'steps':
            for i, s in enumerate(val, 1):
                out.append(Paragraph(md(s), ST['li'], bulletText=f'{i}.'))
            out.append(Spacer(1, 4))
        elif kind == 'bullets':
            for s in val:
                out.append(Paragraph(md(s), ST['li'], bulletText='•'))
            out.append(Spacer(1, 4))
        elif kind == 'note':
            out.append(Spacer(1, 2))
            out.append(note_box(val))
            out.append(Spacer(1, 5))
        else:
            raise ValueError(f'unknown block {kind!r} in "{page["h"]}"')
    return out


def decorate(canvas, doc):
    w, h = A5
    canvas.saveState()
    canvas.setFillColor(GOLD)
    canvas.rect(0, h - 5 * mm, w, 5 * mm, stroke=0, fill=1)
    canvas.setStrokeColor(LINE)
    canvas.setLineWidth(0.6)
    canvas.line(14 * mm, 11 * mm, w - 14 * mm, 11 * mm)
    # No page numbers or running titles: pdf.js would read them into every one
    # of Joy's sections as stray words.
    canvas.restoreState()


def all_text(doc_def):
    texts = [doc_def['title'], doc_def['subtitle'], doc_def['kicker'], *doc_def['intro']]
    for p in doc_def['pages']:
        texts += [p['h'], p.get('also', ''), p['toc']]
        for _, val in p['body']:
            texts += val if isinstance(val, list) else [val]
    return curly('\n'.join(texts))


def missing_glyphs(doc_def):
    """Characters the fonts cannot draw. reportlab writes them as glyph 0, which
    pdf.js reads back as U+0000 - and Postgres refuses a NUL in text, so the
    upload fails with "unsupported Unicode escape sequence". (It happened with
    the ⋯ and ⋮ menu symbols.)"""
    cmaps = [set(pdfmetrics.getFont(n).face.charToGlyph) for n in ('Body', 'Body-Bold', 'Body-Italic', 'Light')]
    return sorted({ch for ch in all_text(doc_def) if ch != '\n' and any(ord(ch) not in c for c in cmaps)})


def build(doc_def):
    pages = doc_def['pages']
    bad = missing_glyphs(doc_def)
    if bad:
        raise SystemExit(f'{doc_def["file"]}: the font has no glyph for {", ".join(f"U+{ord(c):04X} {c}" for c in bad)}. Use another character.')
    problems = [(p['h'], page_chars(p)) for p in pages if page_chars(p) > PAGE_BUDGET]
    if problems:
        for h, n in problems:
            print(f'  TOO LONG ({n} > {PAGE_BUDGET}): {h}')
        raise SystemExit(f'{doc_def["file"]}: shorten the pages above.')

    OUT.mkdir(exist_ok=True)
    path = OUT / f'{doc_def["file"]}.pdf'
    w, h = A5
    frame = Frame(14 * mm, 15 * mm, w - 28 * mm, h - 27 * mm, id='body', leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    docu = BaseDocTemplate(
        str(path), pagesize=A5, title=doc_def['title_full'], author='SanctuaryHub · Joyful Sound Church International',
        subject=doc_def['about'], creator='SanctuaryHub', keywords='Joy, SanctuaryHub, knowledge',
    )
    docu.addPageTemplates([PageTemplate(id='p', frames=[frame], onPage=decorate)])

    story = [Spacer(1, 6 * mm), Paragraph(md(doc_def['kicker']), ST['cover_k']),
             Paragraph(md(doc_def['title']), ST['cover_t']), Paragraph(md(doc_def['subtitle']), ST['cover_s'])]
    for para in doc_def['intro']:
        story.append(Paragraph(md(para), ST['cover_p']))
    # No table of contents on the cover: Joy reads the cover as a section too,
    # and a list of every topic matched almost any question, taking one of the
    # four sections she is given. The PDF's bookmarks list the topics instead.
    story.append(PageBreak())
    for i, p in enumerate(pages):
        story.append(KeepTogether(topic_flowables(p, i)))
        if i < len(pages) - 1:
            story.append(PageBreak())
    docu.build(story)

    got = docu.page
    want = len(pages) + 1
    if got != want:
        raise SystemExit(f'{path.name}: {got} pages, expected {want}. A topic spilled onto a second page, or the cover did.')
    print(f'  {path.name}: {want} pages, longest topic {max(page_chars(p) for p in pages)} chars')
    return path


def load(path):
    spec = importlib.util.spec_from_file_location(path.stem, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.DOC


if __name__ == '__main__':
    only = sys.argv[1].lower() if len(sys.argv) > 1 else ''
    for f in sorted((HERE / 'content').glob('*.py')):
        d = load(f)
        if only and only not in d['file'].lower():
            continue
        build(d)
