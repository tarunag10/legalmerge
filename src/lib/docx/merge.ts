import { AppError } from '../errors';
import { analysePart, expandPart, type SyntheticBinding } from './expand';
import { findPlaceholders } from './placeholders';
import { parseRuns, rewritePart, sanitizeValue, type Replacement } from './text';
import { lookupValue } from './values';

export type MergeIssueCode = 'UNRESOLVED_PLACEHOLDER' | 'SPLIT_RUN_REPAIRED' | 'INVALID_XML_CHAR';

export type MergeIssue = {
  code: MergeIssueCode;
  part: string;
  placeholder?: string;
  detail?: string;
};

export type MissingBehaviour = 'keep' | 'blank' | 'error';

export type MergePartOptions = {
  missing: MissingBehaviour;
};

/** One placeholder that received a value from the row. */
export type MergedValue = {
  placeholder: string;
  /** The key in the values row that gave the value. Null for a blank fallback. */
  column: string | null;
};

export type MergePartResult = {
  xml: string;
  issues: MergeIssue[];
  values: MergedValue[];
};

function unresolvedError(name: string): AppError {
  return new AppError(
    'PLACEHOLDER_UNRESOLVED',
    `The template placeholder {{${name}}} has no column in the data.`,
    'Rename the column, or add the value to the template data.',
  );
}

/**
 * Merge one WordprocessingML part. Pure: no I/O, no clock, same input gives the
 * same output. Conditional blocks and repeat blocks are expanded first; the
 * placeholder replacement then runs on the expanded XML.
 */
export function mergePartXml(
  xml: string,
  values: Record<string, string>,
  options: MergePartOptions,
  part = 'word/document.xml',
): MergePartResult {
  const analysis = analysePart(xml);
  if (analysis.nodes.length === 0) return { xml, issues: [], values: [] };

  const issues: MergeIssue[] = [];
  const reported = new Set<string>();
  let workingXml = analysis.xml;
  let lookupValues = values;
  let synthetic: Map<string, SyntheticBinding> | undefined;

  if (analysis.template.hasBlocks || analysis.template.hasLocals) {
    const expanded = expandPart(analysis, values, {
      missing: options.missing,
      issues,
      reported,
      part,
    });
    workingXml = expanded.xml;
    if (Object.keys(expanded.values).length > 0) {
      lookupValues = { ...values, ...expanded.values };
    }
    synthetic = expanded.synthetic;
  }

  const { nodes, projection } =
    workingXml === analysis.xml
      ? { nodes: analysis.nodes, projection: analysis.projection }
      : parseRuns(workingXml);
  const matches = findPlaceholders(projection, nodes);

  const replacements: Replacement[] = [];
  const mergedValues: MergedValue[] = [];

  for (const match of matches) {
    const rawValue = lookupValue(lookupValues, match.name);

    if (rawValue === undefined) {
      if (options.missing === 'error') throw unresolvedError(match.name);

      const key = `unresolved:${match.name.toLowerCase()}`;
      if (!reported.has(key)) {
        reported.add(key);
        issues.push({ code: 'UNRESOLVED_PLACEHOLDER', part, placeholder: match.name });
      }

      if (options.missing === 'keep') continue;
    }

    const value = rawValue?.value ?? '';
    mergedValues.push({ placeholder: match.name, column: rawValue?.column ?? null });
    const clean = sanitizeValue(value);

    if (clean.removed > 0 && !reported.has(`invalid:${match.name.toLowerCase()}`)) {
      reported.add(`invalid:${match.name.toLowerCase()}`);
      issues.push({
        code: 'INVALID_XML_CHAR',
        part,
        placeholder: match.name,
        detail: 'Removed characters that Word cannot store.',
      });
    }

    if (match.nodeCount > 1 && !reported.has(`split:${match.name.toLowerCase()}`)) {
      reported.add(`split:${match.name.toLowerCase()}`);
      issues.push({ code: 'SPLIT_RUN_REPAIRED', part, placeholder: match.name });
    }

    replacements.push({ start: match.start, end: match.end, value: clean.text });
  }

  const finalXml = rewritePart(workingXml, nodes, projection, replacements);

  const displayValues = mergedValues.map((entry) => {
    const info = synthetic?.get(entry.placeholder);
    return info ? { placeholder: info.display, column: info.column } : entry;
  });

  const displayIssues = issues.map((issue) => {
    const info = issue.placeholder ? synthetic?.get(issue.placeholder) : undefined;
    return info ? { ...issue, placeholder: info.display } : issue;
  });

  return { xml: finalXml, issues: displayIssues, values: displayValues };
}
