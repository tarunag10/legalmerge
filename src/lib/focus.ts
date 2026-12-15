/**
 * Index of the next element in a dialog focus loop.
 * A current index below 0 means focus is not on a loop item, so it enters at an end.
 */
export function nextFocusIndex(count: number, current: number, backwards: boolean): number {
  if (count <= 0) return -1;
  if (current < 0 || current >= count) return backwards ? count - 1 : 0;
  return backwards ? (current - 1 + count) % count : (current + 1) % count;
}
