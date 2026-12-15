/**
 * Builds the text a user can copy from the crash screen or attach to a support request.
 * It holds no file content: only the error, the browser string, the app version,
 * the recent app events and a timestamp.
 */

export type DiagnosticsInput = {
  title?: string;
  message: string;
  stack?: string;
  userAgent?: string;
  appVersion?: string;
  at?: Date | string;
  events?: string[];
};

const MAX_STACK = 4000;

function trimStack(stack: string | undefined): string {
  if (!stack) return '(no stack)';
  return stack.length > MAX_STACK ? `${stack.slice(0, MAX_STACK)}\n(shortened)` : stack;
}

function formatTime(at: Date | string | undefined): string {
  if (!at) return new Date(0).toISOString();
  return (at instanceof Date ? at : new Date(at)).toISOString();
}

export function buildDiagnostics(input: DiagnosticsInput): string {
  const lines = [
    input.title ?? 'LegalMerge diagnostics',
    `Version: ${input.appVersion || 'unknown'}`,
    `Time: ${formatTime(input.at)}`,
    `Browser: ${input.userAgent || 'unknown'}`,
    '',
    `Message: ${input.message || 'No message'}`,
    '',
    'Stack:',
    trimStack(input.stack),
  ];

  if (input.events && input.events.length > 0) {
    lines.push('', 'Recent events:', ...input.events.slice(-50));
  }

  lines.push('', 'This report holds no file content.');
  return lines.join('\n');
}
