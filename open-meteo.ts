import type { PanelIntegrationAnswer, PanelIntegrations, PanelStore } from "@infinitary/contracts";
import type { Air, Place, Weather } from "./reading";
import { asAir, asWeather } from "./weather";

const HOUR_MS = 60 * 60_000;
// The server answers a repeated forecast from its own cache for 15 minutes.
const REFRESH_MS = 15 * 60_000;

// Browsers still name these time zones by the city's old name, which Open-Meteo's search does not match.
const RENAMED_CITIES: Record<string, string> = {
  Calcutta: "Kolkata",
  Katmandu: "Kathmandu",
  Kiev: "Kyiv",
  Rangoon: "Yangon",
  Saigon: "Ho Chi Minh City",
};

export type Missing = "connection" | "permission" | "place" | "answer";

type Connection = { actions?: { name: string; rule: string }[] };

type Found = { name: string; latitude: number; longitude: number; timezone?: string };

type Forecast = {
  current?: {
    temperature_2m: number | null;
    apparent_temperature: number | null;
    relative_humidity_2m: number | null;
    weather_code: number | null;
  };
  hourly: {
    time: number[];
    temperature_2m: (number | null)[];
    apparent_temperature: (number | null)[];
    relative_humidity_2m: (number | null)[];
    weather_code: (number | null)[];
    precipitation_probability: (number | null)[];
  };
  daily: {
    time: number[];
    temperature_2m_max: (number | null)[];
    temperature_2m_min: (number | null)[];
  };
};

type AirAnswer = {
  current?: { us_aqi: number | null; pm2_5: number | null };
  hourly: { time: number[]; us_aqi: (number | null)[]; pm2_5: (number | null)[] };
};

/** Reads what is due into the store, and answers what kept the weather from being read. */
export async function keepWeatherCurrent(
  store: PanelStore,
  integrations: PanelIntegrations,
): Promise<Missing | null> {
  const [connection] = (await integrations.list()) as Connection[];
  if (!connection) return "connection";
  const unread = connection.actions?.some(({ name, rule }) => name !== "air_quality" && rule === "ask")
    ? "permission"
    : "answer";

  let place: Place | null;
  try {
    place = await placeOf(store, integrations);
  } catch {
    return unread;
  }
  if (!place) return "place";

  const [weather] = await Promise.allSettled([
    refreshWeather(store, integrations, place),
    refreshAir(store, integrations, place),
  ]);
  return weather.status === "rejected" ? unread : null;
}

async function refreshWeather(store: PanelStore, integrations: PanelIntegrations, place: Place): Promise<void> {
  if (isDue(asWeather(await store.get("weather")), place)) {
    await store.set("weather", await weatherAt(integrations, place));
  }
}

async function refreshAir(store: PanelStore, integrations: PanelIntegrations, place: Place): Promise<void> {
  if (isDue(asAir(await store.get("air")), place)) {
    await store.set("air", await airAt(integrations, place));
  }
}

function isDue(read: Weather | Air | null, place: Place): boolean {
  return !read || read.place !== place.name || Date.now() - read.at >= REFRESH_MS;
}

async function placeOf(store: PanelStore, integrations: PanelIntegrations): Promise<Place | null> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const kept = (await store.get("place")) as Place | undefined;
  if (kept?.timeZone === timeZone) return kept;

  const city = timeZone.includes("/") ? timeZone.split("/").pop()?.replaceAll("_", " ") : undefined;
  if (!city) return null;
  const { results = [] } = answerOf<{ results?: Found[] }>(
    await integrations.call("open-meteo", "geocoding", { name: RENAMED_CITIES[city] ?? city, count: 10, language: "en" }),
  );
  const found = results.find((result) => result.timezone && localName(result.timezone) === timeZone);
  if (!found) return null;

  const place: Place = { name: found.name, latitude: found.latitude, longitude: found.longitude, timeZone };
  await store.set("place", place);
  return place;
}

