import { loadHealthSnapshot, occurrenceLog, setScheduledDoseStatus, undoUsageLog, scheduleKey } from '../data/med-health.js';
import { openMedications } from './medications.js';
import {forecastAgendaDays} from '../widgets/fit.js';
import {dayHourlyPlaceholder, localHourKey} from './day-hourly.js';
import { buildDayClockSlots, createClockRibbon, createInteractiveWeatherClock, UV_BAND_COLORS, uvBandIndex, CLOCK_PALETTE } from './weather-clock.js';
// The Calendar tab: a month grid with a mud dot on every day that has a
// forecast, the next two weeks as a list, and add / edit / import of events.
import { h, replace, toast, openSheet, confirmDialog } from './dom.js';
import { t, locale } from './language.js';
import { mudClass, dayLong, dayMonth, mudChip, uvMeter } from './mud-format-v2.js';
import {
  groupByDay, keyOf, addDaysKey, weekdayOfKey, parseKey, parseRRule, buildRRule, describeRRule, startParts, excludeOccurrence, excludeThrough, excludeFrom,
} from '../calendar/recurrence.js';
import { importIcsText, fetchIcsText } from '../calendar/ics.js';
import { readFileText } from '../data/util.js';

const EVENT_COLORS = ['#43b9ad', '#e0a23a', '#7fb356', '#5a9de0', '#c06ae0', '#d9604c'];
const MONTH = () => new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' });
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n) => String(n).padStart(2, '0');

