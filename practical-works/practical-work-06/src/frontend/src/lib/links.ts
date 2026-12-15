// Разбор wiki-ссылок [[Название]] и [[Название|алиас]] (формат Tempo).

export const WIKI_LINK_RE = /\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g;

export interface WikiLink {
  target: string; // название цели без алиаса
  alias: string | null;
  raw: string; // исходный текст ссылки целиком
}

export interface TextSegment {
  text: string;
  link: WikiLink | null;
}

function makeWikiLink(raw: string, target: string): WikiLink {
  let alias: string | null = null;
  const pipe = raw.indexOf("|");
  if (pipe !== -1) {
    const value = raw.slice(pipe + 1, -2).trim();
    alias = value || null;
  }
  return { target: target.trim(), alias, raw };
}

export function parseWikiLinks(text: string): WikiLink[] {
  const out: WikiLink[] = [];
  const re = new RegExp(WIKI_LINK_RE.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const link = makeWikiLink(m[0], m[1]);
    if (link.target) out.push(link);
  }
  return out;
}

/** Разбивает текст на сегменты «обычный текст | wiki-ссылка» для рендера. */
export function splitWikiSegments(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  const re = new RegExp(WIKI_LINK_RE.source, "g");
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      segments.push({ text: text.slice(last, m.index), link: null });
    }
    segments.push({ text: "", link: makeWikiLink(m[0], m[1]) });
    last = m.index + m[0].length;
  }
  if (last < text.length) {
    segments.push({ text: text.slice(last), link: null });
  }
  return segments;
}
