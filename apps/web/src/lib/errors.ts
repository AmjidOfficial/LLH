export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;

  constructor(status: number, code: string, message: string, details: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

export function fieldErrors(error: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!(error instanceof ApiError)) return result;
  const details = error.details;
  if (Array.isArray(details)) {
    for (const issue of details as { path?: (string | number)[]; message?: string }[]) {
      const key = issue.path?.filter((p) => typeof p === 'string').join('.') ?? '';
      if (key && issue.message && !result[key]) result[key] = issue.message;
    }
  }
  return result;
}
