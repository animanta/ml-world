// The light of a sunny day at a given hour: where the sun is, how warm and
// bright it is, how much the sky fills in, the sky's colour behind the room,
// and how bright the baked floor reads. Pure numbers, so a test can check them.

export interface Daylight {
  /** The way the sun's light travels, pointing down while it is up. */
  readonly direction: { readonly x: number; readonly y: number; readonly z: number };
  readonly sunColor: readonly [number, number, number];
  readonly sunIntensity: number;
  /** A factor on the sky light's authored intensity. */
  readonly sky: number;
  readonly background: readonly [number, number, number];
  /** A factor on the baked floor's brightness. */
  readonly bake: number;
}

const SUNRISE = 6;

const SUNSET = 20;

const NIGHT = [0.02, 0.03, 0.06] as const;

const DUSK = [0.55, 0.3, 0.22] as const;

const NOON = [0.5, 0.7, 0.9] as const;

type Rgb = readonly [number, number, number];

const mix = (from: Rgb, to: Rgb, t: number): Rgb => [
  from[0] + (to[0] - from[0]) * t,
  from[1] + (to[1] - from[1]) * t,
  from[2] + (to[2] - from[2]) * t,
];

/** How far through the day the sun is, 0 at sunrise and 1 at sunset; outside the day it is below 0 or above 1. */
function dayFraction(hour: number): number {
  return (hour - SUNRISE) / (SUNSET - SUNRISE);
}

/** The sun's height: 0 at sunrise and sunset, 1 at noon, below 0 at night. */
function sunHeight(hour: number): number {
  return Math.sin(Math.PI * dayFraction(hour));
}

function skyColour(height: number): Rgb {
  if (height <= 0) {
    return mix(DUSK, NIGHT, Math.min(1, -height * 4));
  }
  return mix(DUSK, NOON, Math.min(1, height * 2.5));
}

export function daylightAt(hour: number): Daylight {
  const height = sunHeight(hour);
  const risen = Math.max(0, height);
  const across = Math.cos(Math.PI * Math.min(1, Math.max(0, dayFraction(hour))));
  const down = Math.max(risen, 0.08);
  const length = Math.hypot(across, down, 0.45);
  return {
    direction: { x: -across / length, y: -down / length, z: 0.45 / length },
    sunColor: mix([1, 0.55, 0.3], [1, 0.96, 0.88], Math.min(1, risen * 2)),
    sunIntensity: 0.45 * Math.min(1, risen * 1.6),
    sky: 0.3 + 0.7 * risen,
    background: skyColour(height),
    bake: 0.18 + 0.82 * Math.min(1, risen * 1.8),
  };
}

/** An hour as a clock reads it, such as 07:45. */
export function clock(hour: number): string {
  const minutes = Math.round(hour * 60);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
}
