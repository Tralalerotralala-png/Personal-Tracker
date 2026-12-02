// The Mud tab: today's answer first, then five observed days, today, and five
// forecast days, each with a mud score and a one-line reason.
import { h, replace, openSheet } from './dom.js';
import {dayHourlyPlaceholder, localHourKey} from './day-hourly.js';
import { buildDayClockSlots, createClockRibbon, createInteractiveWeatherClock } from './weather-clock.js';
import { t, language } from './language.js';
import { isNightAtLocation, moonPhaseSvg } from '../weather/moon-phase.js';
import { upcomingSkyEvents, skyEventOnDate, skyEventIconSvg, skyEventInformation, loadCalculatedSkyEvents, mergeSkyAndZodiacEvents, eventIconKind, eventLocalTime } from '../weather/sky-events.js';
import { skyLighting, dateKeyAt } from '../weather/environment.js';
import { uvMeter, dayShort, dayLong, dayMonth, mudClass, mudBar, mudChip, summarySentence, localizedMudWhy, localizedWeather, localizedMudLabel } from './mud-format-v2.js';
import { glyphSvg, weatherGlyph, weatherIconSvg } from './pixel-icon.js';
import { createPlaceSearch, openPlaceSearchSheet } from './place-search.js';
import { describeModel, COMPONENTS } from '../weather/mud.js';
import { openMudSettings } from './mud-settings.js';
import { createCelestialMap } from './celestial-map.js';
import { weatherSparklineSvg } from './charts.js';

const fmt = (n) => (n === null || n === undefined ? 'no data' : n >= 10 ? String(Math.round(n)) : String(Math.round(n * 10) / 10));

const AQI_BANDS = [
  { max: 50, color: '#69b36b', en: 'Good', es: 'Buena', enTip: 'Clean air; great for outdoor activity.', esTip: 'Aire limpio; ideal para actividades al aire libre.' },
  { max: 100, color: '#e6c24a', en: 'Moderate', es: 'Moderada', enTip: 'Acceptable air; sensitive groups may notice mild effects.', esTip: 'Aire aceptable; personas sensibles pueden notar molestias leves.' },
  { max: 150, color: '#ef8b38', en: 'Sensitive', es: 'Dañina (sensibles)', enTip: 'Sensitive groups should limit prolonged outdoor effort.', esTip: 'Grupos sensibles: limita el esfuerzo prolongado al aire libre.' },
  { max: 200, color: '#e05348', en: 'Unhealthy', es: 'Mala', enTip: 'Reduce strenuous outdoor exercise.', esTip: 'Reduce el ejercicio intenso al aire libre.' },
  { max: 300, color: '#a855f7', en: 'Very unhealthy', es: 'Muy mala', enTip: 'Avoid prolonged outdoor exertion.', esTip: 'Evita el esfuerzo prolongado al aire libre.' },
  { max: Infinity, color: '#b8324f', en: 'Hazardous', es: 'Peligrosa', enTip: 'Stay indoors and keep windows closed if possible.', esTip: 'Permanece en interiores si es posible.' },
];

export function classifyAqi(aq, es = false) {
  if (!aq) return null;
  const raw = Number.isFinite(aq.usAqi) ? aq.usAqi : (Number.isFinite(aq.europeanAqi) ? aq.europeanAqi * 1.5 : null);
  if (raw === null || !Number.isFinite(raw) || raw < 0) return null;
  const score = Math.round(raw);
  const idx = AQI_BANDS.findIndex((b) => score <= b.max);
  const band = AQI_BANDS[idx >= 0 ? idx : AQI_BANDS.length - 1];
  const segments = Array.from({ length: 5 }, (_, i) => Math.max(0, Math.min(100, Math.round(((score - i * 50) / 50) * 100))));
  return { score, band: idx, label: es ? band.es : band.en, meaning: es ? band.esTip : band.enTip, color: band.color, segments };
}

