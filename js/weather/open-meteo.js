// Open-Meteo client: place search by typed name, and the weather data the mud
// model needs. Free, no API key. Data licence CC BY 4.0, so the app shows
// "Weather data by Open-Meteo.com".
//
// Two requests per refresh, so a problem with the optional soil data can never
// block the essential rain/temperature data:
//   1. daily  : rain, snow, temperatures, evapotranspiration, wind, weather code
//   2. hourly : soil moisture in the top 9 cm (averaged per day here)

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';

// Ten days of history gives the first displayed day (5 days back) a few days of
// "what fell before" to remember. Seven forecast days = today plus six ahead.
export const PAST_DAYS = 34;
export const FORECAST_DAYS = 7;

export const DAILY_VARS = [
  'weather_code', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_sum', 'rain_sum',
  'snowfall_sum', 'et0_fao_evapotranspiration', 'wind_speed_10m_max', 'sunrise', 'sunset', 'uv_index_max',
];
export const SOIL_VARS = ['soil_moisture_0_to_1cm', 'soil_moisture_1_to_3cm', 'soil_moisture_3_to_9cm'];
export const FORECAST_MODELS=['auto','ecmwf_ifs025','gfs_seamless','icon_seamless'];
const AIR_URL='https://air-quality-api.open-meteo.com/v1/air-quality';

export class WeatherError extends Error {
  // kind: 'network' (could not reach the service) | 'api' (the service said no)
  constructor(message, kind) { super(message); this.name = 'WeatherError'; this.kind = kind; }
}

const round = (n, d) => (n === null || n === undefined ? n : Math.round(n * 10 ** d) / 10 ** d);

export function buildForecastUrl({ lat, lon }, kind, {model='auto'}={}) {
  const p = new URLSearchParams({
    latitude: String(round(lat, 4)),
    longitude: String(round(lon, 4)),
    timezone: 'auto',
    past_days: String(PAST_DAYS),
    forecast_days: String(FORECAST_DAYS),
  });
  if (kind === 'soil') p.set('hourly', SOIL_VARS.join(','));
  else if (kind === 'rain') p.set('hourly', [
    'precipitation_probability','precipitation','weather_code','uv_index',
    'temperature_2m','apparent_temperature','relative_humidity_2m',
    'cloud_cover','wind_speed_10m','wind_gusts_10m','shortwave_radiation',
  ].join(','));
  else {
    p.set('daily', DAILY_VARS.join(','));
    p.set('current', 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,cloud_cover,uv_index');
  }
  if(model!=='auto'&&FORECAST_MODELS.includes(model))p.set('models',model);
  return `${FORECAST_URL}?${p}`;
}

export function buildAirQualityUrl({lat,lon}){
 return `${AIR_URL}?${new URLSearchParams({latitude:String(round(lat,4)),longitude:String(round(lon,4)),timezone:'auto',current:'us_aqi,european_aqi,pm2_5,pm10'})}`;
}
export function parseAirQuality(json){
 const c=json?.current||{},pick=(...keys)=>{for(const key of keys)if(Number.isFinite(c[key]))return c[key];return null;};
 const result={usAqi:pick('us_aqi'),europeanAqi:pick('european_aqi'),pm25:pick('pm2_5'),pm10:pick('pm10')};
 return Object.values(result).some(Number.isFinite)?result:null;
}

export function buildGeocodeUrl(query, { count = 8, language = 'en' } = {}) {
  return `${GEOCODE_URL}?${new URLSearchParams({ name: query.trim(), count: String(count), language, format: 'json' })}`;
}

async function getJson(url, { fetchImpl = globalThis.fetch, timeoutMs = 15000 } = {}) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  let res;
  try {
    res = await fetchImpl(url, ctrl ? { signal: ctrl.signal } : undefined);
  } catch (err) {
    throw new WeatherError(err?.name === 'AbortError' ? 'The weather service took too long to answer.' : 'Could not reach the weather service.', 'network');
  } finally { if (timer) clearTimeout(timer); }

  let body = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) {
    throw new WeatherError(body?.reason ? `Weather service: ${body.reason}` : `The weather service returned an error (${res.status}).`, 'api');
  }
  return body;
}

// Typed place search -> [{label, name, lat, lon, elevation_m, timezone}]
export async function searchPlaces(query, opts = {}) {
  const q = String(query ?? '').trim();
  if (q.length < 2) return [];
  const json = await getJson(buildGeocodeUrl(q, opts), opts);
  return (json?.results ?? []).map((r) => {
    const region = [r.admin1, r.country].filter((x) => x && x !== r.name);
    return {
      name: r.name,
      label: [r.name, ...region].join(', '),
      lat: r.latitude,
      lon: r.longitude,
      elevation_m: typeof r.elevation === 'number' ? r.elevation : null, // meters
      timezone: r.timezone ?? null,
    };
  });
}

// ---- parsing ------------------------------------------------------------------

