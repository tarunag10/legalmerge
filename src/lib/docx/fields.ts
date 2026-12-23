import { decodeXmlText, renderTextNode } from './text';

/**
 * Word merge fields (MERGEFIELD) are converted to `{{Name}}` placeholders
 * before the template is analysed. Simple fields (`w:fldSimple`) and complex
 * fields (begin, instrText, separate, result, end) are both supported.
 *
 * A field is left unchanged when it spans paragraphs, holds another field,
 * or has no readable field name. The health check warns about those.
 */

type XmlEdit = { start: number; end: number; value: string };

type SimpleField = {
  start: number;
  end: number;
  name: string;
  inner: string;
  selfClosing: boolean;
};

type ComplexField = {
  start: number;
  end: number;
  instr: string;
  rPr: string;
  nested: boolean;
};

const SIMPLE_OPEN = /<w:fldSimple\b[^>]*>/gi;
const RUN = /<w:r\b[^>]*>[\s\S]*?<\/w:r>/g;
const RUN_PROPS = /<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>/i;

function firstRunProps(xml: string): string {
  return RUN_PROPS.exec(xml)?.[0] ?? '';
}

function placeholderRun(rPr: string, name: string): string {
  return `<w:r>${rPr}${renderTextNode(`{{${name}}}`)}</w:r>`;
}

/** Read the merge field name from a field code such as `MERGEFIELD Name \* MERGEFORMAT`. */
export function parseMergeFieldName(code: string): string | null {
  const text = code.trim();
  const match = /^MERGEFIELD(?:\s+|$)([\s\S]*)$/i.exec(text);
  if (!match) return null;
  const rest = (match[1] ?? '').trimStart();
  let name: string;
  if (rest.startsWith('"')) {
    const end = rest.indexOf('"', 1);
    if (end === -1) return null;
    name = rest.slice(1, end);
  } else {
    const token = /^[^\s\\]+/.exec(rest);
    if (!token) return null;
    name = token[0];
  }
  name = name.trim();
  if (!name || name.length > 200 || /[{}]/.test(name)) return null;
  // A control character never belongs in a placeholder name.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F]/.test(name)) return null;
  return name;
}

function fieldNameFromTag(tag: string): string | null {
  const attr = /\bw:instr\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
  if (!attr) return null;
  return parseMergeFieldName(decodeXmlText(attr[1] ?? attr[2] ?? ''));
}

function readSimpleFields(xml: string): SimpleField[] {
  const fields: SimpleField[] = [];
  SIMPLE_OPEN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SIMPLE_OPEN.exec(xml)) !== null) {
    const start = match.index;
    const openEnd = start + match[0].length;
    const tag = match[0];
    const selfClosing = /\/\s*>$/.test(tag);
    const name = fieldNameFromTag(tag);

    if (selfClosing) {
      if (name) fields.push({ start, end: openEnd, name, inner: '', selfClosing: true });
      continue;
    }

    const closeStart = xml.indexOf('</w:fldSimple>', openEnd);
    if (closeStart === -1) continue;
    const closeEnd = closeStart + '</w:fldSimple>'.length;
    if (name) {
      fields.push({
        start,
        end: closeEnd,
        name,
        inner: xml.slice(openEnd, closeStart),
        selfClosing: false,
      });
    }
    SIMPLE_OPEN.lastIndex = closeEnd;
  }
  return fields;
}

function scanComplexFields(xml: string): ComplexField[] {
  type Open = {
    start: number;
    instr: string;
    separate: boolean;
    rPr: string;
    nested: boolean;
  };

  const fields: ComplexField[] = [];
  const stack: Open[] = [];
  RUN.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = RUN.exec(xml)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    const content = match[0];
    const typeMatch = /<w:fldChar\b[^>]*\bw:fldCharType\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(
      content,
    );
    const type = (typeMatch?.[1] ?? typeMatch?.[2] ?? '').toLowerCase();
    let instr = '';
    const instrPattern = /<w:instrText\b[^>]*>([\s\S]*?)<\/w:instrText>/gi;
    let instrMatch: RegExpExecArray | null;
    while ((instrMatch = instrPattern.exec(content)) !== null) {
      instr += decodeXmlText(instrMatch[1] ?? '');
    }

    const top = stack[stack.length - 1];
    if (type === 'begin') {
      stack.push({
        start,
        instr,
        separate: false,
        rPr: '',
        nested: stack.length > 0,
      });
      continue;
    }
    if (!top) continue;

    if (instr && !top.separate) top.instr += instr;
    if (type === 'separate') {
      top.separate = true;
      continue;
    }
    if (type === 'end') {
      stack.pop();
      fields.push({ start: top.start, end, instr: top.instr, rPr: top.rPr, nested: top.nested });
      continue;
    }
    if (top.separate && !top.rPr) {
      top.rPr = firstRunProps(content);
    }
  }

  return fields;
}

function applyEdits(xml: string, edits: XmlEdit[]): string {
  if (edits.length === 0) return xml;
  const sorted = [...edits].sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: XmlEdit[] = [];
  let lastEnd = -1;
  for (const edit of sorted) {
    if (edit.start < lastEnd) continue;
    kept.push(edit);
    lastEnd = edit.end;
  }
  let out = xml;
  for (let index = kept.length - 1; index >= 0; index -= 1) {
    const edit = kept[index]!;
    out = out.slice(0, edit.start) + edit.value + out.slice(edit.end);
  }
  return out;
}

/** Convert simple and complex Word MERGEFIELD fields to `{{Name}}` placeholders. */
export function normalizeMergeFields(xml: string): string {
  if (!/<w:(?:fldSimple|fldChar|instrText)\b/i.test(xml)) return xml;
  const edits: XmlEdit[] = [];
  for (const field of readSimpleFields(xml)) {
    if (!field.selfClosing && /<\/?w:p[\s>]/.test(field.inner)) continue;
    edits.push({
      start: field.start,
      end: field.end,
      value: placeholderRun(firstRunProps(field.inner), field.name),
    });
  }

  for (const field of scanComplexFields(xml)) {
    if (field.nested) continue;
    const name = parseMergeFieldName(field.instr);
    if (!name) continue;
    const span = xml.slice(field.start, field.end);
    if (/<\/?w:p[\s>]/.test(span)) continue;
    edits.push({
      start: field.start,
      end: field.end,
      value: placeholderRun(field.rPr, name),
    });
  }

  // Simple fields already in the edit list cover their own span; a complex
  // field inside a simple field result is not converted.
  return applyEdits(xml, edits);
}

/** Names of MERGEFIELD fields in the part, in document order. */
export function collectMergeFieldNames(xml: string): string[] {
  if (!/<w:(?:fldSimple|fldChar|instrText)\b/i.test(xml)) return [];
  const found: { start: number; name: string }[] = [];
  for (const field of readSimpleFields(xml)) {
    found.push({ start: field.start, name: field.name });
  }
  for (const field of scanComplexFields(xml)) {
    const name = parseMergeFieldName(field.instr);
    if (name) found.push({ start: field.start, name });
  }
  return found.sort((a, b) => a.start - b.start).map((entry) => entry.name);
}
