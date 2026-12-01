// This boundary is injected by the private Apps Script runtime, never React.
declare const GES_PLATFORM: any;
export const db = GES_PLATFORM.db;
export const auth = GES_PLATFORM.auth;
export const environment = GES_PLATFORM.environment;
export const digest = GES_PLATFORM.digest;
export const readMany = (plans: {query: any; count?: boolean}[]) => GES_PLATFORM.db.readMany(plans);
export class ApiError extends Error {
  constructor(public code: string, message: string, public statusCode = 409) { super(message); }
}
export function fail(code: string, message: string, status = 409): never { throw new ApiError(code, message, status); }
