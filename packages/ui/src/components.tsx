import type { CSSProperties, ReactNode } from "react";

type Hl = "yellow" | "blue" | "pink";

/** Script heading with a highlighter mark on the last word: <ScriptHeading lead="the work, so" mark="far." /> */
export function ScriptHeading({ lead, mark, color = "yellow", as: Tag = "h2", id }: {
  lead: string; mark: string; color?: Hl; as?: "h1" | "h2" | "h3"; id?: string;
}) {
  return (
    <Tag className="ds-script-heading" id={id}>
      {lead} <span className="ds-hl" data-color={color}>{mark}</span>
    </Tag>
  );
}

export function Highlight({ children, color = "yellow" }: { children: ReactNode; color?: Hl }) {
  return <span className="ds-hl" data-color={color}>{children}</span>;
}

export function Tag({ children, color = "blue" }: { children: ReactNode; color?: "blue" | "purple" | "green" }) {
  return <span className="ds-tag" data-color={color}>{children}</span>;
}

/** Taped polaroid. Pass `src` for a real photo; without it you get a labelled placeholder. */
export function Polaroid({ src, alt = "", caption, tilt = -3, width = 200, height = 220 }: {
  src?: string; alt?: string; caption?: string; tilt?: number; width?: number; height?: number;
}) {
  const vars = { "--tilt": `${tilt}deg`, "--w": `${width}px`, "--h": `${height}px` } as CSSProperties;
  return (
    <figure className="ds-polaroid" style={{ ...vars, margin: 0 }}>
      <span className="ds-polaroid__tape" aria-hidden="true" />
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="ds-polaroid__img" src={src} alt={alt} />
      ) : (
        <span className="ds-polaroid__img" role="img" aria-label={alt || "Photo placeholder"}
          style={{ display: "flex", alignItems: "flex-end", padding: 8, boxSizing: "border-box", fontFamily: "var(--font-mono)", fontSize: 10, color: "#55524c" }}>
          [PHOTO]
        </span>
      )}
      {caption && <figcaption className="ds-polaroid__caption">{caption}</figcaption>}
    </figure>
  );
}

/** Passport-style stamp. Decorative: the same text should appear in real copy nearby. */
export function Stamp({ lines, color = "red", shape = "rect", tilt = -8 }: {
  lines: string[]; color?: "red" | "blue" | "green"; shape?: "rect" | "round"; tilt?: number;
}) {
  return (
    <span className="ds-stamp" data-color={color} data-shape={shape} aria-hidden="true"
      style={{ "--tilt": `${tilt}deg` } as CSSProperties}>
      <span>{lines.map((l, i) => <span key={i} style={{ display: "block" }}>{l}</span>)}</span>
    </span>
  );
}

export interface BadgeData {
  kind: "industry" | "research";
  org: string;
  role: string;
  metric: string;
  metricLabel: string;
  dates: string;
  current?: boolean;
  icon?: ReactNode;
}

/** ID badge hanging from a lanyard. Put several inside <BadgeRail>. */
export function LanyardBadge({ data, strap = 44, tilt = 0 }: { data: BadgeData; strap?: number; tilt?: number }) {
  return (
    <article className="ds-badge-wrap" data-kind={data.kind}>
      <span className="ds-badge-strap" aria-hidden="true" style={{ "--strap": `${strap}px` } as CSSProperties} />
      <div className="ds-badge" data-kind={data.kind} style={{ "--tilt": `${tilt}deg` } as CSSProperties}>
        <div className="ds-badge__band">
          <span>{data.kind.toUpperCase()}</span>
          {data.current && <span className="ds-badge__now">NOW</span>}
        </div>
        <div className="ds-badge__body">
          <div style={{ height: 90, background: "#efede7", borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {data.icon ?? <span className="ds-label">[logo]</span>}
          </div>
          <span className="ds-label" style={{ color: "#55524c" }}>{data.org}</span>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, lineHeight: 1.2 }}>{data.role}</h3>
          <span className="ds-badge__metric">{data.metric}</span>
          <span className="ds-mono" style={{ fontSize: 11, color: "#55524c" }}>{data.metricLabel}</span>
          <span className="ds-badge__dates">{data.dates}</span>
        </div>
      </div>
    </article>
  );
}

export function BadgeRail({ children }: { children: ReactNode }) {
  return (
    <div>
      <div className="ds-rail" aria-hidden="true" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 24, padding: "0 16px" }}>
        {children}
      </div>
    </div>
  );
}

/** NYC MetroCard-styled stat tile. */
export function MetroStat({ value, label }: { value: string; label: string }) {
  return (
    <div className="ds-metro">
      <div className="ds-metro__top" aria-hidden="true" />
      <div className="ds-metro__body">
        <div className="ds-metro__value">{value}</div>
        <div className="ds-metro__label">{label}</div>
      </div>
      <div className="ds-metro__stripe" aria-hidden="true" />
    </div>
  );
}

export function MetroStatGrid({ stats }: { stats: { value: string; label: string }[] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
      {stats.map((s) => <MetroStat key={s.label} {...s} />)}
    </div>
  );
}
