import type { Air, Weather } from "./reading";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const RAIN_WORTH_SAYING = 20;

const SKIES: Record<number, string> = {
  0: "Clear",
  1: "Mostly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Freezing fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Heavy drizzle",
  56: "Freezing drizzle",
  57: "Freezing drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  66: "Freezing rain",
  67: "Freezing rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Light showers",
  81: "Showers",
  82: "Heavy showers",
  85: "Snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm and hail",
  99: "Thunderstorm and hail",
};

export type AirBand = { words: string; tone: "ok" | "warn" | "danger" };

export function skyOf(code: number): string | undefined {
  return SKIES[code];
}

export function roundDegrees(celsius: number): number {
  return Math.round(celsius) || 0;
}

export function degrees(celsius: number): string {
  const rounded = roundDegrees(celsius);
  return `${rounded < 0 ? "\u2212" : ""}${Math.abs(rounded)}°`;
}

export function airBandOf(aqi: number): AirBand {
  if (aqi <= 50) return { words: "Good", tone: "ok" };
  if (aqi <= 100) return { words: "Moderate", tone: "warn" };
  if (aqi <= 150) return { words: "Unhealthy for some", tone: "warn" };
  if (aqi <= 200) return { words: "Unhealthy", tone: "danger" };
  if (aqi <= 300) return { words: "Very unhealthy", tone: "danger" };
  return { words: "Hazardous", tone: "danger" };
}

export function rainChanceOf(rain: Weather["rain"], now: number): number | undefined {
  const coming = rain.filter((hour) => hour.at > now - HOUR_MS && hour.at < now + 12 * HOUR_MS);
  return coming.length > 0 ? Math.max(...coming.map((hour) => hour.chance)) : undefined;
}

export function dayOf(days: Weather["days"], now: number): Weather["days"][number] | undefined {
  return days.filter((day) => day.at <= now).pop();
}

const AGO = new Intl.RelativeTimeFormat("en-US", { numeric: "always", style: "narrow" });

export function fetchedOf(at: number, now: number): string {
  const elapsed = Math.max(0, now - at);
  const ago =
    elapsed < MINUTE_MS
      ? "just now"
      : elapsed < HOUR_MS
        ? AGO.format(-Math.floor(elapsed / MINUTE_MS), "minute")
        : elapsed < DAY_MS
          ? AGO.format(-Math.floor(elapsed / HOUR_MS), "hour")
          : AGO.format(-Math.floor(elapsed / DAY_MS), "day");
  const clock = new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${ago} (${clock})`;
}

export function asWeather(value: unknown): Weather | null {
  const weather = value as Weather | null | undefined;
  const shaped = typeof weather?.current?.temperature === "number" && isRead(weather);
  return shaped && Array.isArray(weather.rain) && Array.isArray(weather.days) ? weather : null;
}

export function asAir(value: unknown): Air | null {
  const air = value as Air | null | undefined;
  return typeof air?.current?.aqi === "number" && isRead(air) ? air : null;
}

function isRead(value: Weather | Air): boolean {
  return typeof value.at === "number" && typeof value.place === "string" && Array.isArray(value.hours);
}
