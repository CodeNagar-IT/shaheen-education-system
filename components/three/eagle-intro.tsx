"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { FastForward, RefreshCw } from "lucide-react";
import { usePrefersReducedMotion } from "@/components/three/webgl-utils";

const SESSION_KEY = "shaheen:eagle-intro-seen";
const VIDEO_SRC = "/videos/eagle-landing.mp4";

// ---------------------------------------------------------------------------
// Fallback: shown if the <video> element fails to load / play
// ---------------------------------------------------------------------------
function FallbackOverlay({ onSkip }: { onSkip: () => void }) {
  return (
    <div className="relative flex flex-col items-center justify-center text-center px-6">
      <motion.div
        initial={{ scale: 0.5, y: -80, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        className="mb-6 h-28 w-28 flex items-center justify-center rounded-full border-2 border-amber-500/50 bg-slate-950/90 p-2 shadow-[0_0_40px_rgba(217,160,36,0.4)]"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/logo-transparent.png"
          alt="Shaheen Emblem"
          className="h-full w-full object-contain"
        />
      </motion.div>

      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="font-serif text-2xl font-bold text-white"
      >
        Shaheen Education System
      </motion.p>

      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5 }}
        className="mt-2 text-xs font-semibold uppercase tracking-widest text-amber-300"
      >
        Courage to Know • Excellence to Lead
      </motion.p>

      <button
        type="button"
        onClick={onSkip}
        className="mt-6 rounded-full border border-white/20 bg-white/10 px-5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/20 transition"
      >
        Continue →
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// EagleIntro — HTML5 video preloader
// ---------------------------------------------------------------------------
export function EagleIntro() {
  const pathname = usePathname();
  const reducedMotion = usePrefersReducedMotion();

  const [visible, setVisible] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [showReplay, setShowReplay] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);

  // ── dismiss (store session flag, fade out) ─────────────────────────────
  const dismiss = useCallback(() => {
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // sessionStorage may be unavailable (private browsing, etc.)
    }
    setVisible(false);
    setShowReplay(false);
  }, []);

  // ── start / replay the sequence ────────────────────────────────────────
  const startSequence = useCallback(() => {
    setVideoFailed(false);
    setShowReplay(false);
    setVisible(true);

    // Defer play until after state update + DOM render
    requestAnimationFrame(() => {
      const vid = videoRef.current;
      if (!vid) return;
      vid.currentTime = 0;
      vid.play().catch(() => setVideoFailed(true));
    });
  }, []);

  // ── auto-play once per session on "/" ─────────────────────────────────
  useEffect(() => {
    if (pathname !== "/" || reducedMotion) return;
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
    } catch {
      // proceed if sessionStorage unavailable
    }
    startSequence();
  }, [pathname, reducedMotion, startSequence]);

  // ── listen for external replay event ──────────────────────────────────
  useEffect(() => {
    const onReplay = () => {
      try {
        sessionStorage.removeItem(SESSION_KEY);
      } catch {
        // ignore
      }
      startSequence();
    };
    window.addEventListener("shaheen:replay-intro", onReplay);
    return () => window.removeEventListener("shaheen:replay-intro", onReplay);
  }, [startSequence]);

  // ── Escape key to skip ─────────────────────────────────────────────────
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, dismiss]);

  // ── nothing to render if overlay is not visible ────────────────────────
  if (!visible) return null;

  return (
    <AnimatePresence>
      <motion.div
        key="eagle-intro-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Shaheen Education System Eagle Intro"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.45 }}
        className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-gradient-to-b from-[#060d1f] via-[#0b1830] to-[#060d1f]"
      >
        {/* ── Skip button ─────────────────────────────────────────────── */}
        <button
          type="button"
          onClick={dismiss}
          className="absolute right-5 top-5 z-20 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-900/80 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-slate-200 backdrop-blur-md transition hover:border-amber-400 hover:text-white"
        >
          <FastForward className="h-3.5 w-3.5 text-amber-400" />
          Skip Intro
        </button>

        {/* ── Replay button (shown between plays) ─────────────────────── */}
        {showReplay && (
          <button
            type="button"
            onClick={startSequence}
            className="absolute left-5 top-5 z-20 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-900/80 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-slate-200 backdrop-blur-md transition hover:border-amber-400 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5 text-amber-400" />
            Replay
          </button>
        )}

        {/* ── Video or fallback ────────────────────────────────────────── */}
        {!videoFailed ? (
          <div className="relative h-full w-full">
            {/*
             * Gradient mask over the bottom-right corner to cover any
             * watermark that may appear on the source video clip.
             */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-0 z-10 h-20 w-48 bg-gradient-to-tl from-[#060d1f] via-[#060d1f]/80 to-transparent"
            />

            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            <video
              ref={videoRef}
              src={VIDEO_SRC}
              autoPlay
              muted
              playsInline
              onEnded={() => {
                setShowReplay(true);
                dismiss();
              }}
              onError={() => setVideoFailed(true)}
              className="h-full w-full object-cover"
            />
          </div>
        ) : (
          <FallbackOverlay onSkip={dismiss} />
        )}
      </motion.div>
    </AnimatePresence>
  );
}
