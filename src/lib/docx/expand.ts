import { AppError } from '../errors';
import {
  conditionIsTrue,
  parseTemplate,
  splitItems,
  templateError,
  type BlockNode,
  type LocalItem,
  type ParsedTemplate,
  type TemplateBlockSummary,
} from './blocks';
import { normalizeMergeFields } from './fields';
import type { MergeIssue, MissingBehaviour } from './merge';
import { applyReplacementsToSlice, parseRuns, renderTextNode, type XmlTextNode } from './text';
import { lookupValue } from './values';

type XmlElement = {
  name: string;
  start: number;
  end: number;
  parent: XmlElement | null;
};

type XmlEdit = { start: number; end: number; value: string };
type ProjectionEdit = { start: number; end: number; value: string };

export type SyntheticBinding = { display: string; column: string | null };

export type PartAnalysis = {
  xml: string;
  nodes: XmlTextNode[];
  projection: string;
  template: ParsedTemplate;
  elements: XmlElement[];
};

export type ExpandedPart = {
  xml: string;
  values: Record<string, string>;
  synthetic: Map<string, SyntheticBinding>;
};

/** Read tags, which may contain `>` inside attribute quotes. */
function parseElements(xml: string): XmlElement[] {
  const elements: XmlElement[] = [];
  const stack: XmlElement[] = [];
  let index = 0;

  while (index < xml.length) {
    const lt = xml.indexOf('<', index);
    if (lt === -1) break;

    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt + 4);
      index = end === -1 ? xml.length : end + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9);
      index = end === -1 ? xml.length : end + 3;
      continue;
    }
    if (xml.startsWith('<?', lt)) {
      const end = xml.indexOf('?>', lt + 2);
      index = end === -1 ? xml.length : end + 2;
      continue;
    }
    if (xml.startsWith('<!', lt)) {
      const end = xml.indexOf('>', lt + 2);
      index = end === -1 ? xml.length : end + 1;
      continue;
    }

    let cursor = lt + 1;
    let quote: string | null = null;
    while (cursor < xml.length) {
      const char = xml[cursor];
      if (quote) {
        if (char === quote) quote = null;
      } else if (char === '"' || char === "'") {
        quote = char;
      } else if (char === '>') {
        break;
      }
      cursor += 1;
    }
    if (cursor >= xml.length) break;

    const raw = xml.slice(lt + 1, cursor);
    index = cursor + 1;

    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim();
      while (stack.length > 0) {
        const top = stack.pop() as XmlElement;
        top.end = index;
        if (top.name === name) break;
      }
      continue;
    }

    const selfClosing = raw.endsWith('/');
    const nameMatch = /^([^\s/>]+)/.exec(raw);
    if (!nameMatch) continue;
    const parent = stack.length > 0 ? stack[stack.length - 1]! : null;
    const element: XmlElement = {
      name: nameMatch[1]!,
      start: lt,
      end: index,
      parent,
    };
    elements.push(element);
    if (!selfClosing) stack.push(element);
  }

  // Close anything left open at the end of the text.
  while (stack.length > 0) {
    (stack.pop() as XmlElement).end = xml.length;
  }

  return elements;
}

function nodeForPosition(
  nodes: XmlTextNode[],
  position: number,
  side: 'start' | 'end',
): XmlTextNode | undefined {
  if (side === 'start') {
    return (
      nodes.find((node) => node.textStart <= position && node.textEnd > position) ??
      nodes.find((node) => node.textEnd > position)
    );
  }
  return (
    nodes.find((node) => node.textStart < position && node.textEnd >= position) ??
    nodes.find((node) => node.textStart < position)
  );
}

function innermostParagraph(elements: XmlElement[], offset: number): XmlElement | null {
  let best: XmlElement | null = null;
  for (const element of elements) {
    if (element.name !== 'w:p') continue;
    if (element.start > offset || offset >= element.end) continue;
    if (!best || element.end - element.start < best.end - best.start) best = element;
  }
  return best;
}

function lowestCommonAncestor(left: XmlElement, right: XmlElement): XmlElement | null {
  const seen = new Set<XmlElement>();
  let current: XmlElement | null = left;
  while (current) {
    seen.add(current);
    current = current.parent;
  }
  current = right;
  while (current) {
    if (seen.has(current)) return current;
    current = current.parent;
  }
  return null;
}

function childUnder(ancestor: XmlElement, element: XmlElement): XmlElement | null {
  let current: XmlElement | null = element;
  while (current && current.parent !== ancestor) {
    current = current.parent;
  }
  return current;
}

