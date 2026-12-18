export type AppErrorCode =
  | 'FILE_TYPE_UNSUPPORTED'
  | 'DATA_INVALID'
  | 'DATA_NO_ROWS'
  | 'DOCX_INVALID'
  | 'STORAGE_QUOTA'
  | 'STORAGE_BLOCKED'
  | 'STORAGE_FAILED'
  | 'DOCX_TOO_LARGE'
  | 'TEMPLATE_INVALID'
  | 'RULE_INVALID'
  | 'PACK_INVALID'
  | 'PACK_TOO_LARGE'
  | 'MERGE_FAILED'
  | 'PLACEHOLDER_UNRESOLVED';

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly hint: string;

  constructor(code: AppErrorCode, message: string, hint = '') {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.hint = hint;
  }
}

/** One plain-English sentence for the user, with a next step when we have one. */
export function toUserMessage(error: unknown): string {
  if (error instanceof AppError) {
    return error.hint ? `${error.message} ${error.hint}` : error.message;
  }
  if (error instanceof Error && error.message) {
    return `Something went wrong. ${error.message}`;
  }
  return 'Something went wrong. Try again, or use a smaller file.';
}
