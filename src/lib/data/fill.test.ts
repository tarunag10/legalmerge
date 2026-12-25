import { describe, expect, it } from 'vitest';
import {
  applyFillValues,
  prepareMergeRows,
  countFillValues,
  fillKey,
  fillOptions,
  findFillItems,
  MAX_FILL_ITEMS,
} from './fill';
import type { ColumnMapping } from './mapping';

const mapping: ColumnMapping[] = [
  { placeholder: 'ClientName', column: 'Client Name', source: 'auto' },
  { placeholder: 'Amount', column: null, source: 'none' },
];

const rows = [
  { 'Client Name': 'Ada', Note: 'first' },
  { 'Client Name': '  ', Note: 'second' },
  { 'Client Name': 'Lin', Note: 'third' },
];

describe('findFillItems', () => {
  it('lists empty cells in a mapped column and every row for a placeholder with no column', () => {
    const { items, total } = findFillItems(rows, mapping);

    expect(total).toBe(4);
    expect(items.map((item) => ({ row: item.row, placeholder: item.placeholder }))).toEqual([
      { row: 2, placeholder: 'ClientName' },
      { row: 1, placeholder: 'Amount' },
      { row: 2, placeholder: 'Amount' },
      { row: 3, placeholder: 'Amount' },
    ]);
    expect(items[0]).toMatchObject({
      column: 'Client Name',
      key: fillKey(2, 'ClientName', 'Client Name'),
    });
    expect(items[1]).toMatchObject({ column: null, key: fillKey(1, 'Amount', null) });
  });

  it('returns nothing when every mapped cell has a value', () => {
    const result = findFillItems([{ 'Client Name': 'Ada' }], [mapping[0] as ColumnMapping]);

    expect(result).toEqual({ items: [], total: 0 });
  });

  it('stops the list at the limit and keeps the full total', () => {
    const many = Array.from({ length: MAX_FILL_ITEMS + 5 }, () => ({ 'Client Name': '' }));
    const result = findFillItems(many, [mapping[0] as ColumnMapping]);

    expect(result.items).toHaveLength(MAX_FILL_ITEMS);
    expect(result.total).toBe(MAX_FILL_ITEMS + 5);
    expect(findFillItems(many, [mapping[0] as ColumnMapping], 2).items).toHaveLength(2);
  });

  it('shows one cell when two placeholders share a column', () => {
    const shared: ColumnMapping[] = [
      { placeholder: 'ClientName', column: 'Client Name', source: 'auto' },
      { placeholder: 'Name', column: 'Client Name', source: 'manual' },
    ];
    const result = findFillItems([{ 'Client Name': '' }], shared);

    expect(result.total).toBe(1);
    expect(result.items[0]?.placeholder).toBe('ClientName');
    expect(result.items[0]?.key).toBe(fillKey(1, 'ClientName', 'Client Name'));
  });
});

describe('applyFillValues', () => {
  it('writes an entered value into the mapped column and a missing placeholder into the row', () => {
    const values = {
      [fillKey(2, 'ClientName', 'Client Name')]: 'Grace',
      [fillKey(1, 'Amount', null)]: '500',
    };
    const next = applyFillValues(rows, mapping, values);

    expect(next[0]).toEqual({ 'Client Name': 'Ada', Note: 'first', Amount: '500' });
    expect(next[1]).toEqual({ 'Client Name': 'Grace', Note: 'second' });
    expect(next[2]).toEqual({ 'Client Name': 'Lin', Note: 'third' });
    expect(rows[1]?.['Client Name']).toBe('  ');
  });

  it('ignores an entered value for a cell that is not missing or empty', () => {
    const values = { [fillKey(1, 'ClientName', 'Client Name')]: 'Grace' };
    const next = applyFillValues(rows, mapping, values);

    expect(next[0]?.['Client Name']).toBe('Ada');
  });

  it('ignores empty and whitespace-only entries', () => {
    const values = {
      [fillKey(2, 'ClientName', 'Client Name')]: '   ',
      [fillKey(1, 'Amount', null)]: '',
    };
    const next = applyFillValues(rows, mapping, values);

    expect(next[1]?.['Client Name']).toBe('  ');
    expect(next[0]).not.toHaveProperty('Amount');
  });

  it('copies the rows when there are no entered values', () => {
    const next = applyFillValues(rows, mapping, {});

    expect(next).toEqual(rows);
    expect(next[0]).not.toBe(rows[0]);
  });
});

describe('prepareMergeRows', () => {
  it('isolates explicit fills from aliases of a disconnected field', () => {
    const picks: ColumnMapping[] = [
      { placeholder: 'Name', column: null, source: 'none' },
      { placeholder: 'Seller', column: 'Name', source: 'manual' },
    ];
    const source = [{ Name: 'Ada' }];
    expect(prepareMergeRows(source, picks, {})).toEqual([{ Seller: 'Ada' }]);
    expect(prepareMergeRows(source, picks, { [fillKey(1, 'Name', null)]: 'Bob' })).toEqual([
      { Seller: 'Ada', Name: 'Bob' },
    ]);
    expect(fillKey(1, 'Name', null)).not.toBe(fillKey(1, 'Seller', 'Name'));
    expect(source).toEqual([{ Name: 'Ada' }]);
  });
});

describe('countFillValues', () => {
  it('counts only values that are not empty', () => {
    expect(countFillValues({ a: 'x', b: '', c: '  ', d: 'y' })).toBe(2);
    expect(countFillValues({})).toBe(0);
  });
});

describe('fillOptions', () => {
  it('returns distinct filled values in row order', () => {
    const options = fillOptions(
      [{ Name: 'Ada' }, { Name: '' }, { Name: ' Lin ' }, { Name: 'Ada' }],
      'Name',
    );

    expect(options).toEqual(['Ada', 'Lin']);
  });

  it('returns no options for a placeholder with no column', () => {
    expect(fillOptions(rows, null)).toEqual([]);
  });

  it('stops the pick list at the limit', () => {
    const many = Array.from({ length: 60 }, (_, index) => ({ Name: `Name ${index}` }));

    expect(fillOptions(many, 'Name')).toHaveLength(50);
    expect(fillOptions(many, 'Name', 3)).toEqual(['Name 0', 'Name 1', 'Name 2']);
  });
});