function renderAqiMeter(aq, es) {
  const info = classifyAqi(aq, es);
  if (!info) return null;
  return h('div', {
    class: 'wx-aqi-meter',
    style: `--aqi-color:${info.color}`,
    role: 'group',
    'aria-label': `${es ? 'Calidad del aire' : 'Air quality'}: ${info.label}, US AQI ${info.score}. ${info.meaning}`,
  },
  h('div', { class: 'wx-aqi-head' },
    h('span', { class: 'wx-aqi-title' },
      h('i', { class: 'wx-aqi-dot', 'aria-hidden': 'true' }),
      h('strong', {}, `${es ? 'Calidad del aire' : 'Air quality'} · ${info.label}`)),
    h('span', { class: 'wx-aqi-badge' }, `US AQI ${info.score}`)),
  h('div', { class: 'aqi-bar', role: 'img', 'aria-label': `${info.score} US AQI` },
    info.segments.map((pct) => h('span', { class: 'blk' }, h('span', { class: 'blk-fill', style: `width:${pct}%` })))),
  h('p', { class: 'wx-aqi-meaning' }, info.meaning),
  h('p', { class: 'wx-aqi-details' }, `EU ${aq.europeanAqi ?? '—'} · PM2.5 ${aq.pm25 ?? '—'} · PM10 ${aq.pm10 ?? '—'} µg/m³`));
}

export function openDayDetail(row, weather) {
  const state = weather.getState();
  const model = describeModel(null, row.weights);
  const names = Object.fromEntries(model.map((m) => [m.key, m.name]));
  const g = weatherGlyph(row.raw.weather_code);
  const pct = (v) => (v === null ? 'no data' : `${Math.round(v * 100)}%`);

  const factors = COMPONENTS.map((k) => h('tr', {},
    h('th', { scope: 'row' }, names[k]),
    h('td', {}, pct(row.scores[k])),
    h('td', {}, row.contributions[k] === null ? 'skipped' : `${Math.round(row.contributions[k])} pts`)));

  const facts = [
    ['Rain and snow that day', row.raw.precip === null ? 'no data' : `${fmt(row.raw.precip)} mm`],
    ['Rain over the last 3 days', `${fmt(row.raw.rain3)} mm`],
    ['Water still in play (fading memory)', `${fmt(row.raw.rain_memory_mm)} mm`],
    ['Snowmelt that day', `${fmt(row.raw.melt_mm)} mm`],
    ['Snow still on the ground', `${fmt(row.raw.snowpack_mm)} mm of water`],
    ['Temperature', row.raw.tmax === null ? 'no data' : `${fmt(row.raw.tmin)} to ${fmt(row.raw.tmax)} C`],
    ['Evaporation', row.raw.et0 === null ? 'no data' : `${fmt(row.raw.et0)} mm`],
    ['Soil moisture, top 9 cm', row.raw.soil_moisture === null ? 'no data' : `${Math.round(row.raw.soil_moisture * 100)}% water content`],
    ['Strongest wind', row.raw.wind_max === null ? 'no data' : `${Math.round(row.raw.wind_max)} km/h`],
    ...(row.raw.hourlySummary?[
      ['Peak hourly UV', row.raw.hourlySummary.uvMax===null?'no data':fmt(row.raw.hourlySummary.uvMax)],
      ['Mean hourly humidity', row.raw.hourlySummary.humidityMean===null?'no data':`${fmt(row.raw.hourlySummary.humidityMean)}%`],
      ['Mean cloud cover', row.raw.hourlySummary.cloudMean===null?'no data':`${fmt(row.raw.hourlySummary.cloudMean)}%`],
      ['Mean hourly wind', row.raw.hourlySummary.windMean===null?'no data':`${fmt(row.raw.hourlySummary.windMean)} km/h`],
      ['Hours with rainfall', row.raw.hourlySummary.precipitationHours===null?'no data':`${row.raw.hourlySummary.precipitationHours} h`],
      ['Peak hourly rainfall', row.raw.hourlySummary.peakRain===null?'no data':`${fmt(row.raw.hourlySummary.peakRain)} mm`],
      ['Mean solar radiation', row.raw.hourlySummary.solarMean===null?'no data':`${fmt(row.raw.hourlySummary.solarMean)} W/m²`],
    ]:[]),
  ];

  const clockHost = h('div', { class: 'day-clock-host' });
  const drawClock = () => {
    if (!clockHost.isConnected) return;
    const latest = weather.getState();
    replace(clockHost, createInteractiveWeatherClock({
      hourly: latest.hourly, date: row.date, timezone: latest.place?.timezone, dayRow: row,
    }));
  };
  Promise.resolve().then(drawClock);
  if (typeof weather?.loadHourly === 'function') {
    Promise.resolve().then(() => weather.loadHourly()).then(drawClock).catch(() => {});
  }

  let sheet;
  sheet = openSheet({
    title: `${dayLong(row.date)} ${dayMonth(row.date)}`,
    body: [
      h('div', { class: 'detail-head' }, mudChip(row), h('span', { class: 'detail-wx', html: glyphSvg(g.glyph) }), h('span', {}, localizedWeather(g.text))),
      mudBar(row),
      h('p', { class: 'prose' }, `${localizedMudWhy(row.why)}.`),
      clockHost,
      dayHourlyPlaceholder(row.date,weather),
      h('p', { class: 'hint' }, row.phase === 'past' ? 'Observed: weather that already happened.' : row.phase === 'today' ? 'Today: part observed, part forecast.' : 'Forecast: expected weather, which can change.'),
      h('h3', { class: 'detail-h' }, 'How the score was built'),
      h('table', { class: 'detail-table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Factor'), h('th', {}, 'Score'), h('th', {}, 'Adds'))), h('tbody', {}, factors)),
      h('p', { class: 'hint' }, row.gate < 1
        ? `Little water about, so the total is faded to ${Math.round(row.gate * 100)}%.` : 'Enough water about, so the factors count in full.'),
      row.frozenToday ? h('p', { class: 'hint' }, 'The ground is frozen solid, so the score is cut to keep it firm.') : null,
      h('h3', { class: 'detail-h' }, 'The numbers'),
      h('dl', { class: 'facts' }, facts.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
    ],
    footer: [
      h('span', { class: 'spacer' }),
      h('button', {
        class: 'btn small', type: 'button',
        onclick: () => {
          sheet.close();
          window.dispatchEvent(new CustomEvent('tracker-calendar-open', { detail: { dateKey: row.date } }));
          location.hash = '#calendar';
        },
      }, language() === 'es' ? 'Abrir en Calendario' : 'Open in Calendar'),
    ],
  });
}

