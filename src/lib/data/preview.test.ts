import { describe, expect, it } from 'vitest';
import { columnStats, PREVIEW_ROW_LIMIT, previewRows } from './preview';

const rows = Array.from({ length: 25 }, (_, index) => ({
  Name: index === 0 ? '' : `Person ${index + 1}`,
  Note: index < 3 ? '' : 'x',
}));

describe('previewRows', () => {
  it('shows the first 20 rows by default', () => {
    expect(PREVIEW_ROW_LIMIT).toBe(20);
    expect(previewRows(rows)).toHaveLength(20);
    expect(previewRows(rows)[0]?.Name).toBe('');
  });

  it('takes a smaller limit', () => {
    expect(previewRows(rows, 2)).toHaveLength(2);
    expect(previewRows(rows, 0)).toEqual([]);
  });
});

describe('columnStats', () => {
  it('counts empty cells in every row, not only the preview rows', () => {
    expect(columnStats(rows, ['Name', 'Note'])).toEqual([
      { column: 'Name', emptyCount: 1, filledCount: 24 },
      { column: 'Note', emptyCount: 3, filledCount: 22 },
    ]);
  });

  it('counts a missing column as empty', () => {
    expect(columnStats([{ Name: 'Ada' }], ['Name', 'Gone'])).toEqual([
      { column: 'Name', emptyCount: 0, filledCount: 1 },
      { column: 'Gone', emptyCount: 1, filledCount: 0 },
    ]);
  });

  it('returns no stats for no columns', () => {
    expect(columnStats(rows, [])).toEqual([]);
  });
});
