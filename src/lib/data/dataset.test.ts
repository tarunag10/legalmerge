import { describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import { buildDataset } from './dataset';

describe('buildDataset', () => {
  it('trims header names and cell values', () => {
    const data = buildDataset([
      [' Name ', 'Case'],
      ['  Ada  ', ' 1 '],
    ]);

    expect(data.columns).toEqual(['Name', 'Case']);
    expect(data.rows).toEqual([{ Name: 'Ada', Case: '1' }]);
  });

  it('renames duplicate headers and keeps their values apart', () => {
    const data = buildDataset([
      ['Name', 'name', 'NAME'],
      ['a', 'b', 'c'],
    ]);

    expect(data.columns).toEqual(['Name', 'name_2', 'NAME_3']);
    expect(data.rows[0]).toEqual({ Name: 'a', name_2: 'b', NAME_3: 'c' });
  });

  it('drops rows that have no values', () => {
    const data = buildDataset([
      ['Name', 'Case'],
      ['Ada', '1'],
      ['', ''],
      ['Bob', ''],
    ]);

    expect(data.rows).toEqual([
      { Name: 'Ada', Case: '1' },
      { Name: 'Bob', Case: '' },
    ]);
  });

  it('needs at least one column name', () => {
    try {
      buildDataset([
        ['', '  '],
        ['a', 'b'],
      ]);
      expect.unreachable('expected a data error');
    } catch (error) {
      expect((error as AppError).code).toBe('DATA_INVALID');
    }
  });

  it('needs at least one row with a value', () => {
    try {
      buildDataset([['Name'], ['']]);
      expect.unreachable('expected a data error');
    } catch (error) {
      expect((error as AppError).code).toBe('DATA_NO_ROWS');
    }
  });

  it('keeps a column called __proto__ or constructor as ordinary data', () => {
    const data = buildDataset([
      ['__proto__', 'constructor', 'Name'],
      ['x', 'y', 'Ada'],
    ]);

    expect(data.columns).toEqual(['__proto__', 'constructor', 'Name']);
    const row = data.rows[0]!;
    expect(Object.keys(row).sort()).toEqual(['Name', '__proto__', 'constructor']);
    expect(row['__proto__']).toBe('x');
    expect(row['constructor']).toBe('y');
    expect(Object.getPrototypeOf(row)).toBeNull();
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();
  });
});
