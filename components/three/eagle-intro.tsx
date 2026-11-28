"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Canvas } from "@react-three/fiber";
import { AnimatePresence, motion } from "framer-motion";
import { FastForward, Sparkles } from "lucide-react";
import { EagleFlightScene } from "@/components/three/eagle-mesh";
import {
  WebGLErrorBoundary,
  supportsWebGL,
  usePrefersReducedMotion,
} from "@/components/three/webgl-utils";

const SESSION_KEY = "shaheen:eagle-intro-seen";
const DURATION_MS = 3200;

function FallbackCrestArrival({ onSkip }: { onSkip: () => void }) {
  return (
    <div className="relative flex flex-col items-center justify-center text-center px-6">
      <motion.div
        initial={{ scale: 0.45, y: -120, rotateX: 35, opacity: 0 }}
        animate={{ scale: 1, y: 0, rotateX: 0, opacity: 1 }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        className="relative mb-6 flex h-36 w-36 items-center justify-center rounded-full border-2 border-gold/60 bg-slate-950/90 p-3 shadow-[0_0_50px_rgba(34,211,238,0.45)]"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/logo-transparent.png"
          alt="Shaheen Education System Emblem"
          className="h-full w-full object-contain"
        />
      </motion.div>
      <motion.p
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25, duration: 0.5 }}
        className="font-serif text-2xl sm:text-3xl font-bold text-white tracking-wide"
      >
        Shaheen Education System
      </motion.p>
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.45, duration: 0.5 }}
        className="mt-2 text-xs font-semibold uppercase tracking-[0.28em] text-cyan-300"
      >
        Courage to Know • Excellence to Lead
      </motion.p>
      <button
        type="button"
        onClick={onSkip}
        className="mt-6 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/20"
      >
        Continue
      </button>
    </div>
  );
}

export function EagleIntro() {
  const pathname = usePathname();
  const reducedMotion = usePrefersReducedMotion();
  const [visible, setVisible] = useState(false);
  const [webglReady, setWebglReady] = useState(false);
  const [phase, setPhase] = useState<"flight" | "landed">("flight");
  const progressRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  const dismiss = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      /* ignore storage blocks */
    }
    setVisible(false);
  }, []);

  const startSequence = useCallback(
    (forceDuration?: number) => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      setWebglReady(supportsWebGL());
      progressRef.current = 0;
      setPhase("flight");
      setVisible(true);

      const totalMs = forceDuration ?? (reducedMotion ? 750 : DURATION_MS);
      const startTime = performance.now();

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const p = Math.min(1, elapsed / totalMs);
        progressRef.current = p;
        if (p >= 0.75) setPhase("landed");

        if (p < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          window.setTimeout(() => dismiss(), 240);
        }
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [dismiss, reducedMotion]
  );

  // Auto-play once per browser session on the public landing page
  useEffect(() => {
    if (pathname !== "/" || reducedMotion) return;
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
    } catch {
      /* proceed if sessionStorage unavailable */
    }
    startSequence();
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [pathname, reducedMotion, startSequence]);

  // Listen to Replay Intro events from anywhere (dashboard or public header)
  useEffect(() => {
    const onReplay = () => startSequence(reducedMotion ? 700 : DURATION_MS);
    window.addEventListener("shaheen:replay-intro", onReplay);
    return () => window.removeEventListener("shaheen:replay-intro", onReplay);
  }, [reducedMotion, startSequence]);

  // Escape key skips immediately
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, dismiss]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="dialog"
          aria-label="Shaheen Education System 3D Eagle Intro"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.03, filter: "blur(6px)" }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-[#040814]"
        >
          {/* Ambient radial glow */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(34,211,238,0.18),rgba(234,179,8,0.08)_40%,transparent_75%)]" />
          <div className="pointer-events-none absolute inset-0 cyber-grid opacity-30" />

          {/* Skip button */}
          <button
            type="button"
            onClick={dismiss}
            className="absolute right-5 top-5 z-20 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-900/80 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-slate-200 backdrop-blur-md transition hover:border-cyan-400 hover:text-white"
          >
            <FastForward className="h-3.5 w-3.5 text-gold" />
            Skip Intro
          </button>

          {/* 3D WebGL Canvas or Graceful Fallback */}
          {webglReady && !reducedMotion ? (
            <WebGLErrorBoundary fallback={<FallbackCrestArrival onSkip={dismiss} />}>
              <div className="relative h-full w-full">
                <Canvas
                  dpr={[1, 2]}
                  camera={{ position: [0, 0.7, 5.4], fov: 44 }}
                  gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
                >
                  <EagleFlightScene progressRef={progressRef} />
                </Canvas>

                {/* Crisp Local Emblem + Motto Overlay synced with Eagle Touchdown */}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-end pb-14 sm:pb-16 text-center px-4">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.8, y: 16 }}
                    animate={
                      phase === "landed"
                        ? { opacity: 1, scale: 1, y: 0 }
                        : { opacity: 0.5, scale: 0.92, y: 8 }
                    }
                    transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                    className="flex flex-col items-center"
                  >
                    <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full border border-gold/50 bg-slate-950/90 p-1.5 shadow-[0_0_30px_rgba(234,179,8,0.35)]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/images/logo-transparent.png"
                        alt="Shaheen Emblem"
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.26em] text-cyan-300">
                      <Sparkles className="h-3 w-3 text-gold" />
                      Muzaffarabad • Est. 2009
                    </p>
                    <h2 className="mt-1 font-serif text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
                      Shaheen Education System
                    </h2>
                    <p className="mt-1 text-xs font-semibold uppercase tracking-[0.22em] text-gold">
                      Courage to Know • Excellence to Lead
                    </p>
                  </motion.div>
                </div>
              </div>
            </WebGLErrorBoundary>
          ) : (
            <FallbackCrestArrival onSkip={dismiss} />
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
