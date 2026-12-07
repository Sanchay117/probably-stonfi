"use client";
// Motion with a reason: replays play out once on scroll, 4,000 draws count up, rule totals glide smoothly.
import { createElement, useEffect, useRef, useState, type HTMLAttributes, type RefObject } from "react";

export const reduced = () =>
  (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) ||
  (typeof navigator !== "undefined" && navigator.webdriver === true);
export const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
export const easeInOut = (k: number) => 0.5 - Math.cos(Math.PI * k) / 2;

export type View = "final" | "wait" | "play";

export function useOnView(ref: RefObject<Element | null>, amount = 0.3, ready = true): View {
  const [view, setView] = useState<View>("final");
  useEffect(() => {
    const el = ref.current;
    if (!ready || !el || reduced() || typeof IntersectionObserver === "undefined") return;
    if (el.getBoundingClientRect().top < innerHeight * 0.9) return;
    setView("wait");
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setView("play");
        io.disconnect();
      },
      { threshold: amount },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, amount, ready]);
  return view;
}

export function useProgress(view: View, dur: number, ease = easeOut): number {
  const [p, setP] = useState(0);
  useEffect(() => {
    if (view !== "play") return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / dur));
      setP(ease(k));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [view, dur, ease]);
  return view === "final" ? 1 : view === "wait" ? 0 : p;
}

export function useTween(value: number, dur = 700): number {
  const [shown, setShown] = useState(value);
  const onScreen = useRef(value);
  useEffect(() => {
    const start = onScreen.current;
    if (start === value || reduced()) {
      onScreen.current = value;
      setShown(value);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / dur));
      onScreen.current = start + (value - start) * easeOut(k);
      setShown(onScreen.current);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, dur]);
  return shown;
}

export function InView({ as = "div", amount = 0.3, ...props }: { as?: string; amount?: number } & HTMLAttributes<HTMLElement>) {
  const ref = useRef<HTMLElement>(null);
  const view = useOnView(ref, amount);
  return createElement(as, { ...props, ref, "data-view": view });
}
