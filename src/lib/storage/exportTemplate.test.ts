import { describe, expect, it } from 'vitest';
import { exportFileName, templateFile } from './exportTemplate';
import type { StoredTemplate } from './db';

function saved(overrides: Partial<StoredTemplate> = {}): StoredTemplate {
  return {
    id: 'a',
    name: 'Engagement letter',
    originalName: 'engagement_letter.docx',
    placeholderNames: ['ClientName'],
    createdAt: 100,
    size: 4,
    bytes: new Blob([new Uint8Array([7, 8, 9, 10])]),
    ...overrides,
  };
}

describe('exportFileName', () => {
  it('uses the name of the original file', () => {
    expect(exportFileName(saved())).toBe('engagement_letter.docx');
  });

  it('adds the .docx ending when it is missing', () => {
    expect(exportFileName(saved({ originalName: 'letter' }))).toBe('letter.docx');
  });

  it('strips folder parts and illegal characters', () => {
    expect(exportFileName(saved({ originalName: '../secrets/le:tter.docx' }))).toBe(
      'secrets_le_tter.docx',
    );
  });

  it('falls back to the template name when the file name is empty', () => {
    expect(exportFileName(saved({ originalName: '', name: 'My template' }))).toBe(
      'My template.docx',
    );
  });

  it('falls back to template.docx when both names are empty', () => {
    expect(exportFileName(saved({ originalName: '', name: '' }))).toBe('template.docx');
  });
});

describe('templateFile', () => {
  it('gives back the saved bytes as a .docx download', async () => {
    const file = templateFile(saved());

    expect(file.fileName).toBe('engagement_letter.docx');
    expect(file.blob.type).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    expect(Array.from(new Uint8Array(await file.blob.arrayBuffer()))).toEqual([7, 8, 9, 10]);
  });
});
