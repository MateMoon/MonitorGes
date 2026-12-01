import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { canonicalHash } from './migration-plan.js';
import { assertEnvironment } from './environment.js';
export const environment = assertEnvironment();
const app = getApps()[0] ?? initializeApp({ projectId: environment.projectId });
export const db = getFirestore(app);
export const auth = getAuth(app);
export const digest = canonicalHash;
export const readMany = (plans: {query: any; count?: boolean}[]) => Promise.all(plans.map(p => p.count ? p.query.count().get() : p.query.get()));
export class ApiError extends Error {
  constructor(public code: string, message: string, public statusCode = 409) { super(message); }
}
export function fail(code: string, message: string, status = 409): never { throw new ApiError(code, message, status); }
