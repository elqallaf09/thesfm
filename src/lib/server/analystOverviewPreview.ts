import 'server-only';

/** The overview and its credit-consuming API must be released together. */
export function analystOverviewPreviewEnabled(): boolean {
  const environment = process.env.VERCEL_ENV;
  if (environment !== undefined || process.env.VERCEL) return environment === 'preview';
  // Local servers opt in explicitly. Never infer the deployment from a request.
  return process.env.SFM_ANALYST_LOCAL_PREVIEW === '1';
}
