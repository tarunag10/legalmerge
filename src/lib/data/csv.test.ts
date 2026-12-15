import { describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import { decodeText, parseCsv, stripBom } from './csv';

describe('parseCsv', () => {
  it('reads quoted cells that contain the delimiter', () => {
    const data = parseCsv('Name,Note\nSmith,"Hello, world"');

    expect(data.columns).toEqual(['Name', 'Note']);
    expect(data.rows).toEqual([{ Name: 'Smith', Note: 'Hello, world' }]);
  });

  it('reads escaped quotes inside a quoted cell', () => {
    const data = parseCsv('Name,Firm\nAda,"Smith, ""Jones & Co"""');

    expect(data.rows[0]?.Firm).toBe('Smith, "Jones & Co"');
  });

  it('keeps line breaks inside a quoted cell', () => {
    const data = parseCsv('Name,Address\r\nAda,"1 Main St\r\nSpringfield"');

    expect(data.rows).toHaveLength(1);
    expect(data.rows[0]?.Address).toBe('1 Main St\r\nSpringfield');
  });

  it('removes a byte order mark and reads CRLF line endings', () => {
    const data = parseCsv('\uFEFFName,Case\r\nAda,1\r\nBob,2\r\n');

    expect(data.columns).toEqual(['Name', 'Case']);
    expect(data.rows).toEqual([
      { Name: 'Ada', Case: '1' },
      { Name: 'Bob', Case: '2' },
    ]);
  });

  it('detects tab separated and semicolon separated files', () => {
    const tab = parseCsv('Name\tCase\nAda\t1');
    const semicolon = parseCsv('Name;Case\nAda;1');

    expect(tab.rows[0]).toEqual({ Name: 'Ada', Case: '1' });
    expect(semicolon.rows[0]).toEqual({ Name: 'Ada', Case: '1' });
  });

  it('fills a missing cell with an empty string', () => {
    const data = parseCsv('Name,Case,Firm\nAda,1');

    expect(data.rows[0]).toEqual({ Name: 'Ada', Case: '1', Firm: '' });
  });

  it('skips blank lines and rows that only hold spaces', () => {
    const data = parseCsv('Name,Case\n\nAda,1\n   ,  \nBob,2\n');

    expect(data.rows.map((row) => row.Name)).toEqual(['Ada', 'Bob']);
  });

  it('trims header names and renames duplicates', () => {
    const data = parseCsv(' Name , Name , Age \nAda,35,40');

    expect(data.columns).toEqual(['Name', 'Name_2', 'Age']);
    expect(data.rows[0]).toEqual({ Name: 'Ada', Name_2: '35', Age: '40' });
  });

  it('ignores a column that has no header name', () => {
    const data = parseCsv('Name,,Case\nAda,skip,1');

    expect(data.columns).toEqual(['Name', 'Case']);
    expect(data.rows[0]).toEqual({ Name: 'Ada', Case: '1' });
  });

  it('rejects an empty file', () => {
    expect(() => parseCsv('   \n')).toThrowError(AppError);
    try {
      parseCsv('');
    } catch (error) {
      expect((error as AppError).code).toBe('DATA_INVALID');
    }
  });

  it('rejects a first row that has no column names', () => {
    try {
      parseCsv(',,,\nAda,1,2,3\n');
      expect.unreachable('expected a data error');
    } catch (error) {
      expect((error as AppError).code).toBe('DATA_INVALID');
    }
  });

  it('rejects a file with no data rows', () => {
    try {
      parseCsv('Name,Case\n');
      expect.unreachable('expected a data error');
    } catch (error) {
      expect((error as AppError).code).toBe('DATA_NO_ROWS');
    }
  });

  it('rejects an unclosed quote', () => {
    expect(() => parseCsv('Name\n"Ada\nBob\n')).toThrowError(/quotes/);
  });
});

describe('decodeText', () => {
  it('reads UTF-8 with a byte order mark', () => {
    const bytes = new TextEncoder().encode('\uFEFFName\nAda');
    expect(decodeText(bytes)).toBe('Name\nAda');
  });

  it('falls back to Windows-1252 for a legacy file', () => {
    // 0xE9 is "é" in Windows-1252 and not valid UTF-8 on its own.
    const bytes = new Uint8Array([0x4e, 0x6f, 0xe9]);
    expect(decodeText(bytes)).toBe('Noé');
  });

  it('reads UTF-16 with a byte order mark', () => {
    const text = 'Name\tCity\nZoë\tZürich';
    const le = new Uint8Array(2 + text.length * 2);
    le[0] = 0xff;
    le[1] = 0xfe;
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      le[2 + i * 2] = code & 0xff;
      le[2 + i * 2 + 1] = code >> 8;
    }
    expect(decodeText(le)).toBe(text);

    const be = new Uint8Array(2 + text.length * 2);
    be[0] = 0xfe;
    be[1] = 0xff;
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      be[2 + i * 2] = code >> 8;
      be[2 + i * 2 + 1] = code & 0xff;
    }
    expect(decodeText(be)).toBe(text);
  });

  it('removes the byte order mark from a plain string', () => {
    expect(stripBom('\uFEFFA')).toBe('A');
    expect(stripBom('A')).toBe('A');
  });
});
