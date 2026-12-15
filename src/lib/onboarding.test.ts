import { describe, expect, it } from 'vitest';
import { firstRunChecklist } from './onboarding';

describe('firstRunChecklist', () => {
  it('starts with no completed item', () => {
    const items = firstRunChecklist({
      hasTemplate: false,
      hasData: false,
      reviewed: false,
      hasDocs: false,
    });

    expect(items.map((item) => item.id)).toEqual(['template', 'data', 'review', 'generate']);
    expect(items.every((item) => !item.done)).toBe(true);
    expect(items[0]?.detail).toContain('{{ClientName}}');
  });

  it('marks each step as work is done', () => {
    const items = firstRunChecklist({
      hasTemplate: true,
      hasData: true,
      reviewed: false,
      hasDocs: false,
    });

    expect(items.map((item) => item.done)).toEqual([true, true, false, false]);
  });

  it('marks every step done after the merge', () => {
    const items = firstRunChecklist({
      hasTemplate: true,
      hasData: true,
      reviewed: true,
      hasDocs: true,
    });

    expect(items.every((item) => item.done)).toBe(true);
  });
});
