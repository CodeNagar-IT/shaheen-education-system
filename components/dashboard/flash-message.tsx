"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, TriangleAlert, X } from "lucide-react";

/**
 * Reads `?saved=` / `?error=` from the URL after a server-action redirect, shows a
 * dismissible banner and removes the query params so a refresh does not repeat it.
 *
 * The `flashUrl` helper itself lives in `@/lib/flash` (server-safe).
 */
export function FlashMessage() {
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const saved = params.get("saved");
    const error = params.get("error");
    if (saved) setMessage({ kind: "ok", text: saved });
    else if (error) setMessage({ kind: "error", text: error });
    if (saved || error) {
      params.delete("saved");
      params.delete("error");
      const query = params.toString();
      window.history.replaceState({}, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    }
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 8000);
    return () => clearTimeout(timer);
  }, [message]);

  if (!message) return null;

  return (
    <div
      role="status"
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-sm ${
        message.kind === "ok"
          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
          : "border-rose-200 bg-rose-50 text-rose-900"
      }`}
    >
      {message.kind === "ok" ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
      ) : (
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      )}
      <p className="flex-1">{message.text}</p>
      <button
        type="button"
        onClick={() => setMessage(null)}
        className="rounded p-0.5 opacity-60 transition hover:opacity-100"
        aria-label="Dismiss notification"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
