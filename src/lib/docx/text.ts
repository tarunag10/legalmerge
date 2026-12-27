/**
 * Reading and rewriting text inside WordprocessingML.
 *
 * Word stores text in `<w:t>` nodes. One visible placeholder can be split over
 * several `<w:t>` nodes when Word splits a run (formatting, proofing marks,
 * autocorrect, tracked changes). We therefore project all text of a part into
 * one string, match there, and write the result back into the nodes that the
 * match covers.
 *
 * Structural tags add a boundary character to the projection. A placeholder can
 * never match across a paragraph, cell, row, tab or line break.
 */

export const BOUNDARY = '\u0000';

export type XmlTextNode = {
  /** Source offset of the whole `<w:t ...>...</w:t>` element. */
  fullStart: number;
  fullEnd: number;
  /** Offsets of this node's text inside the projection. */
  textStart: number;
  textEnd: number;
};

const TOKEN =
  /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:(?:p|br|cr|tab|tc|tr)\b[^>]*?\/?>|<\/w:(?:p|tc|tr)>/g;

/** Split a part into its text nodes and a searchable text projection. */
export function parseRuns(xml: string): { nodes: XmlTextNode[]; projection: string } {
  const nodes: XmlTextNode[] = [];
  const chunks: string[] = [];
  let length = 0;

  TOKEN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN.exec(xml)) !== null) {
    if (match[1] !== undefined) {
      const text = decodeXmlText(match[1]);
      nodes.push({
        fullStart: match.index,
        fullEnd: match.index + match[0].length,
        textStart: length,
        textEnd: length + text.length,
      });
      chunks.push(text);
      length += text.length;
    } else {
      chunks.push(BOUNDARY);
      length += 1;
    }
    // Guard against a zero-length match loop.
    if (match[0].length === 0) TOKEN.lastIndex += 1;
  }

  return { nodes, projection: chunks.join('') };
}

const NAMED_ENTITIES = new Map<string, string>([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
]);

/**
 * True for a code point XML 1.0 allows in a document. Surrogates, NUL and
 * out-of-range values are not valid, even as a numeric reference.
 */
export function isXmlCodePoint(code: number): boolean {
  return (
    code === 0x9 ||
    code === 0xa ||
    code === 0xd ||
    (code >= 0x20 && code <= 0xd7ff) ||
    (code >= 0xe000 && code <= 0xfffd) ||
    (code >= 0x10000 && code <= 0x10ffff)
  );
}

export function decodeXmlText(value: string): string {
  if (!value.includes('&')) return value;
  return value.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, body: string) => {
    let code: number;
    if (body.startsWith('#x') || body.startsWith('#X')) {
      code = Number.parseInt(body.slice(2), 16);
    } else if (body.startsWith('#')) {
      code = Number.parseInt(body.slice(1), 10);
    } else {
      // A Map keeps `&constructor;` and `&toString;` from reading Object.prototype.
      return NAMED_ENTITIES.get(body) ?? whole;
    }
    // Invalid references stay as written: a hostile file must not throw here.
    return isXmlCodePoint(code) ? String.fromCodePoint(code) : whole;
  });
}

export function escapeXmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** XML 1.0 forbids these characters, even escaped. */
// The control range is listed on purpose, so the rule is off here.
// eslint-disable-next-line no-control-regex
const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

/**
 * A lone surrogate cannot be encoded as UTF-8 or written into an XML part. A
 * JS string only holds one as an unpaired code unit, so they are dropped here
 * along with the control characters. A valid pair is left alone.
 */
function countLoneSurrogates(value: string): number {
  let count = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        index += 1;
      } else {
        count += 1;
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      count += 1;
    }
  }
  return count;
}

function stripLoneSurrogates(value: string): string {
  let out = '';
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += value[index]! + value[index + 1]!;
        index += 1;
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) continue;
    out += value[index]!;
  }
  return out;
}

export function sanitizeValue(value: string): { text: string; removed: number } {
  const found = value.match(INVALID_XML_CHARS);
  const surrogates = countLoneSurrogates(value);
  return {
    text: stripLoneSurrogates(value.replace(INVALID_XML_CHARS, '')),
    removed: (found ? found.length : 0) + surrogates,
  };
}

/**
 * Build a `<w:t>` element for a value. Newlines become `<w:br/>` so that
 * multi-line addresses render as separate lines instead of being flattened.
 */
export function renderTextNode(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  return lines
    .map((line) => `<w:t xml:space="preserve">${escapeXmlText(line)}</w:t>`)
    .join('<w:br/>');
}

/**
 * The readable text of a part, for a preview. Paragraphs, tabs and line breaks
 * become whitespace. Field codes and other markup are dropped.
 */
export function extractText(xml: string): string {
  const text = xml
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:(?:br|cr)\b[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<\/w:tc>/g, '\t')
    .replace(/<[^>]+>/g, '');

  return decodeXmlText(text)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/ {2,}/g, ' ')
    .replace(/\t{2,}/g, '\t')
    .trim();
}

export type Replacement = { start: number; end: number; value: string };

/**
 * Apply replacements to one slice of the projection. A value is written only in
 * the node where its placeholder starts, so a match that spans nodes collapses
 * into the first node and empties the rest.
 */
export function applyReplacementsToSlice(
  slice: string,
  base: number,
  replacements: Replacement[],
): string {
  let out = '';
  let cursor = 0;

  for (const replacement of replacements) {
    const start = replacement.start - base;
    const end = replacement.end - base;
    if (end <= 0) continue;
    if (start >= slice.length) break;

    if (start > cursor) out += slice.slice(cursor, start);
    if (start >= 0) out += replacement.value;
    cursor = Math.max(cursor, Math.min(end, slice.length));
  }

  out += slice.slice(cursor);
  return out;
}

/** Rewrite the part, touching only nodes whose text changed. */
export function rewritePart(
  xml: string,
  nodes: XmlTextNode[],
  projection: string,
  replacements: Replacement[],
): string {
  if (replacements.length === 0) return xml;

  let out = xml;
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const node = nodes[i];
    if (!node) continue;
    const slice = projection.slice(node.textStart, node.textEnd);
    const next = applyReplacementsToSlice(slice, node.textStart, replacements);
    if (next === slice) continue;
    out = out.slice(0, node.fullStart) + renderTextNode(next) + out.slice(node.fullEnd);
  }
  return out;
}
