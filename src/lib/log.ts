/**
 * A small in-memory event log for the diagnostics file. Events hold counts and
 * steps only, never file content. Text is redacted before it is kept.
 */

export const MAX_LOG_EVENTS = 50;
const MAX_ENTRY_LENGTH = 120;

const events: string[] = [];

function stripControlChars(text: string): string {
  let out = '';
  for (const char of text) {
    const code = char.charCodeAt(0);
    out += code < 32 || code === 127 ? ' ' : char;
  }
  return out;
}

/** Remove control characters, emails and links, then cap the length. */
export function redactLogText(text: string): string {
  return stripControlChars(text)
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_ENTRY_LENGTH);
}

/** Add one event. Only the last 50 events are kept. */
export function logEvent(event: string, fields?: Record<string, string | number | boolean>): void {
  const parts = [redactLogText(event)];
  if (fields) {
    for (const [key, value] of Object.entries(fields)) {
      parts.push(`${redactLogText(key)}=${redactLogText(String(value))}`);
    }
  }
  events.push(parts.join(' '));
  if (events.length > MAX_LOG_EVENTS) events.splice(0, events.length - MAX_LOG_EVENTS);
}

/** A copy of the recent events, oldest first. */
export function recentLogEvents(): string[] {
  return [...events];
}

export function clearLogEvents(): void {
  events.length = 0;
}
