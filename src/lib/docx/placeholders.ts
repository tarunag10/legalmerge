import { parseTemplate } from './blocks';
import { normalizeMergeFields } from './fields';
import { parseRuns } from './text';

export type PlaceholderMatch = {
  /** The text between the braces, trimmed. */
  name: string;
  /** Offsets in the projection. */
  start: number;
  end: number;
  /** Number of text nodes the placeholder covers. More than one means a split run. */
  nodeCount: number;
};

// A NUL byte never belongs in a placeholder name; the range keeps it out.
// eslint-disable-next-line no-control-regex
const PLACEHOLDER = /\{\{([^{}\u0000]{1,200})\}\}/g;

export function findPlaceholders(
  projection: string,
  nodes: { textStart: number; textEnd: number }[] = [],
): PlaceholderMatch[] {
  const found: PlaceholderMatch[] = [];
  PLACEHOLDER.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = PLACEHOLDER.exec(projection)) !== null) {
    const name = match[1].trim();
    if (!name) continue;

    const start = match.index;
    const end = match.index + match[0].length;
    const nodeCount = nodes.length
      ? nodes.filter((node) => node.textEnd > start && node.textStart < end).length
      : 1;

    found.push({ name, start, end, nodeCount });
    if (match[0].length === 0) PLACEHOLDER.lastIndex += 1;
  }

  return found;
}

/**
 * Data names in a part, in order, de-duplicated case-insensitively. This
 * includes placeholders and the column name of each block tag. Closing tags,
 * `{{.}}` and `{{@index}}` are not data names.
 */
export function collectPlaceholders(xml: string): string[] {
  const { projection } = parseRuns(normalizeMergeFields(xml));
  return parseTemplate(projection).placeholders;
}