export function openHowScored({ weather, store }) {
  Promise.all([store.getSetting('mud_params'), store.getSetting('mud_weights')]).then(([params, weights]) => {
    const model = describeModel(params, weights);
    const t = { tacky: 20, muddy: 45, swamp: 70, ...(params?.thresholds ?? {}) };
    openSheet({
      title: language()==='es'?'¿Cómo se calcula el índice?':'How is this scored?',
      body: [
        h('p', { class: 'prose' }, 'Mud needs water in the ground and not enough drying to get rid of it. Each day gets four scores from 0 to 100%, combined using the weights below.'),
        h('ul', { class: 'how' }, model.map((m) => h('li', {}, h('b', {}, `${m.name}, ${m.weight}`), h('span', {}, m.text)))),
        h('p', { class: 'prose' }, 'When there is almost no water about, the total fades towards zero, so a cold, dull, dry week does not count as muddy. Ground frozen solid scores low because it stays firm.'),
        h('p', { class: 'prose' }, `Labels: Dry below ${t.tacky}, Tacky ${t.tacky} to ${t.muddy - 1}, Muddy ${t.muddy} to ${t.swamp - 1}, Swamp ${t.swamp} and above.`),
        h('p', { class: 'hint' }, 'Days before today come from observed and analysed weather, days after from the forecast.'),
        h('button', { class: 'btn desktop-only', type: 'button', onclick: () => openMudSettings({ store, weather }) }, language()==='es'?'Ajustar el modelo':'Tune the model'),
      ],
    });
  });
}

