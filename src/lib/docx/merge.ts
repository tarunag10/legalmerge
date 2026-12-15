import { AppError } from '../errors';
import { findPlaceholders } from './placeholders';
import { parseRuns, rewritePart, sanitizeValue, type Replacement } from './text';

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

/** Case-insensitive lookup with a trimmed key. Returns the key that matched. */
function lookupValue(
  values: Record<string, string>,
  name: string,
): { value: string; column: string } | undefined {
  if (Object.prototype.hasOwnProperty.call(values, name)) {
    return { value: values[name] ?? '', column: name };
  }

  const wanted = name.trim().toLowerCase();
  for (const key of Object.keys(values)) {
    if (key.trim().toLowerCase() === wanted) return { value: values[key] ?? '', column: key };
  }
  return undefined;
}

/**
 * Merge one WordprocessingML part. Pure: no I/O, no clock, same input gives the
 * same output.
 */
export function mergePartXml(
  xml: string,
  values: Record<string, string>,
  options: MergePartOptions,
  part = 'word/document.xml',
): MergePartResult {
  const { nodes, projection } = parseRuns(xml);
  if (nodes.length === 0) return { xml, issues: [], values: [] };

  const matches = findPlaceholders(projection, nodes);
  if (matches.length === 0) return { xml, issues: [], values: [] };

  const replacements: Replacement[] = [];
  const issues: MergeIssue[] = [];
  const mergedValues: MergedValue[] = [];
  const reported = new Set<string>();

  for (const match of matches) {
    const rawValue = lookupValue(values, match.name);

    if (rawValue === undefined) {
      if (options.missing === 'error') {
        throw new AppError(
          'PLACEHOLDER_UNRESOLVED',
          `The template placeholder {{${match.name}}} has no column in the data.`,
          'Rename the column, or add the value to the template data.',
        );
      }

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

  return {
    xml: rewritePart(xml, nodes, projection, replacements),
    issues,
    values: mergedValues,
  };
}
