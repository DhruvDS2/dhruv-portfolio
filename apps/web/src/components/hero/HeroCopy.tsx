export function HeroCopy() {
  return (
    <div className="absolute left-20 top-1/3 w-[420px] flex flex-col gap-4 pointer-events-none select-none">
      {/* UNDER CONSTRUCTION badge */}
      <div
        className="inline-flex items-center gap-2 px-3 py-1 text-black text-sm font-mono font-bold tracking-[0.08em] w-fit"
        style={{ background: "#FCCC0A" }}
      >
        <span>⚠</span>
        <span>UNDER CONSTRUCTION</span>
      </div>

      {/* Name */}
      <h1
        className="text-7xl font-bold leading-none tracking-[-0.045em] text-[#EDEDED]"
        style={{ fontFamily: "var(--font-sans)" }}
      >
        Dhruv Sharma
      </h1>

      {/* Roles */}
      <p
        className="text-lg font-light tracking-wide"
        style={{ color: "#7C828C", fontFamily: "var(--font-sans)" }}
      >
        Engineer → Researcher → Curious, casually
      </p>

      {/* Intro */}
      <p
        className="text-base leading-relaxed"
        style={{ color: "#EDEDED", fontFamily: "var(--font-sans)" }}
      >
        Hey, I&apos;m Dhruv. I work at the intersection of ML research, RL
        environments and applied AI.
      </p>

      {/* Small line */}
      <p
        className="text-sm font-mono"
        style={{ color: "#7C828C", fontFamily: "var(--font-mono)" }}
      >
        CS at UT Dallas, May 2027
      </p>
    </div>
  )
}
