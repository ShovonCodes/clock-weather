const HOUR_MS = 60 * 60_000;
const CURRENT_FOR_MS = 30 * 60_000;
const FORECAST_FOR_MS = 12 * HOUR_MS;

export type Place = {
  name: string;
  latitude: number;
  longitude: number;
  timeZone: string;
};

export type Conditions = {
  temperature: number;
  feelsLike: number;
  humidity: number;
  code: number;
};

export type AirQuality = {
  aqi: number;
  pm25: number;
};

type Hourly<T> = T & { at: number };

type Read<T> = {
  at: number;
  place: string;
  current: T;
  hours: Hourly<T>[];
};

export type Weather = Read<Conditions> & {
  rain: Hourly<{ chance: number }>[];
  days: { at: number; high: number; low: number }[];
};

export type Air = Read<AirQuality>;

export function atNow<T>(read: Read<T> | null, now: number): T | null {
  if (!read) return null;
  const age = now - read.at;
  if (age <= CURRENT_FOR_MS) return read.current;
  if (age > FORECAST_FOR_MS) return null;
  return read.hours.find((hour) => Math.abs(hour.at - now) <= HOUR_MS / 2) ?? null;
}
