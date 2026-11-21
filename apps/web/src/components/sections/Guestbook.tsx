"use client";

import { useEffect, useState } from "react";

export interface GuestPin { name: string; city: string; note: string; lat: number; lon: number }

export function Guestbook({ onPins }: { onPins: (p: GuestPin[]) => void }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/api/guestbook").then(async (r) => {
      if (r.status === 503) { setEnabled(false); return; }
      const d = await r.json();
      setEnabled(true);
      onPins(d.entries ?? []);
    }).catch(() => setEnabled(false));
  }, [onPins]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setStatus("sending");
    try {
      const city = String(f.get("city") ?? "");
      const geo = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(city)}`).then((r) => r.json());
      const hit = geo.results?.[0];
      if (!hit) { setStatus("error"); setMsg("Couldn't find that city. Try “Austin” or “Paris, France”."); return; }
      const res = await fetch("/api/guestbook", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: f.get("name"), city: `${hit.name}, ${hit.country_code}`, note: f.get("note"), lat: hit.latitude, lon: hit.longitude, website: f.get("website") }),
      });
      if (!res.ok) throw new Error();
      setStatus("sent"); setMsg("Thanks! Your pin shows up once I approve it.");
      e.currentTarget.reset();
    } catch { setStatus("error"); setMsg("Something broke. Try again in a bit."); }
  }

  return (
    <div className="ds-card mt-8 p-5">
      <p className="m-0 text-[26px]" style={{ fontFamily: "var(--font-hand)" }}>sign the guestbook: drop a pin where you&apos;re from</p>
      {enabled === false ? (
        <p className="ds-label mt-2">guestbook opens soon</p>
      ) : (
        <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_2fr_auto]">
          <label className="flex flex-col gap-1 text-xs"><span className="ds-label">name</span>
            <input name="name" required maxLength={40} className="rounded border px-3 py-2.5 text-sm" style={{ background: "var(--paper)", color: "var(--ink)", borderColor: "var(--line)" }} /></label>
          <label className="flex flex-col gap-1 text-xs"><span className="ds-label">city</span>
            <input name="city" required maxLength={60} className="rounded border px-3 py-2.5 text-sm" style={{ background: "var(--paper)", color: "var(--ink)", borderColor: "var(--line)" }} /></label>
          <label className="flex flex-col gap-1 text-xs"><span className="ds-label">note</span>
            <input name="note" required maxLength={120} className="rounded border px-3 py-2.5 text-sm" style={{ background: "var(--paper)", color: "var(--ink)", borderColor: "var(--line)" }} /></label>
          <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
          <button type="submit" disabled={status === "sending" || enabled === null} className="ds-btn self-end !rounded !py-3">{status === "sending" ? "pinning…" : "pin it"}</button>
        </form>
      )}
      {msg && <p className="m-0 mt-3 text-sm" role="status">{msg}</p>}
    </div>
  );
}
