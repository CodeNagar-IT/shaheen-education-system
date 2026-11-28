import { redirect } from "next/navigation";

/**
 * Server-safe flash helpers.
 *
 * IMPORTANT: this lives outside any "use client" module so server actions and
 * server components can call it. After a mutation, redirect to the list page with
 * either `?saved=` or `?error=`; `<FlashMessage />` renders and then strips it.
 */
export function flashUrl(path: string, params: Record<string, string | number | undefined | null>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

/** Redirects to `path` with a success banner. Never returns (throws NEXT_REDIRECT). */
export function flashSuccess(path: string, message: string): never {
  redirect(flashUrl(path, { saved: message }));
}

/** Redirects to `path` with an error banner. Never returns (throws NEXT_REDIRECT). */
export function flashError(path: string, message: string): never {
  redirect(flashUrl(path, { error: message }));
}

/** Redirects with the outcome of an `{ ok, error }` action result. */
export function flashResult<T extends { ok: boolean; error?: string }>(
  path: string,
  result: T,
  successMessage: string
): never {
  if (!result.ok) flashError(path, result.error ?? "Something went wrong.");
  flashSuccess(path, successMessage);
}