function classifyBlocks(xml: string, nodes: XmlTextNode[], template: ParsedTemplate): XmlElement[] {
  if (!template.hasBlocks) return [];
  const elements = parseElements(xml);

  for (const block of template.blocks) {
    const openNode = nodeForPosition(nodes, block.open.start, 'start');
    const closeNode = nodeForPosition(nodes, block.close.end - 1, 'end');
    const openParagraph = openNode ? innermostParagraph(elements, openNode.fullStart) : null;
    const closeParagraph = closeNode ? innermostParagraph(elements, closeNode.fullStart) : null;

    if (!openParagraph || !closeParagraph) {
      throw templateError(
        `The block tag {{#${block.directive} ${block.field}}} must be inside a Word paragraph.`,
      );
    }

    if (openParagraph === closeParagraph) {
      block.inline = true;
      continue;
    }

    block.inline = false;
    const lca = lowestCommonAncestor(openParagraph, closeParagraph);
    if (!lca) {
      throw templateError(
        `The block tag {{#${block.directive} ${block.field}}} must stay inside one document part.`,
      );
    }

    if (lca.name === 'w:tr') {
      block.unit = { start: lca.start, end: lca.end };
      continue;
    }

    const first = childUnder(lca, openParagraph);
    const last = childUnder(lca, closeParagraph);
    if (!first || !last || first.start > last.start) {
      throw templateError(
        `The block tag {{#${block.directive} ${block.field}}} has an unusual position. Put the opening tag before the closing tag.`,
      );
    }
    block.unit = { start: first.start, end: last.end };
  }

  // Nested block-level blocks must sit strictly inside the outer block's span.
  // Two blocks that share the same paragraph range or table row cannot both
  // repeat or remove that range.
  const checkNested = (outer: BlockNode) => {
    const outerUnit = outer.unit;
    if (!outerUnit) return;
    for (const item of outer.items) {
      if (item.type !== 'block') continue;
      if (!item.inline && item.unit) {
        const inside = item.unit.start > outerUnit.start && item.unit.end < outerUnit.end;
        if (!inside) {
          throw templateError(
            `The blocks {{#${outer.directive} ${outer.field}}} and {{#${item.directive} ${item.field}}} cover the same paragraph or table row. Put one block inside the other, or use separate paragraphs or rows.`,
          );
        }
      }
      checkNested(item);
    }
  };
  for (const block of template.blocks) {
    if (!block.inline) checkNested(block);
  }

  return elements;
}

export function analysePart(xml: string): PartAnalysis {
  const normalized = normalizeMergeFields(xml);
  const { nodes, projection } = parseRuns(normalized);
  const template = parseTemplate(projection);
  const elements = classifyBlocks(normalized, nodes, template);
  return { xml: normalized, nodes, projection, template, elements };
}

export function inspectPartTemplate(xml: string): {
  placeholders: string[];
  blocks: TemplateBlockSummary[];
} {
  const analysis = analysePart(xml);
  return {
    placeholders: analysis.template.placeholders,
    blocks: analysis.template.blocks.map((block) => ({
      kind: block.directive,
      field: block.field,
    })),
  };
}

type RowContext = {
  item?: string;
  itemMissing?: boolean;
  index?: number;
  eachColumn?: string | null;
};

type ExpansionState = {
  analysis: PartAnalysis;
  row: Record<string, string>;
  missing: MissingBehaviour;
  part: string;
  issues: MergeIssue[];
  reported: Set<string>;
  values: Record<string, string>;
  synthetic: Map<string, SyntheticBinding>;
  prefix: string;
  counter: number;
};

function choosePrefix(row: Record<string, string>, placeholders: string[]): string {
  const keys = Object.keys(row);
  for (let attempt = 0; ; attempt += 1) {
    const prefix = `\uE000lm${attempt}:`;
    if (placeholders.some((name) => name.startsWith(prefix))) continue;
    if (keys.some((key) => key.startsWith(prefix))) continue;
    return prefix;
  }
}

function makeSynthetic(state: ExpansionState, value: string, binding: SyntheticBinding): string {
  let name: string;
  do {
    name = `${state.prefix}${state.counter}\uE001`;
    state.counter += 1;
  } while (
    Object.prototype.hasOwnProperty.call(state.row, name) ||
    Object.prototype.hasOwnProperty.call(state.values, name)
  );
  state.values[name] = value;
  state.synthetic.set(name, binding);
  return `{{${name}}}`;
}

