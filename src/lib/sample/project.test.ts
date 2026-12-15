import { describe, expect, it } from 'vitest';
import { resolveMapping, rowsForMapping } from '../data/mapping';
import { inspectTemplate } from '../docx/validate';
import { mergeRows } from '../merge/engine';
import {
  buildSampleTemplate,
  SAMPLE_COLUMNS,
  SAMPLE_FILE_NAME_PATTERN,
  SAMPLE_PLACEHOLDERS,
  SAMPLE_ROWS,
} from './project';

describe('sample project', () => {
  it('has a template with the three sample placeholders', async () => {
    const bytes = await buildSampleTemplate();
    const inspection = await inspectTemplate(bytes);

    expect(inspection.placeholders).toEqual([...SAMPLE_PLACEHOLDERS]);
    expect(inspection.parts).toEqual(['word/document.xml']);
  });

  it('builds the same bytes on each call', async () => {
    const first = await buildSampleTemplate();
    const second = await buildSampleTemplate();

    expect(Array.from(first)).toEqual(Array.from(second));
  });

  it('merges the three sample rows with automatic column matching', async () => {
    const bytes = await buildSampleTemplate();
    const mapping = resolveMapping([...SAMPLE_PLACEHOLDERS], SAMPLE_COLUMNS);
    expect(mapping.map((entry) => entry.column)).toEqual(SAMPLE_COLUMNS);

    const outputs = await mergeRows(bytesForMerge(bytes), rowsForMapping(SAMPLE_ROWS, mapping), {
      fileNamePattern: SAMPLE_FILE_NAME_PATTERN,
    });

    expect(outputs.map((output) => output.fileName)).toEqual([
      'Priya Shah_1.docx',
      'Zoë Martin_2.docx',
      'Daniel Okafor_3.docx',
    ]);
    expect(outputs[0]?.issues).toEqual([]);
    expect(outputs[0]?.text).toContain('Dear Priya Shah,');
    expect(outputs[0]?.text).toContain('Sale & purchase of 12 Oak Lane');
    expect(outputs[0]?.text).toContain('PS-2026-014');
    expect(outputs[2]?.text).toContain('Daniel Okafor');
    expect(outputs[2]?.text).toContain('DO-2026-052');
  });
});

function bytesForMerge(bytes: Uint8Array): Uint8Array {
  return new Uint8Array(bytes);
}