export function parseDaily(json) {
  const d = json?.daily;
  if (!d?.time?.length) throw new WeatherError('The weather service sent no daily data for this place.', 'api');
  const at = (key, i) => (Array.isArray(d[key]) ? d[key][i] ?? null : null);
  return d.time.map((date, i) => ({
    date,
    weather_code: at('weather_code', i),
    uvMax: at('uv_index_max', i),
    tmax: at('temperature_2m_max', i),
    tmin: at('temperature_2m_min', i),
    precip: at('precipitation_sum', i),
    rain: at('rain_sum', i),
    snowfall_cm: at('snowfall_sum', i),
    et0: at('et0_fao_evapotranspiration', i),
    wind_max: at('wind_speed_10m_max', i),
    sunrise: at('sunrise', i), sunset: at('sunset', i),
  }));
}


// Hourly rain timing uses the same Open-Meteo response as the daily forecast.
// Timestamps are local to the requested location (timezone=auto).
export function parseHourly(json) {
  const data = json?.hourly;
  return Array.isArray(data?.time) ? data.time.map((time,i)=>({
    time, probability: typeof data.precipitation_probability?.[i] === 'number' ? data.precipitation_probability[i] : null,
    precipitation: typeof data.precipitation?.[i] === 'number' ? data.precipitation[i] : null,
    weather_code: data.weather_code?.[i] ?? null,
    uv_index: Number.isFinite(data.uv_index?.[i]) ? data.uv_index[i] : null,
    temperature: Number.isFinite(data.temperature_2m?.[i]) ? data.temperature_2m[i] : null,
    apparent_temperature: Number.isFinite(data.apparent_temperature?.[i]) ? data.apparent_temperature[i] : null,
    humidity: Number.isFinite(data.relative_humidity_2m?.[i]) ? data.relative_humidity_2m[i] : null,
    cloud_cover: Number.isFinite(data.cloud_cover?.[i]) ? data.cloud_cover[i] : null,
    wind_speed: Number.isFinite(data.wind_speed_10m?.[i]) ? data.wind_speed_10m[i] : null,
    wind_gusts: Number.isFinite(data.wind_gusts_10m?.[i]) ? data.wind_gusts_10m[i] : null,
    solar_radiation: Number.isFinite(data.shortwave_radiation?.[i]) ? data.shortwave_radiation[i] : null,
  })) : [];
}

// date -> mean soil moisture (m3/m3) across the three top layers and all hours.
export function parseSoil(json) {
  const h = json?.hourly;
  const out = new Map();
  if (!h?.time?.length) return out;
  const sums = new Map();
  h.time.forEach((t, i) => {
    const date = String(t).slice(0, 10);
    for (const key of SOIL_VARS) {
      const v = h[key]?.[i];
      if (typeof v === 'number' && Number.isFinite(v)) {
        const s = sums.get(date) ?? { total: 0, n: 0 };
        s.total += v; s.n += 1; sums.set(date, s);
      }
    }
  });
  for (const [date, s] of sums) out.set(date, s.n ? s.total / s.n : null);
  return out;
}

export async function fetchRainHours(place, opts = {}) {
 return parseHourly(await getJson(buildForecastUrl(place, 'rain',{model:opts.model||'auto'}), opts));
}

// Fetch everything for a place. Soil data is optional.
export async function fetchWeather({ lat, lon }, opts = {}) {
  const model=opts.model||'auto';
  const [dailyRes, soilRes] = await Promise.allSettled([
    getJson(buildForecastUrl({ lat, lon }, 'daily',{model}), opts),
    getJson(buildForecastUrl({ lat, lon }, 'soil',{model}), opts),
  ]);
  if (dailyRes.status === 'rejected') throw dailyRes.reason;

  const days = parseDaily(dailyRes.value);
  const soil = soilRes.status === 'fulfilled' ? parseSoil(soilRes.value) : new Map();
  const airQuality=await getJson(buildAirQualityUrl({lat,lon}),{...opts,timeoutMs:5000}).then(parseAirQuality).catch(()=>null);
  for (const day of days) day.soil_moisture = soil.get(day.date) ?? null;

  return {
    timezone: dailyRes.value.timezone ?? null,
    elevation_m: typeof dailyRes.value.elevation === 'number' ? dailyRes.value.elevation : null,
    soilAvailable: days.some((d) => d.soil_moisture !== null),
    current: dailyRes.value.current ?? null,
    airQuality,model,
    hourly: parseHourly(dailyRes.value),
    days,
    fetchedAt: new Date().toISOString(),
  };
}

// "Today" as a YYYY-MM-DD string in the place's own timezone.
export function todayInTimezone(timezone, now = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

// Only the configured weather location and requested calendar dates are sent.
// Nothing from the content of the encrypted journal is included in the request.
export async function fetchDreamNightHours(place,startDate,endDate,{historical=false,...opts}={}) {
  const url=historical?'https://archive-api.open-meteo.com/v1/archive':FORECAST_URL;
  const params=new URLSearchParams({
    latitude:String(round(place.lat,4)),longitude:String(round(place.lon,4)),
    timezone:place.timezone||'auto',timeformat:'unixtime',start_date:startDate,end_date:endDate,
    hourly:'temperature_2m,relative_humidity_2m,precipitation,weather_code,cloud_cover,wind_speed_10m',
  });
  return getJson(url+'?'+params,{timeoutMs:8000,...opts});
}
