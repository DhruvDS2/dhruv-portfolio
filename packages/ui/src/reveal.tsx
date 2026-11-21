"use client";

import { useEffect, useRef, type ReactNode, type ElementType } from "react";

/** Fades/slides children in when they enter the viewport. No-op under reduced motion (CSS). */
export function Reveal({ children, as: Tag = "div", delay = 0, className = "" }: {
  children: ReactNode; as?: ElementType; delay?: number; className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) { el.classList.add("is-visible"); io.disconnect(); } }),
      { rootMargin: "0px 0px -10% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref} className={`ds-reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </Tag>
  );
}
