/**
 * Presets: plain config objects consumed by SkylineEngine.
 * `nycPreset` is the Midtown-from-Long-Island-City view at blue hour (night)
 * and a clear daytime version (day). Landmark positions are fractions of width.
 */

export type EsbScheme = "holiday" | "white" | "orange" | "blue";

export type LandmarkLayout = Partial<
  Record<
    "wtc" | "p432" | "esb" | "vand" | "chrysler" | "jpm" | "tsq" | "ca555" | "transam" | "sfTower" | "bayBridge0" | "bayBridge1",
    number
  >
>;

export type Weather = "clear" | "rain" | "snow";

export interface NycOptions {
  /** true = blue-hour/night with lights on; false = daytime. Crossfades. */
  night: boolean;
  /** Size of one "pixel" in CSS px. 4–6 looks best. */
  pixelSize: number;
  /** Animation speed multiplier (haze drift, flicker, traffic). */
  speed: number;
  /** Empire State Building crown lighting. */
  esbScheme: EsbScheme;
  /** Which landmarks to draw and where (fraction of width). */
  layout: LandmarkLayout;
  /** Fraction of the canvas height used by the East River (0 = no river). */
  water: number;
  /** Landmark height multiplier. */
  landmarkScale: number;
  /** Light up the JPMorgan Chase tower (270 Park) at night. */
  jpmLit: boolean;
  /** Live weather overlay. */
  weather: Weather;
  /** Which city to draw. */
  city: "nyc" | "sf";
}

export const FULL_SKYLINE: LandmarkLayout = {
  wtc: 0.07, esb: 0.26, p432: 0.4, vand: 0.555, chrysler: 0.635, jpm: 0.73, tsq: 0.88,
};

/** Tight framing for small canvases (cards, windows, OG images). */
export const MIDTOWN_TRIO: LandmarkLayout = { esb: 0.28, vand: 0.6, chrysler: 0.82 };

/** San Francisco from the Embarcadero side: 555 California, Transamerica, Salesforce Tower, Bay Bridge. */
export const SF_SKYLINE: LandmarkLayout = { ca555: 0.4, transam: 0.5, sfTower: 0.61, bayBridge0: 0.68, bayBridge1: 1.0 };

const ESB_SCHEMES: Record<EsbScheme, { tiers: string[]; mast: string }> = {
  holiday: { tiers: ["#E0443A", "#E0443A", "#E8584A"], mast: "#3FD27F" },
  white: { tiers: ["#F3E3B5", "#F3E3B5", "#F8EED0"], mast: "#F8EED0" },
  orange: { tiers: ["#F07A2E", "#F07A2E", "#F59A52"], mast: "#F59A52" },
  blue: { tiers: ["#3E7BE0", "#F2F2F2", "#3E7BE0"], mast: "#F2F2F2" },
};

export const DEFAULT_NYC: NycOptions = {
  night: false,
  pixelSize: 5,
  speed: 2,
  esbScheme: "holiday",
  layout: FULL_SKYLINE,
  water: 0.17,
  landmarkScale: 0.95,
  jpmLit: true,
  weather: "clear",
  city: "nyc",
};

export function nycPreset(opts: Partial<NycOptions> = {}): Record<string, unknown> {
  const o = { ...DEFAULT_NYC, ...opts };
  const sf = o.city === "sf";
  const esb = ESB_SCHEMES[o.esbScheme] ?? ESB_SCHEMES.holiday;
  return {
    cell: o.pixelSize,
    speed: o.speed,
    night: o.night,
    lights: 0.42,
    height: sf ? 0.42 : 0.55,
    sky: ["#071024", "#0B1830", "#10213F", "#162C52", "#1E3A66", "#2A4D7C", "#3A6290", "#527DA6"],
    skyDay: ["#78A6D2", "#82ACD5", "#8DB3D8", "#99BADC", "#A6C3E0", "#B4CCE4", "#C3D6E8", "#D3E0EC"],
    skyDither: true,
    stars: 14,
    haze: 0.22,
    hazeRGB: "150,182,224",
    fog: "rgba(16,32,62,0.38)",
    fogDay: "rgba(214,224,236,0.16)",
    bodies: ["#1B2A44", "#111C31", "#09101E"],
    dayBodies: ["#9DABBB", "#7A899A", "#55626F"],
    landmarks: true,
    lmScale: o.landmarkScale,
    lmTint: "rgba(14,28,56,0.62)",
    lmTintDay: "rgba(170,186,206,0.32)",
    lmLayout: opts.layout ?? (sf ? SF_SKYLINE : FULL_SKYLINE),
    fogBank: sf ? [0.74, 0.97] : null,
    weather: o.weather,
    esbTiers: esb.tiers,
    esbMast: esb.mast,
    vand: "#F08A3C",
    jpmLit: o.jpmLit,
    jpm: "#D8E6F7",
    water: o.water,
    waterTopDay: "rgba(150,176,206,0.45)",
    waterBottomDay: "rgba(88,112,142,0.6)",
    railing: false,
    train: 0,
    plane: false,
    moon: null,
    accentOn: true,
    accent: "#E0473B",
  };
}
