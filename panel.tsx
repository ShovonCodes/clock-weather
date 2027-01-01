import type { PanelIntegrations, PanelProps, PanelStore, PanelSummaryPart } from "@infinitary/contracts";
import { useEffect, useRef, useState } from "react";
import { Dial, Ring } from "./dial";
import { type Missing, keepWeatherCurrent } from "./open-meteo";
import { type AirQuality, type Conditions, type Weather, atNow } from "./reading";
import {
  RAIN_WORTH_SAYING,
  airBandOf,
  asAir,
  asWeather,
  dayOf,
  degrees,
  fetchedOf,
  rainChanceOf,
  roundDegrees,
  shareOfDay,
  skyOf,
} from "./weather";
import styles from "./panel.css";

const MINUTE_MS = 60_000;
const LONGEST_TICK_MS = 10_000;

function minuteNow(): number {
  return Math.floor(Date.now() / MINUTE_MS);
}

function useMinute(): number {
  const [minute, setMinute] = useState(minuteNow);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setMinute(minuteNow());
      timer = setTimeout(tick, Math.min(MINUTE_MS - (Date.now() % MINUTE_MS) + 50, LONGEST_TICK_MS));
    };
    tick();
    return () => clearTimeout(timer);
  }, []);
  return minute * MINUTE_MS;
}

function useStored<T>(store: PanelStore, key: string, shape: (value: unknown) => T): T {
  const [value, setValue] = useState(() => shape(undefined));
  useEffect(() => {
    const read = () => void store.get(key).then((stored) => setValue(shape(stored)));
    read();
    return store.subscribe(read);
  }, [store, key, shape]);
  return value;
}

function useWeatherReads(store: PanelStore, integrations: PanelIntegrations, now: number): Missing | null {
  const [missing, setMissing] = useState<Missing | null>(null);
  const reading = useRef(false);
  useEffect(() => {
    if (reading.current) return;
    reading.current = true;
    keepWeatherCurrent(store, integrations)
      .catch((): Missing => "answer")
      .then(setMissing)
      .finally(() => {
        reading.current = false;
      });
  }, [store, integrations, now]);
  return missing;
}

function summaryOf(conditions: Conditions | null, air: AirQuality | null): PanelSummaryPart[] | null {
  if (!conditions) return null;
  const sky = skyOf(conditions.code);
  const temperature = degrees(conditions.temperature);
  const parts: PanelSummaryPart[] = [{ text: sky ? `${temperature} ${sky.toLowerCase()}` : temperature }];
  if (air) parts.push({ text: `AQI ${air.aqi}` });
  return parts;
}

function Degrees({ celsius }: { celsius: number }) {
  const rounded = roundDegrees(celsius);
  return (
    <span className="number">
      {rounded < 0 && <span className="minus">{"−"}</span>}
      {Math.abs(rounded)}
      <span className="degree">°</span>
    </span>
  );
}

type Today = Weather["days"][number];

function temperatureWords(conditions: Conditions, today?: Today): string {
  const now = `Now ${degrees(conditions.temperature)}, feels like ${degrees(conditions.feelsLike)}`;
  return today ? `${now}, today ${degrees(today.low)} to ${degrees(today.high)}` : now;
}

function TemperatureDial({ conditions, today }: { conditions: Conditions; today?: Today }) {
  const says = temperatureWords(conditions, today);
  return (
    <div className="temperature" data-tone="ok" role="img" aria-label={says} title={says}>
      <div className="face">
        <Ring size={64} ticks={45} tickLength={6} percent={today ? shareOfDay(conditions.temperature, today) : 0} />
        <span className="figure">
          <Degrees celsius={conditions.temperature} />
        </span>
      </div>
      <div className="range">
        <span>{today && <Degrees celsius={today.low} />}</span>
        <span>
          Feels <Degrees celsius={conditions.feelsLike} />
        </span>
        <span>{today && <Degrees celsius={today.high} />}</span>
      </div>
    </div>
  );
}

function AirDial({ air }: { air: AirQuality }) {
  const band = airBandOf(air.aqi);
  const says = `Air quality index ${air.aqi}, ${band.words}, PM2.5 ${Math.round(air.pm25)} µg/m³`;
  return (
    <Dial label="AQI" percent={air.aqi / 3} tone={band.tone} says={says}>
      {air.aqi}
    </Dial>
  );
}

function AirWords({ air }: { air: AirQuality }) {
  const { words, tone } = airBandOf(air.aqi);
  return (
    <span className="air" data-tone={tone}>
      {words.endsWith("for some") ? words : `${words} air`}
    </span>
  );
}

type WeatherNowProps = { weather: Weather; conditions: Conditions; air: AirQuality | null; now: number };

function WeatherNow({ weather, conditions, air, now }: WeatherNowProps) {
  const rain = rainChanceOf(weather.rain, now);
  const humidity = Math.round(conditions.humidity);

  return (
    <section aria-label={`Weather in ${weather.place}`}>
      <div className="reading">
        <div className="column">
          <div className="top">
            <span className="place" title={weather.place}>
              {weather.place}
            </span>
            {rain !== undefined && rain >= RAIN_WORTH_SAYING && (
              <span className="rain">
                Rain <span className="number">{rain}%</span>
              </span>
            )}
          </div>
          <TemperatureDial conditions={conditions} today={dayOf(weather.days, now)} />
        </div>
        <div className="column">
          <span className="sky">{skyOf(conditions.code)}</span>
          {air && <AirWords air={air} />}
          <div className="dials">
            <Dial label="Humidity" percent={humidity} says={`Humidity ${humidity}%`}>
              {humidity}
            </Dial>
            {air && <AirDial air={air} />}
          </div>
        </div>
      </div>
      <div className="fetched">{fetchedOf(weather.at, now)}</div>
    </section>
  );
}

function Setup() {
  return (
    <section className="setup" aria-label="Set up the weather">
      <p>Connect Open-Meteo to see the weather. It is free and needs no key, only Node.js 22 or later.</p>
      <ol>
        <li>Open Settings, then Integrations, and add an MCP server.</li>
        <li>
          Name it <code>open-meteo</code>, exactly as written.
        </li>
        <li>
          In Runs, enter <code>npx -y -p open-meteo-mcp-server open-meteo-mcp-server</code>
        </li>
        <li>Press Connect. Within a minute this panel raises a card: choose Always allow on it and on the two after it.</li>
      </ol>
    </section>
  );
}

const MISSING_WORDS: Record<Exclude<Missing, "connection">, string> = {
  permission:
    "Waiting for you to allow Open-Meteo's reads. Choose Always allow on each card: three come in all, up to a minute apart. If none is showing, allow the reads in Settings, Integrations, open-meteo.",
  place: "No city was found for your time zone, so there is no place to show the weather for.",
  answer: "The weather could not be read. The panel tries again every minute.",
};

export default function Panel({ store, integrations, rail }: PanelProps) {
  const now = useMinute();
  const missing = useWeatherReads(store, integrations, now);
  const weather = useStored(store, "weather", asWeather);
  const air = useStored(store, "air", asAir);
  const conditions = atNow(weather, now);
  const airNow = atNow(air, now);

  useEffect(() => {
    rail?.summarize(summaryOf(conditions, airNow));
  }, [rail, conditions, airNow]);

  return (
    <div className="clock-weather">
      <style>{styles}</style>
      {weather && conditions && <WeatherNow weather={weather} conditions={conditions} air={airNow} now={now} />}
      {!conditions && missing === "connection" && <Setup />}
      {!conditions && missing && missing !== "connection" && <p className="missing">{MISSING_WORDS[missing]}</p>}
    </div>
  );
}
