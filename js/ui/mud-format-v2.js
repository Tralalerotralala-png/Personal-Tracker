// Pure helpers for showing mud scores: day names, colour classes, the label chip, the bar and
// the one-sentence summary. Kept apart from the Mud tab so the wallpaper can use them without
// pulling in any dialogs or forms.
import { h } from './dom.js';
import { language, t } from './language.js';

const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
const DAY_LONG = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' });
const DAY_MONTH = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const atNoon = (key) => new Date(`${key}T12:00:00Z`);

export const dayShort = (key) => (language()==='es'?new Intl.DateTimeFormat('es-MX',{weekday:'short',timeZone:'UTC'}):DAY).format(atNoon(key));
export const dayLong = (key) => (language()==='es'?new Intl.DateTimeFormat('es-MX',{weekday:'long',timeZone:'UTC'}):DAY_LONG).format(atNoon(key));
export const dayMonth = (key) => (language()==='es'?new Intl.DateTimeFormat('es-MX',{day:'numeric',month:'short',timeZone:'UTC'}):DAY_MONTH).format(atNoon(key));
export const mudClass = (label) => `m-${label.toLowerCase()}`;

// Three proportional segments retain the precise 0–100 score in the accessible label.
export function mudBar(row) {
  const score = Math.max(0, Math.min(100, Number(row.index) || 0));
  return h('span', { class: `mud-bar ${mudClass(row.label)}`, role: 'img', 'aria-label': `${score} out of 100` },
    Array.from({ length: 3 }, (_, i) => h('span', { class: 'blk' },
      h('span', { class: 'blk-fill', style: `width:${Math.max(0, Math.min(100, (score - i * (100 / 3)) * 3))}%` }))));
}

export const localizedMudLabel = label => language()==='es' ? ({Dry:'Seco',Tacky:'Ligeramente lodoso',Muddy:'Lodoso',Swamp:'Muy lodoso'}[label]||label) : label;

export function mudChip(row) {
  // The number remains available to screen readers and on hover. Visually,
  // status uses the same three-segment scale as the rest of the forecast.
  const label = `${localizedMudLabel(row.label)} ${row.index}/100`;
  return h('span', { class: `mud-chip mud-chip-meter ${mudClass(row.label)}`, title:label, 'aria-label':label }, mudBar(row));
}

// "Today is Muddy (62). Getting muddier, peaking Thursday at Swamp (81)."
export function summarySentence(s) {
  if(language()==='es'){if(s.trend==='worsening')return 'Se espera que el terreno esté más húmedo.';if(s.trend==='improving')return 'El terreno se está secando.';return 'No se esperan cambios importantes.';}
  const bits = [];
  if (s.trend === 'worsening') bits.push(s.peak ? `Getting muddier, peaking on ${dayLong(s.peak.date)} at ${s.peak.label} (${s.peak.index}).` : 'Getting muddier.');
  else if (s.trend === 'improving') bits.push(s.driest ? `Drying out, best on ${dayLong(s.driest.date)} at ${s.driest.label} (${s.driest.index}).` : 'Drying out.');
  else bits.push(s.peak ? `Mostly steady, with a bump on ${dayLong(s.peak.date)} (${s.peak.label}, ${s.peak.index}).` : 'No big change expected.');
  return bits.join(' ');
}

// Translate the model's composed explanations without changing the numeric model.
export function localizedMudWhy(why){
 if(language()!=='es')return why;
 return String(why||'').replace(/([\d.]+) mm of rain over 3 days/gi,'$1 mm de lluvia en los últimos 3 días')
 .replace(/no rain over 3 days/gi,'sin lluvia en los últimos 3 días')
 .replace(/soil is saturated/gi,'el suelo está saturado')
 .replace(/soil is wet/gi,'el suelo está húmedo')
 .replace(/soil is dry/gi,'el suelo está seco')
 .replace(/drying well/gi,'se seca rápidamente')
 .replace(/drying slowly/gi,'se seca lentamente')
 .replace(/little drying \(cool or still\)/gi,'se seca muy poco (por el frío o la falta de viento)')
 .replace(/little drying/gi,'se seca muy poco');
}
export const localizedWeather = text => language()==='es' ? t(text) : text;