export function createMudView({ store, weather }) {
  const el = h('div', { class: 'view mud-view' });
  let weatherTab='forecast', skyMap=null, skyPlaceKey='', pendingDay=null;
  let destroyed=false;
  const onDayRequest=event=>{
    const date=event.detail?.date;
    if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return;
    pendingDay=date;
    weatherTab='forecast';
    if(!el.hidden){render(weather.getState());openPendingDay();}
  };
  const openPendingDay=()=>{
    if(!pendingDay||el.hidden)return;
    const row=weather.getState().rows.find(r=>r.date===pendingDay);
    if(!row)return;
    pendingDay=null;
    openDayDetail(row,weather);
  };
  window.addEventListener('tracker-weather-open-day',onDayRequest);
  function tabBar(){return h('div',{class:'hub-tabs weather-tabs'},...[["forecast",language()==='es'?'Pronóstico':'Forecast'],['sky',language()==='es'?'Mapa celeste':'Celestial map']].map(([id,label])=>h('button',{class:'btn small '+(weatherTab===id?'primary':''),type:'button',onclick:()=>{weatherTab=id;render(weather.getState());}},label)));}

  function placeHeader(state) {
    const p = state.place;
    return h('div', { class: 'mud-head' },
      h('div', {},
        h('h2', {}, p ? p.name : 'Mud forecast'),
        p ? h('p', { class: 'hint' }, [
          p.elevation_m !== null && p.elevation_m !== undefined ? `${Math.round(p.elevation_m)} m above sea level` : null,
          state.fetchedAt ? `${p.elevation_m !== null && p.elevation_m !== undefined ? ', ' : ''}updated ${new Date(state.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : null,
        ]) : null),
      p ? h('div', { class: 'inline-actions' },
        h('button', { class: 'btn small', type: 'button', onclick: () => openPlaceSearchSheet({ weather, current: p }) }, 'Change place'),
        h('button', { class: 'btn small', type: 'button', onclick: () => weather.refresh({ force: true }) }, 'Refresh')) : null);
  }

  function banner(state) {
    if (state.status === 'stale' || (state.status === 'error' && state.rows.length)) {
      return h('p', { class: 'banner warn', role: 'status' }, `Showing saved forecast data. ${state.error ?? ''}`.trim());
    }
    return null;
  }

  function row(r) {
    const g = weatherGlyph(r.raw.weather_code);
    return h('button', {
      class: `mud-row ${r.phase} ${mudClass(r.label)}`, type: 'button', onclick: () => openDayDetail(r, weather),
      'aria-label': `${r.phase === 'today' ? 'Today' : dayLong(r.date)} ${dayMonth(r.date)}: ${r.label}, ${r.index} out of 100. ${r.why}. Tap for details.`,
    },
    h('span', { class: 'mud-date' }, h('b', {}, r.phase === 'today' ? 'Today' : dayShort(r.date)), h('span', {}, dayMonth(r.date))),
    h('span', { class: 'mud-icon', title: g.text, html: glyphSvg(g.glyph) }),
    h('span', { class: 'mud-label' }, h('b', {}, localizedMudLabel(r.label)), ` ${r.index}`),
    h('span', { class: 'mud-rain' }, r.raw.precip === null ? '-' : `${fmt(r.raw.precip)} mm`),
    mudBar(r),
    h('span', { class: 'mud-why' }, localizedMudWhy(r.why)));
  }

  // Current conditions share the existing forecast request and offline cache.
  function weatherPanel(state, today, future) {
    if (!today) return null;
    const current = state.current;
    const raw = today.raw;
    const code = current?.weather_code ?? raw.weather_code;
    const g = weatherGlyph(code);
    const activeSky=skyLighting(state,{},new Date());
    const event=skyEventOnDate(dateKeyAt(new Date(),state.place?.timezone),state.place?.timezone);
    const kind = g.glyph === 'storm' ? 'storm' : g.glyph === 'rain' ? 'rain' : g.glyph === 'snow' ? 'snow' : g.glyph === 'sun' ? 'sun' : 'cloud';
    const temp = current?.temperature_2m;
    const number = (value, unit = '') => typeof value === 'number' ? `${Math.round(value)}${unit}` : '—';
    const stat = (label, value) => h('div', { class: 'wx-stat' }, h('span', { class: 'wx-stat-label' }, label), h('strong', {}, value));
    const days = [today, ...future].slice(0, 7);
    return h('section', { class: 'wx-panel', 'aria-label': 'Weather conditions and seven day outlook' },
      h('div', { class: 'wx-heading' }, h('h3', {}, t('Weather')), h('span', { class: 'hint' }, current ? 'Current conditions' : 'Daily forecast')),
      h('div', { class: 'wx-hero' },
        h('div', { class: `wx-scene wx-${kind}`, 'aria-hidden': 'true' },
          h('span', { class: 'wx-scene-glyph', html: weatherIconSvg(code, { night: activeSky.night }) }),
          h('span', { class: 'wx-particles' }, Array.from({length: 8}, (_, i) => h('i', { class: 'wx-particle', style: `--i:${i}` })))),
        h('div', { class: 'wx-main' },
          h('strong', { class: 'wx-temperature' }, typeof temp === 'number' ? `${Math.round(temp)}°C` : `${number(raw.tmax, '°')} / ${number(raw.tmin, '°')}C`),
          h('span', { class: 'wx-condition' }, localizedWeather(g.text)),
          h('span', { class: 'hint' }, `${t('High')} ${number(raw.tmax, '°')} · ${t('Low')} ${number(raw.tmin, '°')}`))),
      event?h('button',{class:'wx-event-banner',type:'button',title:'About this sky event; local visibility may vary',
        onclick:()=>{
          const info=skyEventInformation(event,language());
          openSheet({title:language()==='es'?event.es:event.en,
            body:h('div',{class:'sky-explanation'},
              h('h3',{},language()==='es'?'Qué ocurre':'What is happening'),h('p',{},info.what),
              h('h3',{},language()==='es'?'Qué podría significar':'What it might mean'),h('p',{},info.meaning))});
        }},
        h('span',{class:'wx-event-symbol',html:skyEventIconSvg(event.kind)}),
        h('span',{},(language()==='es'?event.es:event.en)+' · '+(language()==='es'?'Visibilidad local sin confirmar':'Local visibility unverified'))):null,
      h('div', { class: 'wx-stats' },
        stat('Feels like', number(current?.apparent_temperature, '°C')),
        stat('Humidity', number(current?.relative_humidity_2m, '%')),
        stat('Wind', number(current?.wind_speed_10m ?? raw.wind_max, ' km/h')),
        stat('Rain today', raw.precip === null ? '—' : `${fmt(raw.precip)} mm`)),
      renderAqiMeter(state.airQuality, language()==='es'),
      uvMeter(current?.uv_index, { stale: state.status === 'stale' }),
      h('p', { class:'wx-confidence', role:'note' },
        h('strong', {}, language()==='es'?'Confianza de la estimación: ':'Estimate confidence: ',
          state.status==='stale'||[raw.precip,raw.tmax,raw.tmin,raw.wind_max].filter(Number.isFinite).length<3
            ? (language()==='es'?'Limitada':'Limited'):(language()==='es'?'Moderada':'Moderate')),
        language()==='es'
          ? ' · El estado del suelo es un cálculo meteorológico, no una medición directa. La calificación indica los datos disponibles, no una precisión comprobada.'
          : ' · Ground conditions are modeled from weather, not measured with a sensor. The rating reflects available inputs, not a verified accuracy percentage.'),
      h('h4', { class: 'wx-outlook-title' }, language()==='es'?'Clima y suelo — próximos siete días':'Weather and ground — next seven days'),
      h('div', { class: 'wx-outlook wx-unified', tabindex:0,
        'aria-label':language()==='es'?'Pronóstico de siete días; desplázate horizontalmente para ver los demás días':'Seven-day forecast; scroll horizontally to explore all days' }, days.map((d) => {
        const icon = weatherGlyph(d.raw.weather_code);
        const nowKey = localHourKey(new Date(), state.place?.timezone);
        const nowHour = d.phase === 'today' && nowKey.slice(0, 10) === d.date ? Number(nowKey.slice(11, 13)) : null;
        const slots = buildDayClockSlots(state.hourly, d.date, { dayRow: d, lens: 'weather' });
        return h('button', { class: 'wx-day wx-unified-day', type: 'button', onclick: () => openDayDetail(d, weather), title: 'View weather and ground details' },
          h('span', { class: 'wx-unified-date' }, d.phase === 'today' ? 'Today' : dayShort(d.date)),
          h('span', { class: 'wx-day-icon', html: weatherIconSvg(d.raw.weather_code, { night: d.phase === 'today' && isNightAtLocation(current) }) }),
          h('strong', {}, `${number(d.raw.tmax, '°')} / ${number(d.raw.tmin, '°')}`),
          h('span', { class: 'hint' }, d.raw.precip === null ? '—' : `${fmt(d.raw.precip)} mm`),
          h('span', { class: `wx-ground-label ${mudClass(d.label)}` }, `${localizedMudLabel(d.label)} ${d.index}/100`),
          mudBar(d),
          uvMeter(d.raw.uvMax, { peak: true }),
          slots.length ? createClockRibbon(slots, { currentHour: nowHour, compact: true }) : null);
      })),
      days.length >= 2 ? h('div', { class: 'tracker-chart-card wx-sparkline-card' },
        h('div', { class: 'tracker-chart-head' },
          h('h4', {}, language() === 'es' ? 'Tendencia de 7 días (máx./mín. y lluvia)' : '7-day temperature & rain trend'),
          h('div', { class: 'tracker-chart-legend' },
            h('span', { class: 'tracker-legend-item' }, h('i', { class: 'tracker-legend-dot', style: 'background:var(--warn)' }), language() === 'es' ? 'Máx.' : 'High'),
            h('span', { class: 'tracker-legend-item' }, h('i', { class: 'tracker-legend-dot', style: 'background:var(--accent)' }), language() === 'es' ? 'Mín. / Lluvia' : 'Low / Rain'))),
        h('div', { html: weatherSparklineSvg(days, { labelFn: (d) => d.phase === 'today' ? (language() === 'es' ? 'Hoy' : 'Today') : dayShort(d.date) }) })) : null);

  }

  let historyDays = 7;
  let historyExpanded = false;
  function hourlyRain(state) {
    const hours = state.hourly || [];
    if (!hours.length) return h('p',{class:'wx-hourly-tip'}, t('Hourly rain data unavailable; refresh Weather to try again.'));
    let local = new Date().toISOString().slice(0,13);
    try {
      local = new Intl.DateTimeFormat('sv-SE',{timeZone:state.place?.timezone||undefined,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T').slice(0,13);
    } catch {}
    const upcoming = hours.filter(x => x.time.slice(0,13)>=local).slice(0,24).filter((x,i)=>i%2===0);
    return h('details',{class:'wx-hourly'},h('summary',{},t('Hourly rain timeline')+' — '+t('next 24 hours')),
      upcoming.length?h('div',{class:'wx-hourly-grid'},upcoming.map(x=>h('div',{class:'wx-hour',title:`${x.time}: ${x.precipitation??'—'} mm, ${x.probability??'—'}%`},
        h('span',{},x.time.slice(11,16)),h('b',{},x.probability===null?'—':`${x.probability}%`),
        h('div',{class:'wx-rain-fill',style:`width:${Math.max(3,Math.min(100,x.probability||0))}%`}),
        h('small',{},x.precipitation===null?'—':`${x.precipitation} mm`)))):h('p',{},t('No hourly forecast for the coming day.')));
  }
  function skyPanel(state) {
    const zone=state.place?.timezone,now=new Date();
    const list=h('div',{class:'wx-sky-list'});
    const heading=h('summary',{});
    const panel=h('details',{class:'wx-sky-events'},heading,list);
    const draw=events=>{
      heading.textContent=(language()==='es'?'Eventos celestes recientes y próximos':'Recent and upcoming sky events')+' ('+events.length+')';
      replace(list,...events.map(event=>{
        const kind=eventIconKind(event);
        const place=state.place?.label || state.place?.name || (language()==='es'?'ubicación sin seleccionar':'no selected location');
        const clouds=typeof state.current?.cloud_cover==='number'?Math.round(state.current.cloud_cover):null;
        const isNear=event.date===dateKeyAt(new Date(),state.place?.timezone);
        const es=language()==='es';
        const info=kind==='solar_eclipse'||kind==='lunar_eclipse'
          ? (es?'La visibilidad y el horario dependen de tu ubicación. Consulta el mapa antes de planear una observación.':'Visibility and timing depend on your location. Check the visibility map before planning to watch.')
          : kind==='moon'?(es?'Fase lunar':'Lunar phase')
          : kind==='meteor'?(es?'Máximo de la lluvia de meteoros':'Meteor-shower peak'):(es?'Evento astronómico calculado':'Calculated astronomical event');
        const details=skyEventInformation(event,language());
        return h('details',{class:'wx-sky-card'},
          h('summary',{},h('span',{class:'wx-event-symbol',html:kind==='moon'?moonPhaseSvg(new Date(event.date+'T12:00:00Z')):skyEventIconSvg(kind)}),
            h('span',{},(event.recent?(es?'Reciente · ':'Recent · '):'')+event.date+' · '+(es?event.es:event.en))),
          h('p',{class:'hint'},info),
          h('p',{class:'wx-sky-what'},details.what),
          h('p',{class:'wx-sky-meaning'},details.meaning),
          h('p',{class:'wx-viewing-guide'},
            es?`Guía para ${place}: `:`Guide for ${place}: `,
            clouds===null?(es?'Sin datos actuales de nubes.':'No current cloud data.')
              : (es?`Nubosidad actual: ${clouds}%. `:`Current cloud cover: ${clouds}%. `),
            isNear?(es?'Busca un lugar oscuro con horizonte despejado.':'Choose a dark location with a clear horizon.')
              : null,
            ' ',
            (kind==='solar_eclipse'||kind==='lunar_eclipse')?(es?'Consulta la ruta de visibilidad.':'Check the visibility path.'):null),
          (kind==='solar_eclipse'||kind==='lunar_eclipse')
            ? h('p',{class:'hint'},es?'La trayectoria determina dónde será visible el eclipse.':'Eclipse visibility depends on the event path.'):null,
          event.at?h('p',{class:'hint'},(es?'Hora local: ':'Local time: ')+eventLocalTime(event,zone,language())):null,
          event.url?h('a',{href:event.url,target:'_blank',rel:'noopener noreferrer'},es?'Consultar fuente y visibilidad':'Check source and visibility'):null);
      }));
    };
    draw(upcomingSkyEvents(now,8,zone));
    let requested=false;
    panel.addEventListener('toggle',async()=>{
      if(!panel.open||requested)return;requested=true;
      const calculated=await loadCalculatedSkyEvents(now);
      if(panel.isConnected)draw(mergeSkyAndZodiacEvents(now,calculated,{timezone:zone,skyLimit:28,zodiacLimit:0}));
    });
    return panel;
  }
  function render(state) {
    if(weatherTab==='sky'&&state.place){const key=JSON.stringify(state.place);if(!skyMap||skyPlaceKey!==key){skyMap?.stopSky?.();skyMap=createCelestialMap({place:state.place,weatherState:state});skyPlaceKey=key;}skyMap.setWeather?.(state);if(!skyMap.isConnected)replace(el,placeHeader(state),tabBar(),skyMap);return;}
    skyMap?.stopSky?.();
    if (state.status === 'no-location' || (!state.place && state.status === 'idle')) {
      const search = createPlaceSearch({ weather, autofocus: false });
      replace(el, h('div', { class: 'mud-empty' },
        h('h2', {}, language()==='es'?'¿De qué lugar quieres consultar el clima?':'Where do you need the weather forecast?'),
        h('p', { class: 'prose' }, language()==='es'?'Escribe tu ciudad. Obtendrás un pronóstico del clima y del estado del terreno.':'Enter a town or city to see weather and ground conditions.'),
        search.el));
      return;
    }
    if (state.status === 'loading' && !state.rows.length) {
      replace(el, placeHeader(state), tabBar(), h('p', { class: 'hint' }, 'Loading the forecast...'));
      return;
    }
    if (state.status === 'error' && !state.rows.length) {
      replace(el, placeHeader(state), tabBar(),
        h('div', { class: 'empty' }, h('p', {}, state.error ?? 'The forecast could not be loaded.'),
          h('button', { class: 'btn primary', type: 'button', onclick: () => weather.refresh({ force: true }) }, 'Try again')));
      return;
    }

    const past = state.history?.length ? state.history : state.rows.filter((r) => r.phase === 'past').reverse();
    const today = state.rows.find((r) => r.phase === 'today');
    const future = state.rows.filter((r) => r.phase === 'future');
    const s = state.summary;

    replace(el,
      placeHeader(state),
      tabBar(),
      banner(state),
      weatherPanel(state, today, future),
      h('details',{class:'wx-forecast-review'},
        h('summary',{},language()==='es'?'Seguimiento de pronósticos guardados':'Saved forecast tracking'),
        state.forecastReview
          ? h('div',{class:'wx-forecast-review-result'},
              h('p',{},language()==='es'
                ? `Predicción guardada el ${state.forecastReview.issued} para el ${state.forecastReview.date}; se compara con el modelo actualizado después de esa fecha.`
                : `Prediction saved on ${state.forecastReview.issued} for ${state.forecastReview.date}, compared with later model data.`),
              h('p',{},language()==='es'
                ? `Lluvia: ${fmt(state.forecastReview.forecastRain)} mm previstos → ${fmt(state.forecastReview.retrospectiveRain)} mm retrospectivos.`
                : `Rain: ${fmt(state.forecastReview.forecastRain)} mm forecast → ${fmt(state.forecastReview.retrospectiveRain)} mm retrospective.`),
              h('p',{},language()==='es'
                ? `Máxima: ${fmt(state.forecastReview.forecastHigh)}°C previstos → ${fmt(state.forecastReview.retrospectiveHigh)}°C retrospectivos.`
                : `High temperature: ${fmt(state.forecastReview.forecastHigh)}°C forecast → ${fmt(state.forecastReview.retrospectiveHigh)}°C retrospective.`),
              state.forecastReview.forecastHourly&&state.forecastReview.retrospectiveHourly
                ? h('div',{class:'wx-hourly-comparison'},
                  h('strong',{},language()==='es'?'Comparación horaria · datos del modelo':'Hourly model comparison'),
                  ...[
                    ['UV máximo','Peak UV','uvMax',''],
                    ['Humedad media','Mean humidity','humidityMean','%'],
                    ['Viento medio','Mean wind','windMean',' km/h'],
                    ['Horas con lluvia','Rainy hours','precipitationHours',' h'],
                    ['Nubosidad media','Mean cloud cover','cloudMean','%'],
                  ].filter(([, ,key])=>
                    Number.isFinite(state.forecastReview.forecastHourly[key])&&
                    Number.isFinite(state.forecastReview.retrospectiveHourly[key]))
                   .map(([esLabel,enLabel,key,unit])=>
                    h('p',{},`${language()==='es'?esLabel:enLabel}: ${fmt(state.forecastReview.forecastHourly[key])}${unit} → ${fmt(state.forecastReview.retrospectiveHourly[key])}${unit}`)))
                : null)
          : h('p',{class:'hint'},state.forecastTracking?.nextDate
              ? (language()==='es'
                  ? `Ya se guardaron predicciones para ${state.forecastTracking.pending} día(s) futuros. La próxima fecha comprobable es ${state.forecastTracking.nextDate}, después de que termine el día y se actualice el modelo.`
                  : `Tracking predictions for ${state.forecastTracking.pending} upcoming day(s). Next target: ${state.forecastTracking.nextDate}; comparison becomes possible after that day ends and the model refreshes.`)
              : language()==='es'
                ? 'El seguimiento empieza al guardar un pronóstico actualizado en este dispositivo. Vuelve después de que haya terminado uno de esos días.'
                : 'Tracking begins when an updated forecast is saved on this device. Return after a forecasted day has ended.'),
        h('p',{class:'hint'},language()==='es'
          ? 'Las predicciones se guardan en este dispositivo. Se comparan versiones del modelo Open-Meteo, no mediciones en tu domicilio.'
          : 'Saved predictions stay on this device. Both values come from Open-Meteo model data, not measurements at your address. Hourly data is refreshed by date and recycled after 14 days.')),
      hourlyRain(state),
      skyPanel(state),
      h('details', { class: 'ground-history wx-history', open: historyExpanded ? true : null, ontoggle: e=>{if(e.target.isConnected)historyExpanded=e.target.open;} },
        h('summary', {}, t('Past weather and ground conditions')+` (${past.length})`),
        h('div',{class:'wx-history-picker'}, h('label',{},t('History range')),h('select',{onchange:e=>{historyDays=Number(e.target.value); historyExpanded=true;render(weather.getState());}},
         [7,14,30].map(n=>h('option',{value:n,selected:historyDays===n},`${n} ${t('days')}`)))),
        h('p',{class:'wx-history-note'},t('Past days use weather model data, not measurements at your address.')),
        h('div', { class: 'wx-outlook wx-unified wx-past-days' }, past.slice(0,historyDays).map((d) => {
          const icon = weatherGlyph(d.raw.weather_code);
          return h('button', { class: 'wx-day wx-unified-day', type: 'button', onclick: () => openDayDetail(d, weather) },
            h('span', {}, `${dayShort(d.date)} ${dayMonth(d.date)}`),
            h('span', { class: 'wx-day-icon', html: weatherIconSvg(d.raw.weather_code, { night: d.phase === 'today' && isNightAtLocation(current) }) }),
            h('strong', {}, `${fmt(d.raw.tmax)}° / ${fmt(d.raw.tmin)}°`),
            h('span', { class: 'hint' }, `${fmt(d.raw.precip)} mm`),
            h('span', { class: `wx-ground-label ${mudClass(d.label)}` }, `${localizedMudLabel(d.label)} ${d.index}/100`),
            mudBar(d),
          uvMeter(d.raw.uvMax, { peak: true }));
        }))),
      h('div', { class: 'mud-foot' },
        h('button', { class: 'btn small ghost', type: 'button', onclick: () => openHowScored({ weather, store }) }, language()==='es'?'¿Cómo se calcula el índice?':'How is this scored?'),
        h('button', { class: 'btn small ghost desktop-only', type: 'button', onclick: () => openMudSettings({ store, weather }) }, language()==='es'?'Ajustar el modelo':'Tune the model'),
        h('span', { class: 'hint' }, 'Weather data by ', h('a', { href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener' }, 'Open-Meteo.com'))));
  }

  const unsubWeather=weather.subscribe(state=>{
    if(destroyed)return;
    render(state);
    if(pendingDay)openPendingDay();
  });
  const skyTimer=setInterval(()=>{if(weatherTab==='sky'&&skyMap?.isConnected&&!el.hidden&&document.visibilityState!=='hidden')skyMap.refreshSky?.();},60_000);
  return {
    el,
    showAfterMount: false,
    async mount() { render(weather.getState());openPendingDay(); await weather.refresh();weather.loadHourly?.();openPendingDay(); },
    show() { render(weather.getState()); weather.loadHourly?.(); openPendingDay(); },
    hide() { skyMap?.stopSky?.(); },
    destroy(){destroyed=true;unsubWeather?.();clearInterval(skyTimer);window.removeEventListener('tracker-weather-open-day',onDayRequest);skyMap?.stopSky?.();},
  };
}