function reportUnresolved(state: ExpansionState, name: string): void {
  const key = `unresolved:${name.toLowerCase()}`;
  if (state.reported.has(key)) return;
  state.reported.add(key);
  state.issues.push({ code: 'UNRESOLVED_PLACEHOLDER', part: state.part, placeholder: name });
}

function unresolvedError(name: string): AppError {
  return new AppError(
    'PLACEHOLDER_UNRESOLVED',
    `The template placeholder {{${name}}} has no column in the data.`,
    'Rename the column, or add the value to the template data.',
  );
}

function blockShows(block: BlockNode, state: ExpansionState): boolean {
  const raw = lookupValue(state.row, block.field);
  if (raw === undefined) {
    if (state.missing === 'error') throw unresolvedError(block.field);
    reportUnresolved(state, block.field);
    if (state.missing === 'keep') return true;
    const truth = conditionIsTrue('');
    return block.directive === 'if' ? truth : !truth;
  }
  const truth = conditionIsTrue(raw.value);
  return block.directive === 'if' ? truth : !truth;
}

type EachPlan = { items: string[]; column: string | null; keepMissing: boolean };

function planEach(block: BlockNode, state: ExpansionState): EachPlan {
  const raw = lookupValue(state.row, block.field);
  if (raw === undefined) {
    if (state.missing === 'error') throw unresolvedError(block.field);
    reportUnresolved(state, block.field);
    if (state.missing === 'keep') return { items: [], column: null, keepMissing: true };
    return { items: [], column: null, keepMissing: false };
  }
  return { items: splitItems(raw.value), column: raw.column, keepMissing: false };
}

function renderLocal(item: LocalItem, context: RowContext, state: ExpansionState): string {
  if (item.kind === 'index') {
    if (context.index === undefined) return '{{@index}}';
    return makeSynthetic(state, String(context.index), { display: '@index', column: null });
  }
  if (context.itemMissing) return '{{.}}';
  return makeSynthetic(state, context.item ?? '', {
    display: '.',
    column: context.eachColumn ?? null,
  });
}

function renderInlineItems(block: BlockNode, context: RowContext, state: ExpansionState): string {
  let out = '';
  const { projection } = state.analysis;
  for (const item of block.items) {
    if (item.type === 'text') out += projection.slice(item.start, item.end);
    else if (item.type === 'local') out += renderLocal(item, context, state);
    else out += renderInlineBlock(item, context, state);
  }
  return out;
}

function renderInlineBlock(block: BlockNode, context: RowContext, state: ExpansionState): string {
  if (block.directive === 'each') {
    const plan = planEach(block, state);
    if (plan.keepMissing) return renderInlineItems(block, { itemMissing: true }, state);
    return plan.items
      .map((item, index) =>
        renderInlineItems(block, { item, index: index + 1, eachColumn: plan.column }, state),
      )
      .join('');
  }
  if (!blockShows(block, state)) return '';
  return renderInlineItems(block, context, state);
}

function renderBlockLevel(block: BlockNode, context: RowContext, state: ExpansionState): string {
  if (block.directive === 'each') {
    const plan = planEach(block, state);
    if (plan.keepMissing) return renderBlockUnit(block, { itemMissing: true }, state);
    return plan.items
      .map((item, index) =>
        renderBlockUnit(block, { item, index: index + 1, eachColumn: plan.column }, state),
      )
      .join('');
  }
  if (!blockShows(block, state)) return '';
  return renderBlockUnit(block, context, state);
}

/** True when a paragraph holds only this block tag and whitespace. */
function isTagOnlyParagraph(
  paragraph: XmlElement,
  tag: { start: number; end: number },
  nodes: XmlTextNode[],
  projection: string,
): boolean {
  let text = '';
  for (const node of nodes) {
    if (node.fullStart < paragraph.start || node.fullEnd > paragraph.end) continue;
    for (let position = node.textStart; position < node.textEnd; position += 1) {
      if (position >= tag.start && position < tag.end) continue;
      text += projection[position];
    }
  }
  return text.trim() === '';
}

function projectionToXmlEdits(
  nodes: XmlTextNode[],
  projection: string,
  edits: ProjectionEdit[],
): XmlEdit[] {
  if (edits.length === 0) return [];
  const sorted = [...edits].sort((a, b) => a.start - b.start);
  const out: XmlEdit[] = [];

  for (const node of nodes) {
    const relevant = sorted.filter(
      (edit) => edit.start < node.textEnd && edit.end > node.textStart,
    );
    if (relevant.length === 0) continue;
    const slice = projection.slice(node.textStart, node.textEnd);
    const next = applyReplacementsToSlice(slice, node.textStart, relevant);
    if (next === slice) continue;
    out.push({ start: node.fullStart, end: node.fullEnd, value: renderTextNode(next) });
  }

  return out;
}

