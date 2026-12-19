import type { DatasetRow } from './dataset';

/** Text shown in place of a hidden preview value. */
export const MASKED_VALUE = '••••••';

/** Message shown in place of hidden document text. */
export const MASKED_TEXT = 'Values are hidden. Turn off Mask values to read this text.';

/**
 * Hide one preview value when masking is on. Empty and whitespace-only values
 * stay as they are, so the preview can still show that a cell is empty.
 */
export function maskValue(value: string, masked: boolean): string {
  if (!masked || value.trim() === '') return value;
  return MASKED_VALUE;
}

/** Build the one-line row summary shown in the result list. */
export function formatRowPreview(row: DatasetRow, masked = false): string {
  return Object.entries(row)
    .map(([key, value]) => `${key}: ${maskValue(String(value ?? ''), masked)}`)
    .join(' | ');
}

/** Hide the readable document text when masking is on. Empty text stays empty. */
export function maskDocumentText(text: string, masked: boolean): string {
  if (!masked || text.trim() === '') return text;
  return MASKED_TEXT;
}