// Open-Meteo says Asia/Kolkata where a browser says Asia/Calcutta.
function localName(timeZone: string): string {
  return Intl.DateTimeFormat("en-US", { timeZone }).resolvedOptions().timeZone;
}

async function weatherAt(integrations: PanelIntegrations, place: Place): Promise<Weather> {
  const { current, hourly, daily } = answerOf<Forecast>(
    await integrations.call("open-meteo", "weather_forecast", {
      latitude: place.latitude,
      longitude: place.longitude,
      current: ["temperature_2m", "apparent_temperature", "relative_humidity_2m", "weather_code"],
      hourly: [
        "temperature_2m",
        "apparent_temperature",
        "relative_humidity_2m",
        "weather_code",
        "precipitation_probability",
      ],
      daily: ["temperature_2m_max", "temperature_2m_min"],
      timezone: "auto",
      timeformat: "unixtime",
      forecast_days: 2,
    }),
  );
  const conditions = {
    temperature: current?.temperature_2m,
    feelsLike: current?.apparent_temperature,
    humidity: current?.relative_humidity_2m,
    code: current?.weather_code,
  };
  if (!allKnown(conditions)) throw new Error("Open-Meteo sent no current weather");

  const at = Date.now();
  const coming = comingHours(hourly.time, at);
  return {
    at,
    place: place.name,
    current: conditions,
    hours: coming.flatMap((hour) => {
      const forecast = {
        temperature: hourly.temperature_2m[hour],
        feelsLike: hourly.apparent_temperature[hour],
        humidity: hourly.relative_humidity_2m[hour],
        code: hourly.weather_code[hour],
      };
      return allKnown(forecast) ? [{ at: hourly.time[hour] * 1000, ...forecast }] : [];
    }),
    rain: coming.flatMap((hour) => {
      const chance = hourly.precipitation_probability[hour];
      return chance == null ? [] : [{ at: hourly.time[hour] * 1000, chance }];
    }),
    days: daily.time.flatMap((time, day) => {
      const range = { high: daily.temperature_2m_max[day], low: daily.temperature_2m_min[day] };
      return allKnown(range) ? [{ at: time * 1000, ...range }] : [];
    }),
  };
}

async function airAt(integrations: PanelIntegrations, place: Place): Promise<Air> {
  const { current, hourly } = answerOf<AirAnswer>(
    await integrations.call("open-meteo", "air_quality", {
      latitude: place.latitude,
      longitude: place.longitude,
      current: ["us_aqi", "pm2_5"],
      hourly: ["us_aqi", "pm2_5"],
      timeformat: "unixtime",
      forecast_days: 2,
    }),
  );
  const air = { aqi: current?.us_aqi, pm25: current?.pm2_5 };
  if (!allKnown(air)) throw new Error("Open-Meteo sent no air quality");

  const at = Date.now();
  return {
    at,
    place: place.name,
    current: air,
    hours: comingHours(hourly.time, at).flatMap((hour) => {
      const forecast = { aqi: hourly.us_aqi[hour], pm25: hourly.pm2_5[hour] };
      return allKnown(forecast) ? [{ at: hourly.time[hour] * 1000, ...forecast }] : [];
    }),
  };
}

function comingHours(times: number[], now: number): number[] {
  return times.flatMap((time, hour) => (time * 1000 > now - HOUR_MS && time * 1000 < now + 25 * HOUR_MS ? [hour] : []));
}

function allKnown<T extends Record<string, number | null | undefined>>(values: T): values is T & Record<keyof T, number> {
  return Object.values(values).every((value) => typeof value === "number" && Number.isFinite(value));
}

// The app wraps the server's JSON in lines of its own, which hold no braces.
function answerOf<T>({ text, refused }: PanelIntegrationAnswer): T {
  if (refused) throw new Error(text);
  return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as T;
}
