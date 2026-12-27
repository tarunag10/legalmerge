import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { buildDocumentsZip } from './zip';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('buildDocumentsZip', () => {
  it('writes entries sorted by name so the same files give the same bytes', async () => {
    const documents = [
      { fileName: 'Zoë_2.docx', bytes: bytes('two') },
      { fileName: 'Ada_1.docx', bytes: bytes('one') },
    ];

    const first = await buildDocumentsZip(documents);
    const second = await buildDocumentsZip([...documents].reverse());

    expect(first).toEqual(second);
    const zip = await JSZip.loadAsync(first);
    expect(Object.keys(zip.files).sort()).toEqual(['Ada_1.docx', 'Zoë_2.docx']);
    expect(await zip.file('Ada_1.docx')?.async('string')).toBe('one');
  });

  it('keeps a fixed timestamp, so a later run is byte-identical', async () => {
    const docs = [{ fileName: 'Ada_1.docx', bytes: bytes('one') }];
    const zip = await JSZip.loadAsync(await buildDocumentsZip(docs));
    const date = zip.files['Ada_1.docx']?.date;
    expect(date?.toISOString()).toBe('1980-01-01T00:00:00.000Z');
  });

  it('adds extra files such as the report', async () => {
    const zip = await JSZip.loadAsync(
      await buildDocumentsZip(
        [{ fileName: 'Ada_1.docx', bytes: bytes('one') }],
        [{ fileName: 'merge-report.json', bytes: bytes('{}') }],
      ),
    );
    expect(Object.keys(zip.files).sort()).toEqual(['Ada_1.docx', 'merge-report.json']);
  });
});
