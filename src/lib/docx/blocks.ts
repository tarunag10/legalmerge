import { AppError } from '../errors';

/**
 * Template syntax for conditional blocks and repeatable rows.
 *
 *   {{#if Name}}...{{/if}}
 *   {{#unless Name}}...{{/unless}}
 *   {{#each Items}}...{{/each}}
 *
 * Inside an each block, `{{.}}` is the current item and `{{@index}}` is its
 * 1-based position. This parser is a small scanner over the text projection. It
 * uses no eval and no Function constructor.
 */

export type BlockDirective = 'if' | 'unless' | 'each';

export type TagRange = { start: number; end: number };

export type TemplateBlockSummary = { kind: BlockDirective; field: string };

export type TextItem = { type: 'text'; start: number; end: number };

export type LocalItem = { type: 'local'; kind: 'item' | 'index'; start: number; end: number };

export type BlockNode = {
  type: 'block';
  directive: BlockDirective;
  field: string;
  open: TagRange;
  close: TagRange;
  items: BlockItem[];
  /** Set by the analyser: true when both tags are in the same paragraph. */
  inline?: boolean;
  /** Set by the analyser: XML span of the paragraph or row that the block covers. */
  unit?: { start: number; end: number };
};

export type BlockItem = TextItem | LocalItem | BlockNode;

export type ParsedTemplate = {
  items: BlockItem[];
  /** Every block, in open-tag order. */
  blocks: BlockNode[];
  /** Data fields in template order: placeholders plus block fields. */
  placeholders: string[];
  hasBlocks: boolean;
  hasLocals: boolean;
};

// A NUL byte never belongs in a tag; the range keeps it out.
// eslint-disable-next-line no-control-regex
const TAG = /\{\{([^{}\u0000]{1,200})\}\}/g;
const OPEN = /^#\s*(if|unless|each)(?:\s+([\s\S]+))?$/;
const CLOSE = /^\/\s*(if|unless|each)\s*$/;

export function templateError(message: string): AppError {
  return new AppError(
    'TEMPLATE_INVALID',
    message,
    'Check the {{#if}}, {{#unless}} and {{#each}} tags in the template.',
  );
}

export function parseTemplate(projection: string): ParsedTemplate {
  const root: { items: BlockItem[] } = { items: [] };
  const stack: BlockNode[] = [];
  const blocks: BlockNode[] = [];
  const placeholders: string[] = [];
  const seen = new Set<string>();
  let hasLocals = false;
  let eachDepth = 0;
  let cursor = 0;

  const currentItems = (): BlockItem[] =>
    stack.length > 0 ? stack[stack.length - 1]!.items : root.items;

  const addPlaceholder = (name: string) => {
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    placeholders.push(name);
  };

  const pushGap = (end: number) => {
    const start = cursor;
    if (end > start) currentItems().push({ type: 'text', start, end });
    cursor = end;
  };

  TAG.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TAG.exec(projection)) !== null) {
    const inner = match[1].trim();
    if (!inner) continue;

    const start = match.index;
    const end = start + match[0].length;

    if (inner.startsWith('#')) {
      const open = OPEN.exec(inner);
      if (!open) {
        throw templateError(
          `Unknown block tag {{${inner}}}. Use {{#if Field}}, {{#unless Field}} or {{#each Field}}.`,
        );
      }
      const directive = open[1] as BlockDirective;
      const field = (open[2] ?? '').trim();
      if (!field) {
        throw templateError(`The block tag {{${inner}}} needs a column name.`);
      }
      pushGap(start);
      const block: BlockNode = {
        type: 'block',
        directive,
        field,
        open: { start, end },
        close: { start: end, end },
        items: [],
      };
      currentItems().push(block);
      blocks.push(block);
      stack.push(block);
      addPlaceholder(field);
      if (directive === 'each') eachDepth += 1;
      cursor = end;
      continue;
    }

    if (inner.startsWith('/')) {
      const close = CLOSE.exec(inner);
      if (!close) {
        throw templateError(`Unknown closing tag {{${inner}}}.`);
      }
      const directive = close[1] as BlockDirective;
      pushGap(start);
      const top = stack.pop();
      if (!top) {
        throw templateError(`The tag {{/${directive}}} has no matching opening tag.`);
      }
      if (top.directive !== directive) {
        throw templateError(
          `The tag {{/${directive}}} closes {{#${top.directive} ${top.field}}}. Check the block tags.`,
        );
      }
      top.close = { start, end };
      if (directive === 'each') eachDepth -= 1;
      cursor = end;
      continue;
    }

    if (inner === '.' || inner === '@index') {
      if (eachDepth === 0) {
        throw templateError(`The tag {{${inner}}} can only be used inside an {{#each}} block.`);
      }
      pushGap(start);
      currentItems().push({
        type: 'local',
        kind: inner === '.' ? 'item' : 'index',
        start,
        end,
      });
      hasLocals = true;
      cursor = end;
      continue;
    }

    addPlaceholder(inner);
  }

  pushGap(projection.length);

  if (stack.length > 0) {
    const open = stack[stack.length - 1]!;
    throw templateError(
      `The block tag {{#${open.directive} ${open.field}}} has no matching {{/${open.directive}}}.`,
    );
  }

  return {
    items: root.items,
    blocks,
    placeholders,
    hasBlocks: blocks.length > 0,
    hasLocals,
  };
}

/**
 * A value is true when it is not empty and not `false`, `no` or `0` (any
 * letter case). Everything else is true.
 */
export function conditionIsTrue(value: string): boolean {
  const text = value.trim().toLowerCase();
  return text !== '' && text !== 'false' && text !== 'no' && text !== '0';
}

/** Split a repeat column value on semicolons and line breaks. Empty items are dropped. */
export function splitItems(value: string): string[] {
  return value
    .split(/;|\r\n|\r|\n/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function summariseBlocks(blocks: BlockNode[]): TemplateBlockSummary[] {
  return blocks.map((block) => ({ kind: block.directive, field: block.field }));
}
