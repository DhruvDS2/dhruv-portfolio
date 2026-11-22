import type { CSSProperties, ElementType, ReactNode } from "react";

/*
 * MTA / Vignelli signage primitives (DESIGN.md §4). Server-safe: no hooks, no effects.
 * Styles live in styles.css under "Signage". References: docs/reference/canvas-designs/Lines.dc.html
 * (band + bullets) and docs/reference/preview.html (sizes); details.so log in docs/INSPIRATION.md.
 */

// MTA prints a black letter on the yellow N Q R W bullet and a white letter on every other route color.
const BLACK_LETTER_BULLETS = new Set(["#FCCC0A", "#F6BC26"]);

export function bulletInk(color: string): string {
  return BLACK_LETTER_BULLETS.has(color.toUpperCase()) ? "#0B0B0B" : "#FFFFFF";
}

/**
 * A route bullet: filled circle, one bold letter. Decorative (aria-hidden); pair it with a text label.
 * Size: pass `size` in px, or leave it out and set `--bullet-size` on a parent (default 28px).
 */
export function RouteBullet({ letter, color, size, className }: {
  letter: string; color: string; size?: number; className?: string;
}) {
  const vars = {
    "--bullet": color,
    "--bullet-ink": bulletInk(color),
    ...(size ? { "--bullet-size": `${size}px` } : {}),
  } as CSSProperties;
  return (
    <span className={className ? `sg-bullet ${className}` : "sg-bullet"} style={vars} aria-hidden="true">
      {letter}
    </span>
  );
}

/** The signage band: a black bar with a thin white rule near its top. Children sit under the rule. */
export function SignageBand({ as: Tag = "header", className, innerClassName, children }: {
  as?: ElementType; className?: string; innerClassName?: string; children: ReactNode;
}) {
  return (
    <Tag className={className ? `sg-band ${className}` : "sg-band"}>
      <div className={innerClassName ? `sg-band__rule ${innerClassName}` : "sg-band__rule"}>{children}</div>
    </Tag>
  );
}

/** MTA service-notice badge: yellow block, black warning triangle, black text tracked +0.08em. */
export function NoticeBadge({ as: Tag = "p", className, children }: {
  as?: ElementType; className?: string; children: ReactNode;
}) {
  return (
    <Tag className={className ? `sg-notice ${className}` : "sg-notice"}>
      <svg className="sg-notice__icon" viewBox="0 0 16 14" aria-hidden="true" focusable="false">
        <path d="M8 0 16 14H0Z" fill="currentColor" />
        <path d="M7.1 4.6h1.8l-.3 4.9H7.4ZM8 10.4a1 1 0 1 1 0 2 1 1 0 0 1 0-2Z" fill="var(--sg-yellow)" />
      </svg>
      <span>{children}</span>
    </Tag>
  );
}
