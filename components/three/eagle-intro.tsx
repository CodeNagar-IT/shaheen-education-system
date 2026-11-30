"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, FastForward, RefreshCw, Sparkles } from "lucide-react";
import { usePrefersReducedMotion } from "@/components/three/webgl-utils";

const SESSION_KEY = "shaheen:eagle-intro-seen";
const VIDEO_SRC = "/videos/eagle-landing.mp4";
const FOUNDER_IMAGE_SRC = "/images/founder-raja-muhammad-saleem-khan.jpg";
const TRIBUTE_DURATION_MS = 10000;

type IntroStage = "eagle" | "tribute";

// ---------------------------------------------------------------------------
// Fallback: shown if the <video> element fails to load / play
// ---------------------------------------------------------------------------
function FallbackOverlay({ onNext }: { onNext: () => void }) {
  return (
    <div className="relative flex flex-col items-center justify-center px-6 text-center">
      <motion.div
        initial={{ scale: 0.5, y: -80, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        className="mb-6 flex h-28 w-28 items-center justify-center rounded-full border-2 border-amber-500/50 bg-slate-950/90 p-2 shadow-[0_0_40px_rgba(217,160,36,0.4)]"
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
        onClick={onNext}
        className="mt-6 rounded-full border border-white/20 bg-white/10 px-5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/20"
      >
        Continue →
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// FounderTribute — dignified memorial tribute after the eagle landing
// ---------------------------------------------------------------------------
function FounderTribute({ onContinue }: { onContinue: () => void }) {
  return (
    <motion.div
      key="founder-tribute-stage"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
      className="relative flex h-full w-full items-center justify-center overflow-y-auto px-4 py-16 sm:px-8"
    >
      {/* Soft ambient memorial lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/3 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-500/10 blur-[120px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-10 right-1/4 h-72 w-72 rounded-full bg-cyan-500/10 blur-[120px]"
      />

      <div className="relative z-10 mx-auto flex max-w-2xl flex-col items-center text-center">
        {/* Memorial Badge */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          className="mb-5 inline-flex items-center gap-2 rounded-full border border-amber-400/35 bg-amber-500/10 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-300 shadow-[0_0_25px_rgba(234,179,8,0.18)] backdrop-blur-md"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-400" />
          <span>In Loving Memory • Founder, Shaheen Education System</span>
        </motion.div>

        {/* Gold-accented Portrait Frame */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="relative mb-6"
        >
          <div
            aria-hidden="true"
            className="absolute -inset-2 rounded-2xl bg-gradient-to-tr from-amber-500/50 via-yellow-300/25 to-amber-600/50 opacity-75 blur-md"
          />
          <div className="relative overflow-hidden rounded-2xl border-2 border-amber-400/60 bg-slate-950 p-1.5 shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={FOUNDER_IMAGE_SRC}
              alt="Late Raja Muhammad Saleem Khan — Founder, Shaheen Education System"
              className="h-44 w-64 rounded-xl object-cover object-top sm:h-52 sm:w-80"
            />
          </div>
        </motion.div>

        {/* Heading & Subtitle */}
        <motion.h2
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.35 }}
          className="font-serif text-2xl font-bold tracking-tight text-white sm:text-4xl"
        >
          Late Raja Muhammad Saleem Khan
        </motion.h2>

        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.45 }}
          className="mt-1.5 text-xs font-semibold uppercase tracking-[0.24em] text-amber-300/95 sm:text-sm"
        >
          Founder — Shaheen Education System
        </motion.p>

        {/* Tribute Copy */}
        <motion.blockquote
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.55 }}
          className="mt-5 max-w-xl text-sm italic leading-relaxed text-slate-200/95 sm:text-base"
        >
          &ldquo;A man of extraordinary vision, unwavering integrity, and selfless dedication to
          education. Through his wisdom, courage, and tireless devotion, he ignited minds,
          uplifted communities, and inspired an entire generation to dream higher and serve with
          honor. Though he is no longer among us, his light continues to guide every classroom,
          every teacher, and every Shaheen scholar.&rdquo;
        </motion.blockquote>

        {/* Subtle Progress Indicator & Continue Action */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5, delay: 0.7 }}
          className="mt-7 flex w-full max-w-xs flex-col items-center gap-3"
        >
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
            <motion.div
              initial={{ width: "0%" }}
              animate={{ width: "100%" }}
              transition={{ duration: TRIBUTE_DURATION_MS / 1000, ease: "linear" }}
              className="h-full rounded-full bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-400"
            />
          </div>

          <button
            type="button"
            onClick={onContinue}
            className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/15 px-5 py-2 text-xs font-semibold uppercase tracking-wider text-amber-200 transition hover:border-amber-300 hover:bg-amber-500/25 hover:text-white"
          >
            <span>Continue to Website</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </motion.div>
      </div>
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// EagleIntro — HTML5 video preloader -> Founder Tribute -> Main Website
// ---------------------------------------------------------------------------
export function EagleIntro() {
  const pathname = usePathname();
  const reducedMotion = usePrefersReducedMotion();

  const [visible, setVisible] = useState(false);
  const [stage, setStage] = useState<IntroStage>("eagle");
  const [videoFailed, setVideoFailed] = useState(false);
  const [showReplay, setShowReplay] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const tributeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTributeTimer = useCallback(() => {
    if (tributeTimerRef.current) {
      clearTimeout(tributeTimerRef.current);
      tributeTimerRef.current = null;
    }
  }, []);

  // ── dismiss (store session flag, fade out) ─────────────────────────────
  const dismiss = useCallback(() => {
    clearTributeTimer();
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // sessionStorage may be unavailable (private browsing, etc.)
    }
    setVisible(false);
    setShowReplay(false);
    setStage("eagle");
  }, [clearTributeTimer]);

  // ── advance from eagle landing to founder tribute ──────────────────────
  const enterTribute = useCallback(() => {
    clearTributeTimer();
    setStage("tribute");
    tributeTimerRef.current = setTimeout(() => {
      dismiss();
    }, TRIBUTE_DURATION_MS);
  }, [clearTributeTimer, dismiss]);

  // ── start / replay the sequence ────────────────────────────────────────
  const startSequence = useCallback(() => {
    clearTributeTimer();
    setVideoFailed(false);
    setShowReplay(false);
    setStage("eagle");
    setVisible(true);

    // Defer play until after state update + DOM render
    requestAnimationFrame(() => {
      const vid = videoRef.current;
      if (!vid) return;
      vid.currentTime = 0;
      vid.play().catch(() => setVideoFailed(true));
    });
  }, [clearTributeTimer]);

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

  // ── Escape key to skip at any stage ────────────────────────────────────
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, dismiss]);

  // ── cleanup timer on unmount ───────────────────────────────────────────
  useEffect(() => clearTributeTimer, [clearTributeTimer]);

  // ── nothing to render if overlay is not visible ────────────────────────
  if (!visible) return null;

  return (
    <AnimatePresence>
      <motion.div
        key="eagle-intro-overlay"
        role="dialog"
        aria-modal="true"
        aria-label={
          stage === "eagle"
            ? "Shaheen Education System Eagle Intro"
            : "Tribute to Late Raja Muhammad Saleem Khan"
        }
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.45 }}
        className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-gradient-to-b from-[#060d1f] via-[#0b1830] to-[#060d1f]"
      >
        {/* ── Skip button (works at any stage) ─────────────────────────── */}
        <button
          type="button"
          onClick={dismiss}
          className="absolute right-5 top-5 z-20 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-900/80 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-slate-200 backdrop-blur-md transition hover:border-amber-400 hover:text-white"
        >
          <FastForward className="h-3.5 w-3.5 text-amber-400" />
          Skip Intro
        </button>

        {/* ── Replay button (shown if user replays) ────────────────────── */}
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

        {/* ── Stage 1: Eagle Video / Fallback -> Stage 2: Founder Tribute ─ */}
        <AnimatePresence mode="wait">
          {stage === "eagle" ? (
            <motion.div
              key="eagle-stage"
              initial={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.55 }}
              className="flex h-full w-full items-center justify-center"
            >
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
                    onEnded={enterTribute}
                    onError={() => setVideoFailed(true)}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <FallbackOverlay onNext={enterTribute} />
              )}
            </motion.div>
          ) : (
            <FounderTribute onContinue={dismiss} />
          )}
        </AnimatePresence>
      </motion.div>
    </AnimatePresence>
  );
}
