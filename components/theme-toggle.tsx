"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

type ThemeToggleProps = {
  className?: string;
  showLabel?: boolean;
};

/**
 * Accessible Light/Dark theme switcher backed by `next-themes` (persists to localStorage).
 */
export function ThemeToggle({ className, showLabel = false }: ThemeToggleProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted && resolvedTheme === "dark";
  const nextTheme = isDark ? "light" : "dark";
  const label = mounted
    ? isDark
      ? "Switch to light mode"
      : "Switch to dark mode"
    : "Toggle color theme";

  return (
    <button
      type="button"
      onClick={() => setTheme(nextTheme)}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-all duration-200 hover:border-amber-500/50 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold dark:border-slate-700/80 dark:bg-slate-900/80 dark:text-slate-200 dark:hover:border-amber-400/50 dark:hover:bg-slate-800 dark:hover:text-white",
        className
      )}
    >
      {mounted ? (
        isDark ? (
          <Sun className="h-4 w-4 text-amber-400 transition-transform duration-200" />
        ) : (
          <Moon className="h-4 w-4 text-navy transition-transform duration-200 dark:text-slate-200" />
        )
      ) : (
        <span className="h-4 w-4" aria-hidden="true" />
      )}
      {showLabel && (
        <span className="hidden sm:inline">
          {mounted ? (isDark ? "Light" : "Dark") : "Theme"}
        </span>
      )}
    </button>
  );
}