export function uvMeter(value, { stale = false, peak = false } = {}) {
  if (!Number.isFinite(value) || value < 0) return null;
  const es = language() === 'es';
  const label = peak ? (es ? 'UV máximo' : 'Peak UV') : (es ? 'Índice UV' : 'UV index');
  const score = Math.round(value);
  const band = [3, 6, 8, 11].filter(threshold => score >= threshold).length;
  const levels = es ? ['Bajo', 'Moderado', 'Alto', 'Muy alto', 'Extremo']
    : ['Low', 'Moderate', 'High', 'Very high', 'Extreme'];
  const cached = stale ? (es ? ' · En caché' : ' · Cached') : '';
  return h('span', { class: 'uv-meter' },
    h('span', {}, label + ' ' + score + ' · ' + levels[band] + cached),
    h('span', { class: 'uv-scale', 'aria-hidden': 'true' },
      levels.map((_, i) => h('i', { class: i === band ? 'selected' : '' }))));
}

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

export function aqiMeter(aq, { compact = false } = {}) {
  const es = language() === 'es';
  const info = classifyAqi(aq, es);
  if (!info) return null;
  const euVal = aq.europeanAqi ?? '—';
  const pm25Val = aq.pm25 ?? '—';
  const pm10Val = aq.pm10 ?? '—';
  const details = `EU ${euVal} · PM2.5 ${pm25Val} · PM10 ${pm10Val} µg/m³`;
  const bar = h('div', { class: 'aqi-bar', role: 'img', 'aria-label': `${info.score} US AQI` },
    info.segments.map((pct) => h('span', { class: 'blk' }, h('span', { class: 'blk-fill', style: `width:${pct}%` }))));
  if (compact) {
    return h('div', {
      class: 'wx-aqi-meter compact',
      style: `--aqi-color:${info.color}`,
      title: `${info.label} (US AQI ${info.score}) · ${info.meaning} (${details})`,
      'aria-label': `${es ? 'Calidad del aire' : 'Air quality'}: ${info.label}, AQI ${info.score}`,
    },
    h('i', { class: 'wx-aqi-dot', 'aria-hidden': 'true' }),
    h('span', { class: 'wx-aqi-compact-label' }, `AQI ${info.score} · ${info.label}`),
    bar);
  }
  const terms = [
    [
      `EU ${euVal}`,
      es
        ? 'ICA Europeo (0–100+): índice de la Agencia Europea de Medio Ambiente; más bajo indica aire más limpio.'
        : 'European AQI (0–100+): European Environment Agency index; lower means cleaner air.',
    ],
    [
      `PM2.5 ${pm25Val}`,
      es
        ? 'Partículas finas (≤2.5 µm) que penetran profundo en los pulmones; guía OMS 24 h: 15 µg/m³.'
        : 'Fine particles (≤2.5 µm) that penetrate deep into the lungs; WHO 24h guideline is 15 µg/m³.',
    ],
    [
      `PM10 ${pm10Val} µg/m³`,
      es
        ? 'Partículas gruesas (≤10 µm) como polvo y polen en el aire; guía OMS 24 h: 45 µg/m³.'
        : 'Coarse particles (≤10 µm) such as dust and pollen; WHO 24h guideline is 45 µg/m³.',
    ],
  ];
  const detailNodes = [];
  terms.forEach(([label, tip], i) => {
    if (i > 0) detailNodes.push(' · ');
    detailNodes.push(h('span', { class: 'wx-aqi-term', tabindex: '0', title: tip, 'aria-label': `${label}: ${tip}` }, label));
  });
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
  bar,
  h('p', { class: 'wx-aqi-meaning' }, info.meaning),
  h('p', { class: 'wx-aqi-details' }, ...detailNodes));
}
