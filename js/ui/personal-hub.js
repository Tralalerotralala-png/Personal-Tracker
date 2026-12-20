import {loadHub} from '../data/hub-data.js';
import { loadHealthSnapshot, occurrenceLog, estimateDaysRemaining } from '../data/med-health.js';
// Personal hub. Each entry is a separate settings row: this avoids an SQL
// migration and prevents a simultaneous edit of one note overwriting others.
import { h, replace, openSheet, confirmDialog, toast } from './dom.js';
import { uuid } from '../data/util.js';
import { TRACKING_KEY, itemFields, categoryFields, attentionFor } from '../data/tracking.js';
import { groupByDay, addDaysKey, startParts } from '../calendar/recurrence.js';
import { t, locale, categoryLabel } from './language.js';
import {habitStrength,habitFrequency} from './habit-strength.js';
const TYPES = ['task','note','expense'];
const keyFor = (type, id) => `hub_${type}:${id}`;
const dateNow=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const fmtDate = date => date ? new Date(`${date}T12:00:00`).toLocaleDateString(locale(), { year:'numeric',month:'short',day:'numeric' }) : '—';

const REMINDER_KEY='notification_preferences';
const notificationDay=(d)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
export function dueBrowserReminders({tasks=[],events=[],medLogs=[],now=new Date(),leadMinutes=10}={}){
  const result=[],ms=now.getTime(),lead=Math.max(0,Math.min(120,Number(leadMinutes)||0))*60000;
  const day=notificationDay(now);
  const expanded=groupByDay(events,addDaysKey(day,-1),addDaysKey(day,1));
  const occurrences=[...expanded.values()].flat();
  for(const occurrence of occurrences){
    if(occurrence.event.external_uid?.startsWith('medication:')&&occurrenceLog(medLogs,occurrence.event.id,occurrence.start))continue;
    const event={...occurrence.event,starts_at:occurrence.start.toISOString()};
    const start=Date.parse(event.starts_at||'');
    if(!event.all_day&&!event.deleted_at&&Number.isFinite(start)&&ms>=start-lead&&ms<start+300000)result.push({key:'event:'+event.id+':'+event.starts_at,kind:'event'});
  }
  if(now.getHours()>=9&&now.getHours()<12)for(const task of tasks){
    if(!task.done&&task.due===notificationDay(now))result.push({key:'task:'+task.id+':'+task.due,kind:'task'});
  }
  return result;
}
export function startBrowserReminders(store){
  let busy=false;const seen=new Set();
  async function check(){
    if(busy||document.visibilityState==='hidden'||!('Notification' in window)||Notification.permission!=='granted')return;
    busy=true;
    try{
      const prefs=await store.getSetting(REMINDER_KEY,{enabled:false,leadMinutes:10});
      if(!prefs?.enabled)return;
      const [hub,events,health]=await Promise.all([loadHub(store),store.list('events'),loadHealthSnapshot(store)]);
      for(const item of dueBrowserReminders({tasks:hub.task,events,medLogs:health.logs,leadMinutes:prefs.leadMinutes})){
        const k='tracker-notified:'+item.key;
        try{if(localStorage.getItem(k))continue}catch{if(seen.has(k))continue}
        const body=item.kind==='event'?'An event is coming up. Open Personal Tracker to view it.':'A task is due today. Open Personal Tracker to view it.';
        try{
          const reg='serviceWorker' in navigator?await navigator.serviceWorker.getRegistration():null;
          if(reg?.showNotification)await reg.showNotification('Personal Tracker',{body,tag:item.key,data:{target:item.kind==='event'?'#calendar':'#hub'},icon:'./icons/icon-192.png'});
          else new Notification('Personal Tracker',{body,tag:item.key});
          seen.add(k);try{localStorage.setItem(k,String(Date.now()))}catch{}
        }catch(err){console.warn('Reminder failed',err)}
      }
    }catch(err){console.warn('Reminder check failed',err)}finally{busy=false}
  }
  setInterval(check,60000);window.addEventListener('focus',check);document.addEventListener('visibilitychange',check);check();
}
export const nextDate = (date, repeat) => {
  const day = new Date(`${date || dateNow()}T12:00:00`);
  if (repeat === 'daily') day.setDate(day.getDate() + 1);
  if (repeat === 'weekly') day.setDate(day.getDate() + 7);
  if (repeat === 'biweekly') day.setDate(day.getDate() + 14);
  if(repeat==='monthly'){const originalDay=day.getDate();day.setDate(1);day.setMonth(day.getMonth()+1);const last=new Date(day.getFullYear(),day.getMonth()+1,0).getDate();day.setDate(Math.min(originalDay,last));}
  return `${day.getFullYear()}-${String(day.getMonth()+1).padStart(2,'0')}-${String(day.getDate()).padStart(2,'0')}`;
};
export {loadHub} from '../data/hub-data.js';
export async function collectAlerts(store, hub) {
  const [items, categories, events, defaults] = await Promise.all([
    store.list('items'), store.list('categories'), store.list('events'), store.getSetting('category_tracking_defaults')
  ]);
  const catMap = new Map(categories.map(c=>[c.id,c]));
  const health=await loadHealthSnapshot(store);
  const alerts = [];
  for (const item of items) {
    const meta = hub.tracking[item.id] || {}, fields = categoryFields(defaults,item.category_id);
    const supply=estimateDaysRemaining({item,...health});if(supply&&supply.daysLeft<=7)alerts.push({type:'item',label:item.name,reason:locale().startsWith('es')?'Pocas existencias según el horario':'Low estimated supply',id:item.id});
    for (const reason of attentionFor(item,meta,fields)) alerts.push({ type:'item',label:item.name, reason, id:item.id });
    if (meta.warranty_date && meta.warranty_date >= dateNow() && meta.warranty_date <= nextDate(dateNow(),'monthly')) alerts.push({type:'item', label:item.name, reason:'Warranty ending soon'});
  }
  for (const task of hub.task) if (!task.done && task.due && task.due <= dateNow()) alerts.push({ type:'task',label:task.title,reason:task.due < dateNow()?'Overdue task':'Task due today' });
  const today = dateNow(); const inWeek = addDaysKey(today,7);
  for (const e of events) if (!e.rrule && e.starts_at?.slice(0,10) >= today && e.starts_at?.slice(0,10) <= inWeek) alerts.push({type:'event',label:e.title,reason:'Upcoming event'});
  return {alerts, items, categories:catMap, events};
}
function buildPersonalHub({store, host}) {
  const wrap=h('div',{class:'hub'}), tabs=h('div',{class:'hub-tabs'}), panel=h('div',{class:'hub-panel'});
  wrap.append(tabs,panel);
  let active='alerts',hubSearchQuery='',taskFilter='all'; let hub, context, gamesLibrary, otherMedia;
  const names={alerts:'Alerts',tasks:'Tasks',notes:'Notes',search:'Search',insights:'Insights',timeline:'Activity',review:'Weekly review'};
  host.append(wrap);
  async function reload() {
    hub=await loadHub(store);
    [context,gamesLibrary,otherMedia]=await Promise.all([
      collectAlerts(store,hub),store.getSetting('game_library_v1'),store.getSetting('other_media_library_v1')
    ]);
    draw();
  }
  const button=(label,onclick,style='')=>h('button',{class:`btn small ${style}`,type:'button',onclick},label);
  const empty=msg=>h('p',{class:'hint'},msg);
  const displayDate=(date)=>h('span',{class:'hint'},fmtDate(date));
  function drawTabs(){ tabs.replaceChildren(...Object.keys(names).map(key=>h('button', {class:`btn small ${active===key?'primary':''}`, type:'button',onclick:()=>{active=key;draw();}},t(names[key])))); }
  function editor(type, existing=null) {
    const title=h('input',{type:'text',maxlength:200,value:existing?.title||'',placeholder:type==='expense'?'Expense description':type==='note'?'Note title':'Task name'});
    const body=h('textarea',{rows:5},existing?.body||'');
    const due=h('input',{type:'date',value:existing?.due||dateNow()});
    const amount=h('input',{type:'number',min:0,step:'0.01',value:existing?.amount??''});
    const currency=h('select',{},['MXN','USD','EUR','GBP'].map(k=>h('option',{value:k,selected:k===(existing?.currency||'MXN')},k)));
    const category=h('input',{type:'text',value:existing?.category||'',placeholder:'Category'});
    const repeat=h('select',{},[['none','Does not repeat'],['daily','Every day'],['weekly','Every week'],['biweekly','Every 2 weeks'],['monthly','Every month']].map(([k,label])=>h('option',{value:k,selected:k===(existing?.repeat||'none')},t(label))));
    const fields=h('div',{class:'form'},h('label',{},'Title'),title,
      type==='note'? [h('label',{},'Content'),body]:null,
      type==='task'? [h('label',{},'Due date'),due,h('label',{},t('Repeats')),repeat]:null,
      type==='expense'? [h('label',{},'Date'),due,h('label',{},'Amount'),amount,h('label',{},'Currency'),currency,h('label',{},'Category'),category,h('label',{},'Details'),body]:null);
    const error=h('p',{class:'form-error'});
    fields.append(error);
    const editSheet=openSheet({title:existing?'Edit entry':'Add entry',body:fields,footer:[
      existing?button('Delete',async()=>{
        if (!await confirmDialog({title:'Delete entry?',message:'This cannot be undone.',confirmLabel:'Delete',danger:true})) return;
        await store.remove('settings',keyFor(type,existing.id));editSheet.close();await reload();
      },'danger'):null,
      button('Save',async()=>{
        if (!title.value.trim()) {error.textContent='A title is required.';return;}
        if(type==='expense' && (!Number.isFinite(Number(amount.value))||amount.value===''||Number(amount.value)<0)) {error.textContent='Enter a valid amount.';return;}
        const row={...existing,title:title.value.trim(),body:body.value.trim(),due:due.value,
          repeat:repeat.value,amount:amount.value===''?null:Number(amount.value),currency:currency.value,category:category.value.trim()};
        await store.setSetting(keyFor(type,existing?.id||uuid()),row);
        editSheet.close();await reload();toast('Saved');
      },'primary')
    ]});
  }
  function drawAlerts(){
    const {alerts}=context;
    const es=locale().startsWith('es');
    const msg=(en,spanish)=>es?spanish:en;
    const info=msg('Reminders work only while Personal Tracker is open. They are not guaranteed phone alarms or background push notifications.','Los avisos funcionan solo mientras Personal Tracker esté abierto. No son alarmas garantizadas ni notificaciones en segundo plano.');
    const status=h('p',{class:'hint'},info);
    const controls=h('div',{class:'hub-notify-controls'});
    if(!('Notification' in window)||!window.isSecureContext)controls.append(h('span',{class:'hint'},msg('Notifications unavailable in this browser.','Los avisos no están disponibles en este navegador.')));
    else {
      const lead=h('select',{'aria-label':msg('Minutes before','Minutos antes')},[0,5,10,30,60].map(n=>h('option',{value:n},n+' min')));
      const toggle=button(msg('Enable notifications','Activar avisos'),async()=>{
        const enabled=toggle.dataset.enabled!=='true';
        if(enabled&&await Notification.requestPermission()!=='granted'){status.textContent=msg('Notifications blocked. Check browser settings.','Notificaciones bloqueadas. Revisa la configuración del navegador.');return}
        await store.setSetting(REMINDER_KEY,{enabled,leadMinutes:Number(lead.value)});
        toggle.dataset.enabled=String(enabled);
        toggle.textContent=enabled?msg('Disable notifications','Desactivar avisos'):msg('Enable notifications','Activar avisos');
        status.textContent=enabled?msg('Notifications enabled while the app is open.','Avisos activados mientras la aplicación esté abierta.'):info;
      });
      lead.addEventListener('change',async()=>{
        const p=await store.getSetting(REMINDER_KEY,{enabled:false});
        await store.setSetting(REMINDER_KEY,{...p,leadMinutes:Number(lead.value)});
      });
      controls.append(toggle,h('label',{},msg('Minutes before','Minutos antes')),lead);
      store.getSetting(REMINDER_KEY,{enabled:false,leadMinutes:10}).then(p=>{
        lead.value=String(p?.leadMinutes??10);toggle.dataset.enabled=String(!!p?.enabled);
        if(p?.enabled){toggle.textContent=msg('Disable notifications','Desactivar avisos');status.textContent=msg('Notifications enabled while the app is open.','Avisos activados mientras la aplicación esté abierta.')}
      }).catch(()=>{});
    }
    return [h('h3',{},t('Notification center')),controls,status,
      ...alerts.map(a=>h('button',{class:'hub-row hub-alert-btn',type:'button',onclick:()=>{
        if(a.type==='item'&&a.id){try{sessionStorage.setItem('tracker-open-item',a.id);}catch{};location.hash='#inventory';}
        else if(a.type==='event'){location.hash='#calendar';}
        else if(a.type==='task'){active='tasks';taskFilter='open';draw();}
      }},h('b',{},a.label),h('span',{class:'track-warning'},t(a.reason)))),
      !alerts.length?empty('Nothing needs attention right now.'):null];
  }
  function drawEntries(type){
    const singular=type.slice(0,-1), allRows=[...hub[singular]].sort((a,b)=>String(b.due||'').localeCompare(String(a.due||'')));
    const es=locale().startsWith('es');
    const doneCount=singular==='task'?allRows.filter(x=>x.done).length:0;
    const pct=singular==='task'&&allRows.length?Math.round(doneCount/allRows.length*100):0;
    const rows=singular==='task'
      ? allRows.filter(r=>taskFilter==='open'?!r.done:taskFilter==='done'?Boolean(r.done):true)
      : allRows;
    const taskBar=singular==='task'&&allRows.length?[
      h('div',{class:'hub-task-progress'},
        h('div',{class:'hub-task-progress-head'},
          h('span',{},es?'Progreso de tareas':'Task completion'),
          h('strong',{},`${doneCount} / ${allRows.length} (${pct}%)`)),
        h('div',{class:'hub-progress-track'},h('div',{class:'hub-progress-fill',style:`width:${pct}%`}))),
      h('div',{class:'chip-row'},
        ...[['all',es?'Todas':'All'],['open',es?'Pendientes':'Open'],['done',es?'Completadas':'Completed']].map(([k,lbl])=>
          h('button',{class:`chip${taskFilter===k?' on':''}`,type:'button','aria-pressed':String(taskFilter===k),onclick:()=>{taskFilter=k;draw();}},lbl)))
    ]:[];
    return [h('div',{class:'hub-heading'},h('h3',{},t(names[type])),button('Add',()=>editor(singular), 'primary')),
      ...taskBar,
      ...rows.map(row=>h('div',{class:'hub-row'},
        singular==='task'?h('input',{type:'checkbox',checked:Boolean(row.done),title:'Complete task',onchange:async e=>{
          const completed=e.target.checked;
          const history=Array.isArray(row.habitHistory)?row.habitHistory.slice(-1000):[];
          if(row.repeat&&row.repeat!=='none')history.push({date:row.due||dateNow(),status:completed?'done':'missed'});
          const next=completed&&row.repeat!=='none' ? {...row,due:nextDate(row.due,row.repeat),done:false,habitHistory:history} : {...row,done:completed,habitHistory:history};
          await store.setSetting(keyFor(singular,row.id),next);await reload();
        }}):null,
        h('div',{class:'hub-row-text'},h('b',{},row.title),h('small',{},singular==='expense'?`${Number(row.amount).toLocaleString(locale(),{style:'currency',currency:row.currency||'MXN'})} · ${fmtDate(row.due)}`:singular==='note'?row.body?.slice(0,90):fmtDate(row.due)),
          singular==='task'&&row.repeat&&row.repeat!=='none'?h('small',{class:'habit-strength'},`${es?'Racha':'Habit strength'} · ${Math.round(habitStrength(row.habitHistory,habitFrequency(row.repeat))*100)}%`):null),
        singular==='task'&&row.repeat&&row.repeat!=='none'&&!row.done?h('button',{class:'btn small ghost',type:'button',onclick:async()=>{
          const history=Array.isArray(row.habitHistory)?row.habitHistory.slice(-1000):[];history.push({date:row.due||dateNow(),status:'skip'});
          await store.setSetting(keyFor(singular,row.id),{...row,due:nextDate(row.due,row.repeat),done:false,habitHistory:history});await reload();
        }},es?'Omitir':'Skip'):null,
        button('Edit',()=>editor(singular,row)))),
      !rows.length?empty('No entries yet. Select Add to create one.'):null];
  }
  function drawSearch(){
    const q=h('input',{type:'search',placeholder:t('Search everything'),'aria-label':t('Search everything'),value:hubSearchQuery});
    const results=h('div',{class:'hub-search-results'});
    const all=[
      ...context.items.map(x=>({type:'Pack',title:x.name,detail:x.notes||'',itemId:x.id})),
      ...context.events.map(x=>({type:'Calendar',title:x.title,detail:x.notes||'',eventId:x.id,dateKey:startParts(x).key})),
      ...hub.task.map(x=>({type:'Task',title:x.title,detail:x.body||'',deepLink:{target:'hub',kind:'task',id:x.id}})),
      ...hub.note.map(x=>({type:'Note',title:x.title,detail:x.body||'',deepLink:{target:'hub',kind:'note',id:x.id}})),
      ...hub.expense.map(x=>({type:'Expense',title:x.title,detail:x.category||'',deepLink:{target:'expenses',kind:'expense',id:x.id}})),
      ...(Array.isArray(gamesLibrary?.games)?gamesLibrary.games:[]).map(x=>({type:'Game',title:x.title,detail:x.platform||'',deepLink:{target:'library',kind:'game',id:x.id}})),
      ...['books','films','albums'].flatMap(kind=>(Array.isArray(otherMedia?.[kind])?otherMedia[kind]:[]).map(x=>({type:kind==='books'?'Book':kind==='films'?'Film':'Album',title:x.title,detail:x.creator||'',deepLink:{target:'library',kind,id:x.id}})))
    ];
    function openResult(row){
      if(row.itemId){try{sessionStorage.setItem('tracker-open-item',row.itemId);}catch{};location.hash='#inventory';return;}
      if(row.eventId){window.dispatchEvent(new CustomEvent('tracker-calendar-open',{detail:{eventId:row.eventId,dateKey:row.dateKey}}));location.hash='#calendar';return;}
      if(row.deepLink){
        if(row.deepLink.target==='hub'){active=row.deepLink.kind==='task'?'tasks':'notes';draw();editor(row.deepLink.kind,hub[row.deepLink.kind].find(x=>x.id===row.deepLink.id));return;}
        window.dispatchEvent(new CustomEvent('tracker-search-open',{detail:row.deepLink}));
        location.hash='#'+row.deepLink.target;
      }
    }
    function search(){
      const term=q.value.toLocaleLowerCase().trim();hubSearchQuery=q.value;
      const found=term?all.filter(r=>String(r.title+' '+r.detail+' '+r.type).toLocaleLowerCase().includes(term)).slice(0,100):[];
      replace(results,...found.map(row=>h('button',{class:'hub-row hub-search-result',type:'button',onclick:()=>openResult(row)},h('b',{},row.title),h('span',{class:'hint'},row.type))),
        !found.length?empty(term?'No matching results.':'Type to search items, events, tasks, notes, expenses and media.'):null);
    }
    q.addEventListener('input',search);search();return [h('h3',{},t('Search everything')),q,results];
  }
  function drawInsights(){
    const costs=hub.expense.reduce((n,row)=>n+(row.currency==='MXN'?Number(row.amount)||0:0),0);
    const byCat=new Map();for(const row of context.items){const category=categoryLabel(context.categories.get(row.category_id))||t('Uncategorized');byCat.set(category,(byCat.get(category)||0)+1);}
    const catEntries=[...byCat].sort((a,b)=>b[1]-a[1]);
    const maxCat=Math.max(1,...catEntries.map(([,n])=>n));
    return [h('h3',{},'Insights'),h('div',{class:'hub-insights'},
      ...[['Inventory items',context.items.length],['Tasks open',hub.task.filter(x=>!x.done).length],['Notes',hub.note.length],['Alerts',context.alerts.length],['Expenses tracked (MXN)',costs.toLocaleString('es-MX',{style:'currency',currency:'MXN'})]].map(([label,value])=>h('div',{class:'hub-stat'},h('b',{},value),h('span',{},label)))),
      h('h3',{},'Items by category'),...catEntries.map(([label,count])=>h('div',{class:'hub-insight-row'},h('span',{},label),h('div',{class:'hub-insight-track'},h('div',{class:'hub-insight-fill',style:`width:${Math.round(count/maxCat*100)}%`})),h('b',{},count))),
      empty('Expense totals above include MXN entries only; other currencies are not converted.')];
  }
  function drawTimeline(){
    const es=locale().startsWith('es');
    const rows=[];
    const add=(at,title,kind)=>{
      const ms=Date.parse(at||'');
      if(Number.isFinite(ms)&&title)rows.push({at:new Date(ms).toISOString(),title:String(title),kind});
    };
    for(const item of context.items)add(item.updated_at||item.created_at,item.name,es?'Inventario':'Inventory');
    for(const event of context.events)add(event.updated_at||event.created_at,event.title,es?'Calendario':'Calendar');
    for(const type of ['task','note','expense']){
      for(const row of hub[type])add(row.lastChangedAt,row.title,({task:es?'Tarea':'Task',note:es?'Nota':'Note',expense:es?'Gasto':'Expense'})[type]);
    }
    for(const game of (Array.isArray(gamesLibrary?.games)?gamesLibrary.games:[])){
      add(game.lastOpened,game.title,es?'Juego abierto':'Game opened');
      for(const entry of game.journal||[])add(entry.date,game.title,es?'Diario del juego':'Game journal');
    }
    for(const type of ['books','films','albums']){
      for(const item of (Array.isArray(otherMedia?.[type])?otherMedia[type]:[])){
        for(const entry of item.journal||[])add(entry.date,item.title,es?'Nota de biblioteca':'Library journal');
      }
    }
    rows.sort((a,b)=>b.at.localeCompare(a.at));
    return [h('h3',{},es?'Actividad reciente':'Recent activity'),
      h('p',{class:'hint'},es?'Fechas de cambios y apuntes guardados. No incluye el diario privado.':'Dates of saved changes and journal notes. Private Logs are excluded.'),
      ...rows.slice(0,25).map(row=>h('div',{class:'hub-timeline-row'},
        h('time',{datetime:row.at},new Date(row.at).toLocaleString(locale())),
        h('strong',{},row.title),h('span',{class:'hint'},row.kind))),
      !rows.length?empty(es?'Todavía no hay actividad fechada.':'No dated activity yet.'):null];
  }
  function drawWeeklyReview(){
    const es=locale().startsWith('es');
    const now=new Date();
    const today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
    const since=new Date(now);since.setDate(since.getDate()-6);
    const weekStart=[since.getFullYear(),String(since.getMonth()+1).padStart(2,'0'),String(since.getDate()).padStart(2,'0')].join('-');
    const until=new Date(now);until.setDate(until.getDate()+7);
    const nextWeek=[until.getFullYear(),String(until.getMonth()+1).padStart(2,'0'),String(until.getDate()).padStart(2,'0')].join('-');
    const tasksDone=hub.task.filter(x=>x.done && (x.lastChangedAt||'').slice(0,10)>=weekStart).length;
    const tasksOpen=hub.task.filter(x=>!x.done&&x.due&&x.due<=nextWeek).length;
    const weekCosts=new Map();
    for(const x of hub.expense)if(x.due>=weekStart&&x.due<=today)weekCosts.set(x.currency||'MXN',(weekCosts.get(x.currency||'MXN')||0)+(Number(x.amount)||0));
    const games=(Array.isArray(gamesLibrary?.games)?gamesLibrary.games:[]).filter(x=>(x.lastOpened||'').slice(0,10)>=weekStart&&(x.lastOpened||'').slice(0,10)<=today);
    const upcoming=[...new Map([...groupByDay(context.events,today,nextWeek).values()]
      .flat().map(occ=>[occ.event.id+':'+occ.key,{title:occ.event.title,date:occ.key}])).values()]
      .sort((a,b)=>a.date.localeCompare(b.date));
    return [h('h3',{},es?'Resumen semanal':'Weekly review'),
      h('p',{class:'hint'},(es?'Últimos 7 días,':'Last 7 days,')+' '+weekStart+' – '+today),
      h('div',{class:'hub-insights'},
        ...[[es?'Tareas terminadas':'Tasks completed',tasksDone],[es?'Tareas pendientes':'Tasks due soon',tasksOpen],[es?'Juegos abiertos':'Games opened',games.length],[es?'Próximos eventos':'Upcoming events',upcoming.length]].map(([label,value])=>h('div',{class:'hub-stat'},h('b',{},value),h('span',{},label)))),
      h('h4',{},es?'Gastos por moneda':'Expenses by currency'),
      ...[...weekCosts].map(([currency,total])=>h('p',{},`${currency}: ${total.toLocaleString(locale(),{minimumFractionDigits:2,maximumFractionDigits:2})}`)),
      !weekCosts.size?h('p',{class:'hint'},es?'Sin gastos registrados esta semana.':'No expenses recorded this week.'):null,
      h('h4',{},es?'Juegos recientes':'Recently opened games'),
      ...games.slice(0,8).map(x=>h('p',{},x.title)),
      !games.length?h('p',{class:'hint'},es?'No hay juegos abiertos recientemente.':'No recently opened games.'):null,
      h('h4',{},es?'Próximos eventos':'Coming up'),
      ...upcoming.slice(0,8).map(x=>h('p',{},x.date+' · '+x.title)),
      h('p',{class:'hint'},es?'El resumen usa registros existentes. No rastrea el tiempo de juego real ni convierte monedas.':'This uses existing records. It does not measure actual playtime or convert currencies.')];
  }
  function draw(){drawTabs();replace(panel,...(active==='alerts'?drawAlerts():active==='search'?drawSearch():active==='insights'?drawInsights():active==='timeline'?drawTimeline():active==='review'?drawWeeklyReview():drawEntries(active)));}
  reload().catch(error=>replace(panel,h('p',{class:'form-error'},error.message)));
  return {refresh:reload,openEntry(type,id){
    if(!['task','note'].includes(type)||typeof id!=='string')return false;
    const entry=hub?.[type]?.find(row=>row.id===id);
    if(!entry)return false;
    active=type==='task'?'tasks':'notes';
    draw();
    editor(type,entry);
    return true;
  }};
}

// Standalone full-window hub. The former side drawer now redirects here.
export function createPersonalHubView({store}) {
  const el=h('section',{class:'view hub-view'});
  let controller=null,pending=null;
  window.addEventListener('tracker-search-open',event=>{
    if(event.detail?.target==='hub'&&['task','note'].includes(event.detail.kind))
      pending={kind:event.detail.kind,id:event.detail.id};
  });
  return {el,async mount(){if(!controller) controller=buildPersonalHub({store,host:el});},
    async show(){
      await controller?.refresh();
      if(pending){const {kind,id}=pending;pending=null;controller?.openEntry(kind,id);}
    }};
}
export function openPersonalHub() { location.hash='#hub'; }