/**
 * Apply non-overlapping edits. If two edits overlap, the wider one wins, so a
 * removed paragraph also removes a tag edit inside it.
 */
function applyXmlEdits(xml: string, edits: XmlEdit[], base = 0): string {
  if (edits.length === 0) return xml;
  const relative = edits
    .map((edit) => ({ start: edit.start - base, end: edit.end - base, value: edit.value }))
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const kept: { start: number; end: number; value: string }[] = [];
  let lastEnd = -1;
  for (const edit of relative) {
    if (edit.start < 0 || edit.end > xml.length || edit.start > edit.end) continue;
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

function renderBlockUnit(block: BlockNode, context: RowContext, state: ExpansionState): string {
  const unit = block.unit;
  if (!unit) return '';
  const { xml, nodes, projection, elements } = state.analysis;
  const projectionEdits: ProjectionEdit[] = [];
  const xmlEdits: XmlEdit[] = [];

  const openNode = nodeForPosition(nodes, block.open.start, 'start');
  const closeNode = nodeForPosition(nodes, block.close.end - 1, 'end');
  const openParagraph = openNode ? innermostParagraph(elements, openNode.fullStart) : null;
  const closeParagraph = closeNode ? innermostParagraph(elements, closeNode.fullStart) : null;

  const dropParagraph = (paragraph: XmlElement | null, tag: { start: number; end: number }) => {
    if (!paragraph) return false;
    if (paragraph.parent?.name === 'w:tc') return false;
    if (!isTagOnlyParagraph(paragraph, tag, nodes, projection)) return false;
    xmlEdits.push({ start: paragraph.start, end: paragraph.end, value: '' });
    return true;
  };

  if (!dropParagraph(openParagraph, block.open)) {
    projectionEdits.push({ start: block.open.start, end: block.open.end, value: '' });
  }
  if (!dropParagraph(closeParagraph, block.close)) {
    projectionEdits.push({ start: block.close.start, end: block.close.end, value: '' });
  }

  for (const item of block.items) {
    if (item.type === 'text') continue;
    if (item.type === 'local') {
      projectionEdits.push({
        start: item.start,
        end: item.end,
        value: renderLocal(item, context, state),
      });
      continue;
    }
    if (item.inline) {
      projectionEdits.push({
        start: item.open.start,
        end: item.close.end,
        value: renderInlineBlock(item, context, state),
      });
      continue;
    }
    const nestedUnit = item.unit;
    if (!nestedUnit) continue;
    xmlEdits.push({
      start: nestedUnit.start,
      end: nestedUnit.end,
      value: renderBlockLevel(item, context, state),
    });
  }

  xmlEdits.push(...projectionToXmlEdits(nodes, projection, projectionEdits));
  return applyXmlEdits(xml.slice(unit.start, unit.end), xmlEdits, unit.start);
}

/**
 * Expand the blocks of one part for one row and return the new XML plus the
 * synthetic values that stand in for `{{.}}` and `{{@index}}`. The placeholder
 * merge runs after this step.
 */
export function expandPart(
  analysis: PartAnalysis,
  row: Record<string, string>,
  options: { missing: MissingBehaviour; issues: MergeIssue[]; reported: Set<string>; part: string },
): ExpandedPart {
  const state: ExpansionState = {
    analysis,
    row,
    missing: options.missing,
    part: options.part,
    issues: options.issues,
    reported: options.reported,
    values: {},
    synthetic: new Map(),
    prefix: choosePrefix(row, analysis.template.placeholders),
    counter: 0,
  };
  const projectionEdits: ProjectionEdit[] = [];
  const xmlEdits: XmlEdit[] = [];

  for (const item of analysis.template.items) {
    if (item.type === 'text') continue;
    if (item.type === 'local') continue;
    if (item.inline) {
      projectionEdits.push({
        start: item.open.start,
        end: item.close.end,
        value: renderInlineBlock(item, {}, state),
      });
      continue;
    }
    const unit = item.unit;
    if (!unit) continue;
    xmlEdits.push({
      start: unit.start,
      end: unit.end,
      value: renderBlockLevel(item, {}, state),
    });
  }

  xmlEdits.push(...projectionToXmlEdits(analysis.nodes, analysis.projection, projectionEdits));
  return {
    xml: applyXmlEdits(analysis.xml, xmlEdits),
    values: state.values,
    synthetic: state.synthetic,
  };
}
