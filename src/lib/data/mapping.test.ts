import { describe, expect, it } from 'vitest';
import { buildDataset } from './dataset';
import { columnKey, resolveMapping, rowsForMapping } from './mapping';

describe('columnKey', () => {
  it('ignores case, spaces and underscores', () => {
    expect(columnKey(' Client Name ')).toBe('clientname');
    expect(columnKey('client_name')).toBe('clientname');
    expect(columnKey('CLIENTNAME')).toBe('clientname');
  });
});

describe('resolveMapping', () => {
  it('matches names without regard to case or spaces', () => {
    const mapping = resolveMapping(['ClientName', 'case number'], ['Client Name', 'Case_Number']);

    expect(mapping).toEqual([
      { placeholder: 'ClientName', column: 'Client Name', source: 'auto' },
      { placeholder: 'case number', column: 'Case_Number', source: 'auto' },
    ]);
  });

  it('leaves a placeholder with no close column unmapped', () => {
    const mapping = resolveMapping(['Amount'], ['Client Name']);

    expect(mapping).toEqual([{ placeholder: 'Amount', column: null, source: 'none' }]);
  });

  it('uses a manual pick over the automatic match', () => {
    const mapping = resolveMapping(['ClientName'], ['ClientName', 'Full Name'], {
      ClientName: 'Full Name',
    });

    expect(mapping).toEqual([{ placeholder: 'ClientName', column: 'Full Name', source: 'manual' }]);
  });

  it('takes a manual pick with no column as unmapped', () => {
    const mapping = resolveMapping(['ClientName'], ['ClientName'], { ClientName: null });

    expect(mapping).toEqual([{ placeholder: 'ClientName', column: null, source: 'none' }]);
  });

  it('ignores a manual pick that is not in the data', () => {
    const mapping = resolveMapping(['ClientName'], ['ClientName'], { ClientName: 'Gone' });

    expect(mapping[0]).toMatchObject({ column: null, source: 'none' });
  });
});

describe('rowsForMapping', () => {
  it('copies a mapped value onto the placeholder name', () => {
    const rows = rowsForMapping(
      [{ 'Client Name': 'Ada' }],
      [{ placeholder: 'ClientName', column: 'Client Name', source: 'auto' }],
    );

    expect(rows[0]).toEqual({ 'Client Name': 'Ada', ClientName: 'Ada' });
  });

  it('prevents an old case variant winning over a manual mapping', () => {
    const mapping = resolveMapping(['Client', 'Original'], ['client', 'Buyer'], {
      Client: 'Buyer',
      Original: 'client',
    });
    const rows = rowsForMapping([{ client: 'Old', Buyer: 'New' }], mapping);
    expect(rows).toEqual([{ Client: 'New', Buyer: 'New', Original: 'Old' }]);
  });

  it('removes unbound values including case variants without changing the source', () => {
    const source = [{ Amount: '100', AMOUNT: '200', Other: 'x' }];
    const rows = rowsForMapping(source, [{ placeholder: 'Amount', column: null, source: 'none' }]);

    expect(rows).toEqual([{ Other: 'x' }]);
    expect(source[0]?.Amount).toBe('100');
    expect(rows[0]).not.toBe(source[0]);
  });

  it('gives an empty value when the mapped column is missing from a row', () => {
    const rows = rowsForMapping(
      [{ Other: 'x' }],
      [{ placeholder: 'Name', column: 'Full Name', source: 'auto' }],
    );

    expect(rows[0]).toEqual({ Other: 'x', Name: '' });
  });

  it('keeps a __proto__ column as data on the copy', () => {
    const source = buildDataset([
      ['__proto__', 'Name'],
      ['x', 'Ada'],
    ]);
    const rows = rowsForMapping(source.rows, [
      { placeholder: 'ClientName', column: 'Name', source: 'auto' },
    ]);

    const row = rows[0]!;
    expect(row['__proto__']).toBe('x');
    expect(row.ClientName).toBe('Ada');
    expect(Object.getPrototypeOf(row)).toBeNull();
    expect(source.rows[0]!['__proto__']).toBe('x');
  });
});