const todayKey = () => { const d = new Date(); return keyOf(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
const timeText = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// What an occurrence reads as in a list: "09:30" or "All day".
export const occTime = (o) => (o.allDay ? 'All day' : timeText(o.start));

function toIso(dateStr, timeStr, allDay) {
  if (allDay) return `${dateStr}T00:00:00.000Z`;
  const { y, m, d } = parseKey(dateStr);
  const [hh, mm] = (timeStr || '09:00').split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm).toISOString();
}

// Always show complete weeks, including the neighboring month dates.
export function calendarGridRange(year,month,weekStart=1){
 const first=keyOf(year,month,1);
 const lead=(weekdayOfKey(first)-weekStart+7)%7;
 const start=addDaysKey(first,-lead);
 return {first,start,end:addDaysKey(start,41)};
}
export function createCalendarView({ store, weather }) {
  const now = new Date();
  const state = { y: now.getFullYear(), m: now.getMonth() + 1, events: [], weekStart: 1, colorFilter: null, clockLens: 'weather' };
  const el = h('div', { class: 'view calendar' });
  let pendingOverviewSelection = null;

  async function load() {
    state.events = await store.list('events');
    state.health=await loadHealthSnapshot(store);
    const ui = await store.getSetting('ui');
    state.weekStart = ui?.week_start === 'sun' ? 0 : 1;
  }

  const mudByDate = () => {
    const rows=weather.getState().rows;
    const projected=forecastAgendaDays(rows,todayKey());
    return new Map([...rows,...projected].map(r=>[r.date,r]));
  };

  // ---- month grid -----------------------------------------------------------------

  function gridRange() {
    return calendarGridRange(state.y,state.m,state.weekStart);
  }

  const filteredEvents = () => state.colorFilter
    ? state.events.filter((ev) => (ev.color || EVENT_COLORS[0]) === state.colorFilter)
    : state.events;

  function monthGrid() {
    const { start, end } = gridRange();
    const byDay = groupByDay(filteredEvents(), start, end);
    const wxState = weather.getState();
    const mud = mudByDate();
    const today = todayKey();
    const nowKey = localHourKey(new Date(), wxState.place?.timezone);
    const nowHour = nowKey.slice(0, 10) === today ? Number(nowKey.slice(11, 13)) : null;

    const es=locale().startsWith('es');
    const fmtWeek=(date,width)=>new Intl.DateTimeFormat(locale(),{weekday:width,timeZone:'UTC'}).format(date);
    const head=Array.from({length:7},(_,i)=>{
      const wd=(state.weekStart+i)%7,date=new Date(Date.UTC(2026,10,1+wd));
      return h('div',{class:'cal-wd'+(wd===0||wd===6?' weekend':''),'aria-hidden':'true'},
        h('span',{class:'cal-wd-full'},fmtWeek(date,'long')),h('span',{class:'cal-wd-short'},fmtWeek(date,'short')));
    });
    const cells = [];
    for (let i = 0; i < 42; i += 1) {
      const key = addDaysKey(start, i);
      const { m, d } = parseKey(key);
      const occs = byDay.get(key) ?? [];
      const dayMud = mud.get(key);
      const slots = buildDayClockSlots(wxState.hourly, key, { dayRow: dayMud, lens: state.clockLens });
      const uvMax = dayMud?.raw?.uvMax;
      const uvBand = Number.isFinite(uvMax) && uvMax >= 3 ? uvBandIndex(uvMax) : -1;
      const tmax = dayMud?.raw?.tmax;
      const names = occs.map(o=>o.event.title).join(', ');
      const wd=weekdayOfKey(key),isToday=key===today;
      const healthCount=(state.health?.logs||[]).filter(l=>l.date===key&&l.kind==='prn').length+(state.health?.readings||[]).filter(l=>l.date===key).length;
      cells.push(h('button',{
        class:`cal-day${m!==state.m?' other':''}${isToday?' today':''}${wd===0||wd===6?' weekend':''}${slots.length?' has-wx-clock':''}`,
        type:'button',onclick:()=>openDaySheet(key),'data-date':key,
        'aria-current':isToday?'date':null,
        'aria-label':`${dayLong(key)} ${dayMonth(key)}${occs.length?', '+occs.length+(es?(occs.length===1?' evento: ':' eventos: '):(occs.length===1?' event: ':' events: '))+names:es?', sin eventos':', no events'}${dayMud?', '+(es?'lodo ':'mud ')+t(dayMud.label):''}${Number.isFinite(uvMax)?', '+(es?'UV máximo ':'peak UV ')+Math.round(uvMax):''}${healthCount?', '+healthCount+(es?' registros de salud':' health records'):''}`,
      },
      h('span',{class:'cal-day-top'},
        h('span',{class:'cal-num'},d),
        h('span',{class:'cal-wx-mini'},
          Number.isFinite(tmax)?h('span',{class:'cal-temp'},Math.round(tmax)+'°'):null,
          uvBand>=0?h('i',{class:'cal-uv-pip',style:`background:${UV_BAND_COLORS[uvBand]}`,title:(es?'UV máximo ':'Peak UV ')+Math.round(uvMax)}):null,
          dayMud?h('span',{class:`cal-mud ${mudClass(dayMud.label)}`,title:(es?'Lodo: ':'Mud: ')+t(dayMud.label)+' ('+dayMud.index+')'}):null)),
      h('span',{class:'cal-evs'},occs.slice(0,3).map(o=>h('span',{class:'cal-ev'+(o.allDay?' all-day':' timed')+(occurrenceLog(state.health?.logs||[],o.event.id,o.start)?.status==='skipped'?' med-skipped':''),style:`--c:${o.event.color||EVENT_COLORS[0]}`},
        o.allDay?null:h('span',{class:'cal-ev-time'},occTime(o)),
        h('span',{class:'cal-ev-text','data-user-content':true},(occurrenceLog(state.health?.logs||[],o.event.id,o.start)?.status==='taken'?'✓ ':occurrenceLog(state.health?.logs||[],o.event.id,o.start)?.status==='skipped'?'– ':'')+o.event.title))),
        occs.length>3?h('span',{class:'cal-more'},'+'+(occs.length-3)+(es?' más':' more')):null),
      (state.health?.logs||[]).some(l=>l.date===key&&l.kind==='prn')||(state.health?.readings||[]).some(l=>l.date===key)?h('span',{class:'cal-health-count'},'✚ '+((state.health?.logs||[]).filter(l=>l.date===key&&l.kind==='prn').length+(state.health?.readings||[]).filter(l=>l.date===key).length)):null,
      slots.length?h('span',{class:'cal-day-weather'},createClockRibbon(slots,{currentHour:isToday?nowHour:null,compact:true})):null));
    }
    return h('div', { class: 'cal-grid', role: 'group', 'aria-label': MONTH().format(new Date(Date.UTC(state.y, state.m - 1, 1))) }, head, cells);
  }

  // ---- agenda -----------------------------------------------------------------------

  function agenda() {
    const from = todayKey();
    const to = addDaysKey(from, 13);
    const byDay = groupByDay(filteredEvents(), from, to);
    const mud = mudByDate();
    const days = [...byDay.keys()].sort();
    if (!days.length) return h('p', { class: 'hint' }, 'Nothing planned in the next two weeks.');
    return h('ul', { class: 'agenda' }, days.map((key) => {
      const dm = mud.get(key);
      return h('li', {},
        h('button', { class: 'agenda-day', type: 'button', onclick: () => openDaySheet(key) },
          h('span', { class: 'agenda-date' }, h('b', {}, key === from ? 'Today' : dayLong(key).slice(0, 3)), h('span', {}, dayMonth(key))),
          h('span', { class: 'agenda-evs' }, byDay.get(key).map((o) => h('span', { class: 'agenda-ev' },
            h('span', { class: 'dot', style: `background:${o.event.color || EVENT_COLORS[0]}` }), h('span', { class: 'agenda-time' }, occTime(o)), (occurrenceLog(state.health?.logs||[],o.event.id,o.start)?.status==='taken'?'✓ ':'')+o.event.title))),
          dm ? mudChip(dm) : null));
    }));
  }

  // ---- render ------------------------------------------------------------------------

  function render() {
    const title = MONTH().format(new Date(Date.UTC(state.y, state.m - 1, 1)));
    const shift = (delta) => { const d = new Date(Date.UTC(state.y, state.m - 1 + delta, 1)); state.y = d.getUTCFullYear(); state.m = d.getUTCMonth() + 1; render(); };
    const monthStart = keyOf(state.y, state.m, 1);
    const monthEnd = keyOf(state.y, state.m, new Date(Date.UTC(state.y, state.m, 0)).getUTCDate());
    const monthOccs = [...groupByDay(filteredEvents(), monthStart, monthEnd).values()].reduce((n, list) => n + list.length, 0);
    const weekOccs = [...groupByDay(filteredEvents(), todayKey(), addDaysKey(todayKey(), 6)).values()].reduce((n, list) => n + list.length, 0);
    const es = locale().startsWith('es');
    const summaryBar = h('div', { class: 'cal-summary-bar' },
      h('div', { class: 'cal-summary-stats' },
        h('span', {}, h('b', {}, String(monthOccs)), es ? ' este mes' : ' this month'),
        h('span', {}, h('b', {}, String(weekOccs)), es ? ' próximos 7 días' : ' next 7 days')),
      h('div', { class: 'cal-lens-switch', role: 'group', 'aria-label': es ? 'Modo del reloj climático' : 'Weather clock lens' },
        ...[['weather', es ? 'Clima 24h' : 'Sky 24h'], ['uv', 'UV'], ['mud', es ? 'Lluvia/Suelo' : 'Rain/Mud']].map(([k, lbl]) =>
          h('button', {
            class: `chip${state.clockLens === k ? ' on' : ''}`, type: 'button', 'aria-pressed': String(state.clockLens === k),
            onclick: () => { state.clockLens = k; render(); },
          }, lbl))),
      h('div', { class: 'cal-color-filters', role: 'group', 'aria-label': es ? 'Filtrar por color' : 'Filter by colour' },
        state.colorFilter ? h('button', { class: 'btn small ghost', type: 'button', onclick: () => { state.colorFilter = null; render(); } }, es ? 'Todos' : 'All') : null,
        ...EVENT_COLORS.map((c) => h('button', {
          class: `cal-color-btn${state.colorFilter === c ? ' on' : ''}`, type: 'button',
          'aria-label': `Filter ${c}`, 'aria-pressed': String(state.colorFilter === c),
          onclick: () => { state.colorFilter = state.colorFilter === c ? null : c; render(); },
        }, h('span', { class: 'cal-color-dot', style: `background:${c}` })))));
    replace(el,
      h('div',{class:'cal-head'},
        h('div',{class:'cal-month-heading'},h('small',{},es?'Calendario':'Calendar'),h('h2',{'aria-live':'polite'},title)),
        h('div',{class:'cal-month-nav'},
          h('button',{class:'btn small cal-month-arrow',type:'button','aria-label':es?'Mes anterior':'Previous month',title:es?'Mes anterior':'Previous month',onclick:()=>shift(-1)},'‹'),
          h('button',{class:'btn small',type:'button',onclick:()=>{const d=new Date();state.y=d.getFullYear();state.m=d.getMonth()+1;render();}},es?'Hoy':'Today'),
          h('button',{class:'btn small cal-month-arrow',type:'button','aria-label':es?'Mes siguiente':'Next month',title:es?'Mes siguiente':'Next month',onclick:()=>shift(1)},'›')),
        h('div',{class:'inline-actions cal-primary-actions'},
          h('button',{class:'btn primary',type:'button',onclick:()=>openEventSheet({dateKey:todayKey()})},es?'Añadir evento':'Add event'),
          h('button',{class:'btn small',type:'button',onclick:openImportSheet},es?'Importar calendario':'Import calendar'),
          h('button',{class:'btn small',type:'button',onclick:()=>openMedications(store)},es?'Medicamentos y salud':'Medications & health'))),
      summaryBar,
      monthGrid(),
      h('p', { class: 'cal-legend' }, es?'Pronóstico de lodo: ':'Mud forecast: ',
        ['Dry', 'Tacky', 'Muddy', 'Swamp'].map((l) => h('span', { class: `legend ${mudClass(l)}` }, h('i', {}), t(l))),
        h('span', { class: 'cal-legend-sep' }, ' · '),
        es ? 'Barra 24h: ' : '24h clock: ',
        ['clear', 'uvHigh', 'partly', 'rain', 'storm', 'night'].map((k) =>
          h('span', { class: 'legend' }, h('i', { style: `background:${CLOCK_PALETTE[k].color}` }), es ? CLOCK_PALETTE[k].es : CLOCK_PALETTE[k].en))),
      h('h3', { class: 'group' }, es?'Próximos eventos':'Coming up'),
      agenda());
  }

  // ---- day sheet ----------------------------------------------------------------------

  function openDaySheet(key) {
    const occs = groupByDay(state.events, key, key).get(key) ?? [];
    const wxState = weather.getState();
    const dm = mudByDate().get(key);
    const clockHost = h('div', { class: 'day-clock-host' });
    const healthHost=h('div',{class:'day-health-host'});
    const trHealth=(en,es)=>locale().startsWith('es')?es:en;
    let healthBusy=false;
    async function healthAction(fn){if(healthBusy)return;healthBusy=true;try{await fn();state.health=await loadHealthSnapshot(store);drawHealth();drawClock();}catch(e){toast(e.message);}finally{healthBusy=false;}}
    function drawHealth(){
      const hs=state.health||{logs:[],readings:[],schedules:{},items:[]};
      const scheduled=occs.filter(o=>o.event.external_uid?.startsWith('medication:'));
      const prn=hs.logs.filter(l=>l.date===key&&l.kind==='prn');
      const readings=hs.readings.filter(l=>l.date===key);
      replace(healthHost,
        scheduled.length||prn.length||readings.length?h('h3',{},trHealth('Medication & health','Medicamentos y salud')):null,
        ...scheduled.map(o=>{const log=occurrenceLog(hs.logs,o.event.id,o.start),link=hs.schedules[o.event.id],item=hs.items.find(i=>i.id===link?.itemId);
         return h('div',{class:'health-dose'},h('strong',{},o.event.title),h('p',{},log?.status==='taken'?trHealth('Taken','Tomada'):log?.status==='skipped'?trHealth('Skipped','Omitida'):trHealth('Pending','Pendiente'),item?' · '+item.quantity+trHealth(' left',' restantes'):''),h('div',{class:'inline-actions'},...['taken','skipped','not-logged'].map((status,i)=>h('button',{class:'btn small',type:'button',onclick:()=>healthAction(()=>setScheduledDoseStatus(store,{event:o.event,occurrenceStart:o.start,status}))},[trHealth('Taken','Tomada'),trHealth('Skip','Omitir'),trHealth('Clear','Borrar')][i])),item?h('button',{class:'btn small',type:'button',onclick:()=>{sheet.close();sessionStorage.setItem('tracker-open-item',item.id);location.hash='#inventory';}},trHealth('Open item','Abrir objeto')):null));}),
        ...prn.map(l=>h('div',{class:'health-dose'},h('strong',{},l.itemName),h('p',{},'−'+l.stockDeducted+' · '+new Date(l.at).toLocaleTimeString()),h('button',{class:'btn small',type:'button',onclick:()=>healthAction(()=>undoUsageLog(store,l.key))},trHealth('Undo','Deshacer')))),
        ...readings.map(l=>h('div',{class:'health-dose'},h('strong',{},l.kind),h('p',{},l.value))));
    }
    const drawClock = () => {
      if (!clockHost.isConnected) return;
      const latest = weather.getState();
      replace(clockHost, createInteractiveWeatherClock({
        hourly: latest.hourly, date: key, timezone: latest.place?.timezone, dayRow: dm, events: [...occs,...(state.health?.logs||[]).filter(l=>l.date===key&&l.kind==='prn').map(l=>({allDay:false,start:new Date(l.at),event:{title:l.itemName,color:'#79b8af'}}))],
      }));
    };
    Promise.resolve().then(drawClock);
    if (typeof weather?.loadHourly === 'function') {
      Promise.resolve().then(() => weather.loadHourly()).then(drawClock).catch(() => {});
    }
    const sheet = openSheet({
      title: `${dayLong(key)} ${dayMonth(key)}`,
      body: [
        dm ? h('div', { class: `day-mud day-weather-summary ${mudClass(dm.label)}` },
          h('div', { class:'day-weather-readings' },
            mudChip(dm),
            key===todayKey()?uvMeter(weather.getState().current?.uv_index,{stale:weather.getState().status==='stale'}):null,
            uvMeter(dm.raw?.uvMax,{peak:true,stale:weather.getState().status==='stale'})),
          h('span', { class:'day-weather-explanation' },
            dm.estimated
              ? (locale().startsWith('es')?'Estimación: humedad del día anterior.':'Estimated wetness: carried forward from the previous day.')
              : `${dm.why}.`)) : null,
        clockHost,
        dayHourlyPlaceholder(key,weather),
        healthHost,
        h('button',{class:'btn small',type:'button',onclick:()=>{sheet.close();openMedications(store,{initialDate:key});}},locale().startsWith('es')?'Medicamentos y salud':'Medications & health'),
        occs.length
          ? h('ul', { class: 'day-events' }, occs.map((o) => h('li', {},
            h('button', { class: 'day-event', type: 'button', style: `--c:${o.event.color || EVENT_COLORS[0]}`, onclick: () => { sheet.close(); openEventSheet({ event: o.event, occurrenceKey: o.key }); } },
              h('span', { class: 'day-time' }, occTime(o)),
              h('span', { class: 'day-title' }, o.event.title),
              o.event.rrule ? h('span', { class: 'hint' }, describeRRule(o.event.rrule)) : null))))
          : h('p', { class: 'hint' }, 'No events on this day.'),
      ],
      footer: [h('span', { class: 'spacer' }), h('button', { class: 'btn primary', type: 'button', onclick: () => { sheet.close(); openEventSheet({ dateKey: key }); } }, 'Add event')],
    });
    drawHealth();
  }

  // ---- event editor -------------------------------------------------------------------

  function openEventSheet({ event = null, dateKey = todayKey(), occurrenceKey = null }) {
    const isEdit = Boolean(event);
    const parts = event ? startParts(event) : { key: dateKey, hh: new Date().getHours() + 1, mm: 0 };
    const startTime = `${pad(Math.min(parts.hh, 23))}:${pad(parts.mm)}`;
    let endTime = '';
    let endDate = '';
    if (event?.ends_at) {
      const e = new Date(event.ends_at);
      if (event.all_day) endDate = keyOf(e.getUTCFullYear(), e.getUTCMonth() + 1, e.getUTCDate());
      else endTime = timeText(e);
    }
    const rule = event ? parseRRule(event.rrule) : null;
    let color = event?.color || EVENT_COLORS[0];

    const title = h('input', { type: 'text', id: 'ev-title', value: event?.title ?? '', maxlength: 200, autocomplete: 'off' });
    const allDay = h('input', { type: 'checkbox', id: 'ev-allday', checked: Boolean(event?.all_day), onchange: syncVisibility });
    const date = h('input', { type: 'date', id: 'ev-date', value: parts.key });
    const start = h('input', { type: 'time', id: 'ev-start', value: startTime });
    const end = h('input', { type: 'time', id: 'ev-end', value: endTime });
    const endDay = h('input', { type: 'date', id: 'ev-endday', value: endDate });
    const timeRow = h('div', { class: 'two-col' }, h('div', {}, h('label', { for: 'ev-start' }, 'Starts'), start), h('div', {}, h('label', { for: 'ev-end' }, 'Ends (optional)'), end));
    const endDayRow = h('div', {}, h('label', { for: 'ev-endday' }, 'Last day (optional, for multi-day)'), endDay);

    const swatches = EVENT_COLORS.map((c) => h('button', {
      type: 'button', class: `swatch${c === color ? ' on' : ''}`, style: `background:${c}`, 'aria-label': `Colour ${c}`, 'aria-pressed': String(c === color),
      onclick: () => { color = c; swatches.forEach((s, i) => { const on = EVENT_COLORS[i] === c; s.classList.toggle('on', on); s.setAttribute('aria-pressed', String(on)); }); },
    }));

    const repeat = h('select', { id: 'ev-repeat', onchange: syncVisibility },
      [['', 'Does not repeat'], ['DAILY', 'Every day'], ['WEEKLY', 'Every week'], ['BIWEEKLY', 'Every 2 weeks'], ['MONTHLY', 'Every month'], ['YEARLY', 'Every year']].map(([v, l]) => h('option', { value: v }, t(l))));
    repeat.value = rule?.freq === 'WEEKLY' && rule.interval === 2 ? 'BIWEEKLY' : (rule?.freq ?? '');
    const every = h('input', { type: 'number', id: 'ev-every', min: 1, max: 99, step: 1, value: rule?.interval ?? 1 });
    const until = h('input', { type: 'date', id: 'ev-until', value: rule?.until ?? '' });
    const chosenDays = new Set(rule?.byday ?? [weekdayOfKey(parts.key)]);
    const dayToggles = h('div', { class: 'wd-toggles', role: 'group', 'aria-label': 'Repeat on' },
      [1, 2, 3, 4, 5, 6, 0].map((wd) => h('button', {
        type: 'button', class: `wd${chosenDays.has(wd) ? ' on' : ''}`, 'aria-pressed': String(chosenDays.has(wd)),
        onclick: (e) => { if (chosenDays.has(wd)) chosenDays.delete(wd); else chosenDays.add(wd); e.currentTarget.classList.toggle('on'); e.currentTarget.setAttribute('aria-pressed', String(chosenDays.has(wd))); },
      }, WEEKDAY_NAMES[wd])));
    const repeatBlock = h('div', { class: 'repeat-block' },
      h('label', { for: 'ev-every' }, 'Repeat every'), every, dayToggles,
      h('label', { for: 'ev-until' }, 'Stop repeating after (optional)'), until);

    const notes = h('textarea', { id: 'ev-notes', rows: 3 }, event?.notes ?? '');
    const medication=event?.external_uid?.startsWith('medication:');
    const oldLink=state.health?.schedules?.[event?.id]||{};
    const packLink=h('select',{},h('option',{value:''},locale().startsWith('es')?'Sin vincular':'Unlinked'),(state.health?.items||[]).map(i=>h('option',{value:i.id},i.name)));
    packLink.value=oldLink.itemId||'';
    const doseUnits=h('input',{type:'number',min:1,step:1,value:oldLink.unitsPerDose||1});
    const deduct=h('input',{type:'checkbox',checked:oldLink.autoDeduct!==false});
    const medicationFields=medication?h('div',{class:'form'},h('label',{},locale().startsWith('es')?'Vincular objeto':'Link to Backpack item',packLink),h('label',{},locale().startsWith('es')?'Unidades por dosis':'Units per dose',doseUnits),h('label',{},deduct,locale().startsWith('es')?'Descontar existencias':'Deduct stock')):null;
    const error = h('p', { class: 'form-error', role: 'alert' });

    function syncVisibility() {
      timeRow.hidden = allDay.checked;
      endDayRow.hidden = !allDay.checked;
      repeatBlock.hidden = !repeat.value;
      dayToggles.hidden = !['WEEKLY', 'BIWEEKLY'].includes(repeat.value);
      every.parentElement?.classList?.toggle('unused', repeat.value === 'BIWEEKLY');
      every.disabled = repeat.value === 'BIWEEKLY';
    }

    async function save() {
      error.textContent = '';
      const name = title.value.trim();
      if (!name) { error.textContent = 'Give the event a title.'; title.focus(); return; }
      if (!date.value) { error.textContent = 'Choose a date.'; return; }

      const isAllDay = allDay.checked;
      let ends_at = null;
      if (isAllDay) {
        if (endDay.value) {
          if (endDay.value < date.value) { error.textContent = 'The last day cannot be before the first day.'; return; }
          if (endDay.value > date.value) ends_at = toIso(endDay.value, '', true);
        }
      } else if (end.value) {
        if (end.value <= start.value) { error.textContent = 'The end time must be after the start time.'; return; }
        ends_at = toIso(date.value, end.value, false);
      }

      let rrule = null;
      if (repeat.value) {
        const interval = repeat.value === 'BIWEEKLY' ? 2 : Math.max(1, parseInt(every.value, 10) || 1);
        if (['WEEKLY', 'BIWEEKLY'].includes(repeat.value) && chosenDays.size === 0) { error.textContent = 'Pick at least one weekday to repeat on.'; return; }
        if (until.value && until.value < date.value) { error.textContent = 'The repeat cannot stop before the event starts.'; return; }
        rrule = buildRRule({ freq: repeat.value === 'BIWEEKLY' ? 'WEEKLY' : repeat.value, interval, byday: ['WEEKLY', 'BIWEEKLY'].includes(repeat.value) ? [...chosenDays] : null, count: rule?.count ?? null, until: until.value || null, exdates: rule?.exdates ?? [], exbefore: rule?.exbefore ?? null });
      }

      const updated={...(event??{}),title:name,starts_at:toIso(date.value,start.value,isAllDay),ends_at,all_day:isAllDay,color,notes:notes.value.trim()||null,rrule};
      if(medication){
        const n=Number(doseUnits.value);if(!Number.isSafeInteger(n)||n<1){error.textContent='Invalid units per dose';return;}
        await store.commitBatch([{kind:'upsert',table:'events',row:updated},{kind:'upsert',table:'settings',row:{key:scheduleKey(event.id),value:{...oldLink,v:1,itemId:packLink.value||null,unitsPerDose:n,autoDeduct:deduct.checked}}}]);
      }else await store.upsert('events',updated);
      sheet.close();
      toast(isEdit ? 'Event saved' : 'Event added');
    }

    async function removeScope(scope, selectedDate = null) {
      const base = parts.key;
      const key = selectedDate || occurrenceKey || base;
      const recurring = Boolean(event.rrule);
      const labels = {
        single: 'this occurrence', previous: 'this and previous occurrences',
        future: 'all occurrences from the selected date', all: 'the entire series'
      };
      const description = recurring ? labels[scope] : 'this event';
      const ok = await confirmDialog({
        title: `Delete ${description}?`,
        confirmLabel: 'Delete',
        danger: true,
        message: recurring
          ? `Delete ${description} for "${event.title}" (${key})? Other dates outside the selected range will remain.`
          : 'This event will be removed on your synced devices.',
      });
      if (!ok) return;
      if (!recurring || scope === 'all' || (scope === 'future' && key <= base)) {
        await store.remove('events', event.id);
      } else {
        const rrule = scope === 'single' ? excludeOccurrence(event.rrule,key)
          : scope === 'previous' ? excludeThrough(event.rrule,key)
          : excludeFrom(event.rrule,key);
        await store.upsert('events',{...event,rrule});
      }
      sheet.close();
      toast('Event selection deleted');
    }

    function remove() {
      if (!event.rrule) return removeScope('all');
      const key = occurrenceKey || parts.key;
      const fromInput=h('input',{type:'date',value:key,'aria-label':'Delete from date'});
      const fromField=h('label',{},'Start deleting from',fromInput);
      const choices=[
        ['single','Only this event'],
        ['previous','This and previous events'],
        ['future','From a specific date'],
        ['all','All events'],
      ];
      let selection='single';
      fromField.hidden=true;
      const scopeOptions=h('div',{class:'delete-scope-choices'},
        choices.map(([value,label])=>h('label',{class:'check delete-scope-option'},
          h('input',{type:'radio',name:'delete-event-scope',value,checked:value==='single',onchange:()=>{
            selection=value;fromField.hidden=value!=='future';
          }}),label)));
      const chooser=openSheet({
        title:'Delete repeating event',size:'small',
        body:[h('p',{class:'prose'},event.title+' · '+key),
          h('p',{class:'hint'},'Choose which dates to remove. The other dates stay as they are.'),scopeOptions,fromField],
        footer:[
          h('button',{class:'btn ghost',type:'button',onclick:()=>chooser.close()},'Cancel'),
          h('button',{class:'btn danger',type:'button',onclick:()=>{
            if(selection==='future'&&!fromInput.value)return;
            chooser.close();removeScope(selection,selection==='future'?fromInput.value:null);
          }},'Continue to confirmation'),
        ],
      });
    }

    const sheet = openSheet({
      title: isEdit ? 'Edit event' : 'Add event',
      body: h('form', { class: 'form', onsubmit: (e) => { e.preventDefault(); save(); } },
        h('label', { for: 'ev-title' }, 'Title'), title,
        h('label', { class: 'check', for: 'ev-allday' }, allDay, 'All day'),
        h('label', { for: 'ev-date' }, 'Date'), date,
        timeRow, endDayRow,
        h('label', { for: 'ev-repeat' }, 'Repeats'), repeat, repeatBlock,
        isEdit && event.rrule ? h('p', { class: 'hint' }, 'Changes apply to every repeat.') : null,
        h('label', {}, 'Colour'), h('div', { class: 'swatches' }, swatches),
        h('label', { for: 'ev-notes' }, 'Notes'), notes,medicationFields,
        event?.source === 'ics' ? h('p', { class: 'hint' }, 'Imported event: importing the same file again will overwrite your changes.') : null,
        error, h('button', { type: 'submit', class: 'visually-hidden' }, 'Save')),
      footer: [
        isEdit ? h('button', { class: 'btn danger', type: 'button', onclick: remove }, 'Delete') : null,
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn primary', type: 'button', onclick: save }, isEdit ? 'Save changes' : 'Add event'),
      ],
    });
    syncVisibility();
    if (!isEdit) setTimeout(() => title.focus(), 60);
  }

  // ---- import ----------------------------------------------------------------------------

  function openImportSheet() {
    const file = h('input', { type: 'file', accept: '.ics,text/calendar', id: 'ics-file' });
    const url = h('input', { type: 'text', id: 'ics-url', placeholder: 'https://.../calendar.ics', autocomplete: 'off' });
    const out = h('p', { class: 'prose', role: 'status' });

    async function run(getText) {
      out.textContent = 'Importing...';
      try {
        const r = await importIcsText(store, await getText());
        out.textContent = `Done: ${r.added} added, ${r.updated} updated${r.skipped ? `, ${r.skipped} skipped (cancelled or unreadable)` : ''}${r.simplified ? `, ${r.simplified} repeating events simplified` : ''}.`;
      } catch (err) { out.textContent = err.message; }
    }

    openSheet({
      title: 'Import a calendar',
      body: [
        h('p', { class: 'prose' }, 'Export your calendar from Google, Apple or Outlook as an .ics file, then choose it here. Events are copied into this app. Importing the same file again updates events instead of duplicating them.'),
        h('label', { for: 'ics-file' }, 'Calendar file'), file,
        h('button', { class: 'btn primary', type: 'button', onclick: () => { const f = file.files?.[0]; if (!f) { out.textContent = 'Choose a file first.'; return; } run(() => readFileText(f, undefined, 'Calendar file')); } }, 'Import file'),
        h('h3', { class: 'detail-h' }, 'Or try a link'),
        h('p', { class: 'hint' }, 'Most calendar sites do not let a web page read their links, so this often fails. The file route always works.'),
        h('label', { for: 'ics-url' }, 'Calendar link'), url,
        h('button', { class: 'btn', type: 'button', onclick: () => { if (!url.value.trim()) { out.textContent = 'Paste a link first.'; return; } run(() => fetchIcsText(url.value.trim())); } }, 'Import link'),
        out,
      ],
    });
  }

  // Navigation from the Coming Up widget. Events open the actual editor, while
  // tapping a day opens that day's event list (including repeating events).
  function handleOverviewSelection(event) {
    const detail = event.detail;
    if (!detail || !/^\d{4}-\d{2}-\d{2}$/.test(detail.dateKey || '')) return;
    pendingOverviewSelection = { dateKey: detail.dateKey, eventId: detail.eventId || null };
    if (!el.hidden && el.isConnected) processOverviewSelection();
  }
  function processOverviewSelection() {
    if (!pendingOverviewSelection || el.hidden || !el.isConnected) return;
    const { dateKey, eventId } = pendingOverviewSelection;
    pendingOverviewSelection = null;
    const { y, m } = parseKey(dateKey);
    if (state.y !== y || state.m !== m) { state.y = y; state.m = m; render(); }
    const selected = eventId ? state.events.find(event => event.id === eventId) : null;
    if (selected) openEventSheet({ event: selected, occurrenceKey: dateKey });
    else openDaySheet(dateKey);
  }
  window.addEventListener('tracker-calendar-open', handleOverviewSelection);

  // ---- wiring ----------------------------------------------------------------------------

  let queued = false;
  store.subscribe((e) => {
    if (e.type !== 'change' || queued) return;
    if (e.tables && !e.tables.some((t) => ['events', 'settings','items'].includes(t))) return;
    queued = true;
    requestAnimationFrame(async () => { queued = false; await load(); render(); });
  });
  weather.subscribe(() => { if (el.isConnected && !el.hidden) render(); });

  return {
    el,
    showAfterMount: false,
    async mount() { await load(); render(); processOverviewSelection(); weather.loadHourly?.().catch(() => {}); },
    async show() { await load(); render(); processOverviewSelection(); weather.loadHourly?.().catch(() => {}); },
  };
}
