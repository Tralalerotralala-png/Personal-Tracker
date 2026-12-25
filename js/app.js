const openMedications=async (...args)=>(await import('./ui/medications.js')).openMedications(...args);
// App shell: header, navigation, sign-in gate, sync indicator, service worker.
import { initData, readRuntimeConfig, saveRuntimeConfig, clearRuntimeConfig } from './data/app-data.js';
import { startTranslations, t, locale, language } from './ui/language.js';
import {normalizeRoute,resolveRoute,orderedNavRoutes,readNavOrder,persistNavOrder,createViewMountController} from './ui/navigation.js';
document.documentElement.lang = locale();
import { createPhotos } from './photos.js';
import { h, toast, openSheet, replace, confirmDialog } from './ui/dom.js';
import { glyphSvg, weatherGlyph, weatherIconSvg, navGlyphSvg, packAppearance, PACK_SHAPES, PACK_COLORS } from './ui/pixel-icon.js';
import { normalizeIconStyle, currentIconStyle, kubaiIconSvg, installKubaiMotion } from './ui/kubai-icons.js';
import { createMudView } from './ui/mud.js';
import { createCalendarView } from './ui/calendar.js';
import { createWeatherService } from './weather/service.js';
import { createFeedService } from './feed/service.js';
import { feedProxyAuthHeaders } from './feed/sources.js';
import { createOverviewView } from './ui/overview.js';
import { createAudioPlayer } from './ui/audio-player.js';
import { createCloudMusicService } from './audio-cloud.js';
import { moonPhaseSvg } from './weather/moon-phase.js';
import { skyLighting } from './weather/environment.js';
import { skyEventIconSvg } from './weather/sky-events.js';
import { createGameBackupService } from './game-backups.js';
import { createLogin } from './ui/login.js';
const openSettings=async args=>(await import('./ui/settings.js')).openSettings(args);
const openQuickCapture=async args=>(await import('./ui/quick-capture.js')).openQuickCapture(args);
import { exportAll, downloadBackup } from './data/backup.js';
import { getSyncConflicts, exportSyncConflicts, dismissSyncConflict, conflictLabel, newConflictKeys, conflictDifferences, canReviewSyncConflict, canRestoreSyncConflict } from './data/conflicts.js';
import { startParts } from './calendar/recurrence.js';
import { startAutomaticLibraryWiki } from './data/library-wiki-fetch.js';

const hubModule=()=>import('./ui/personal-hub.js');
const loadHub=async store=>(await hubModule()).loadHub(store);
const openPersonalHub=async options=>(await hubModule()).openPersonalHub(options);
const startBrowserReminders=async store=>(await hubModule()).startBrowserReminders(store);

function lazyView(load,create){
 const placeholder=h('section',{class:'view lazy-view',hidden:true,'aria-busy':'true'});
 let instance=null;
 return {
  get el(){return instance?.el||placeholder;},
  async mount(){
   if(!instance){instance=create(await load());instance.el.hidden=placeholder.hidden;instance.el.dataset.view=placeholder.dataset.view;placeholder.replaceWith(instance.el);}
   await instance.mount?.();
  },
  show(...args){return instance?.show?.(...args);},
  hide(...args){return instance?.hide?.(...args);},
 };
}

// Shared recovery form for both startup failures and the signed-out screen.
function cloudRecoveryForm(existing={}){
  const url=h('input',{type:'url',value:existing?.SUPABASE_URL||'',placeholder:'https://YOUR-PROJECT.supabase.co',autocomplete:'off',required:true});
  const key=h('input',{type:'password',value:existing?.SUPABASE_ANON_KEY||'',placeholder:language()==='es'?'Clave pública o anon':'Publishable or anon key',autocomplete:'off',required:true});
  const ai=h('input',{type:'checkbox',checked:existing?.ENABLE_AI_ICONS===true});
  const feedProxy=h('input',{type:'checkbox',checked:existing?.ENABLE_FEED_PROXY===true});
  const esRecovery=language()==='es';
  const tr=(en,es)=>esRecovery?es:en;
  const status=h('p',{class:'hint',role:'alert'});
  return h('form',{class:'form',onsubmit:event=>{
    event.preventDefault();
    try{
    saveRuntimeConfig({SUPABASE_URL:url.value,SUPABASE_ANON_KEY:key.value,ALLOW_NEW_USER:existing?.ALLOW_NEW_USER===true,
      ENABLE_AI_ICONS:ai.checked,ENABLE_FEED_PROXY:feedProxy.checked});
    location.reload();
    }catch(error){status.textContent=error.message;}
  }},h('p',{},tr('Reconnect to your existing Supabase project. This does not erase your account cache or pending uploads.','Vuelve a conectar tu proyecto de Supabase. No se borrarán los datos locales de tu cuenta ni las cargas pendientes.')),
    h('label',{},tr('Supabase project URL','URL del proyecto Supabase'),url),h('label',{},tr('Publishable / anon key','Clave pública / anon'),key),
    h('label',{class:'check-row'},ai,esRecovery?'Iconos IA (opcional)':'AI icons (optional)'),
    h('label',{class:'check-row'},feedProxy,esRecovery?'Proxy de noticias (opcional)':'Feed proxy (optional)'),
    h('button',{class:'btn primary',type:'submit'},esRecovery?'Reconectar sincronización':'Reconnect cloud sync'),readRuntimeConfig()?h('button',{class:'btn',type:'button',onclick:()=>{if(!window.confirm(tr('Clear the saved connection and use local mode? Your account cache and pending uploads will not be deleted.','¿Borrar la conexión guardada y usar el modo local? No se eliminarán los datos de tu cuenta ni las cargas pendientes.')))return;clearRuntimeConfig();location.reload();}},tr('Clear saved connection / Use local mode','Borrar conexión / Usar modo local')):null,status);
}
const root = document.getElementById('app');
let ctx;
try {
  ctx = await initData();
} catch (err) {
  // A previously connected installation must not silently open local sample
  // data when its deployment config disappears. Recover on this screen instead.
  const fatal=h('div',{class:'fatal'},
    h('h1',{},'The app could not start'),h('p',{},err.message));
  if(err.code==='TRACKER_CLOUD_CONFIG_MISSING'||readRuntimeConfig()){
    fatal.append(cloudRecoveryForm(readRuntimeConfig()));
  }else fatal.append(h('p',{class:'hint'},'Reload the page. If it keeps happening, your browser may be blocking local storage.'));
  root.replaceChildren(fatal);
  throw err;
}
const { mode, store, auth, client } = ctx;
// Signed-out shell never constructs private views, reminders or global shortcuts.
if(mode==='cloud'&&!store){
  const login=createLogin({auth});root.replaceChildren(login.el);
  if(ctx.accessError)login.el.append(h('p',{class:'hint'},ctx.accessError));
  const connection=h('details',{class:'cloud-setup-details'},
    h('summary',{},language()==='es'?'Cambiar conexión a la nube':'Change cloud connection'),
    cloudRecoveryForm(ctx.config));
  // Keep this outside the existing sign-in form (nested forms are invalid).
  login.el.querySelector('.login-card')?.after(connection);
  auth.onAuthChange((event,session)=>{if(event!=='INITIAL_SESSION'&&session)location.reload();});
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
}else{
const photos = createPhotos({ store, client });
startAutomaticLibraryWiki(store);
const gameBackups = client ? createGameBackupService({store,client}) : null;
const cloudMusic = client && mode==='cloud' ? createCloudMusicService({store,client}) : null;
const weather = createWeatherService({ store });
// Signed-in requests to this project's feed proxy carry the session token.
// A third-party or mistyped proxy must never receive that token.
const proxyHeaders = auth ? async (proxyUrl) => {
  const session = await auth.getSession();
  return feedProxyAuthHeaders({
    proxyUrl,
    supabaseUrl: ctx.config?.SUPABASE_URL,
    session,
    anonKey: ctx.config?.SUPABASE_ANON_KEY,
  });
} : undefined;
const feed = createFeedService({ store, proxyHeaders });
const proxySuggestion = ctx.config?.ENABLE_FEED_PROXY === true && ctx.config?.SUPABASE_URL && !/YOUR-/i.test(ctx.config.SUPABASE_URL)
  ? `${ctx.config.SUPABASE_URL.replace(/\/$/, '')}/functions/v1/feed-proxy?url={url}` : null;

// ---- display settings ------------------------------------------------------------
async function applyDisplay() {
  const ui = await store.getSetting('ui');
  document.documentElement.classList.toggle('scanlines', Boolean(ui?.scanlines));
  const valid = s => /^#[0-9a-fA-F]{6}$/.test(s || '');
  document.documentElement.dataset.theme = ui?.theme_preset || 'classic';
  document.documentElement.dataset.layoutWidth = ui?.layout_width || 'adaptive';
  const accent=valid(ui?.accent_color)?ui.accent_color:'#43b9ad';
  document.documentElement.style.setProperty('--accent',accent);
  const luminance=hex=>{
    const channels=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
  };
  const contrast=(a,b)=>{const light=Math.max(luminance(a),luminance(b)),dark=Math.min(luminance(a),luminance(b));return(light+.05)/(dark+.05);};
  document.documentElement.style.setProperty('--accent-ink',contrast(accent,'#101010')>=contrast(accent,'#ffffff')?'#101010':'#ffffff');
  const background=valid(ui?.background_color)?ui.background_color:'#17130f';
  const colorMode=luminance(background)>.5?'light':'dark';
  document.documentElement.dataset.colorMode=colorMode;
  document.documentElement.style.colorScheme=colorMode;
  for (const [key, cssName, fallback] of [
    ['background_color','--bg','#17130f'], ['panel_color','--panel','#231c15'],
    ['panel_secondary_color','--panel-2','#2e251c'], ['text_color','--ink','#eadfc4'],
    ['muted_color','--ink-dim','#a39475'], ['border_color','--edge','#4a3b2a']
  ]) document.documentElement.style.setProperty(cssName, valid(ui?.[key]) ? ui[key] : fallback);
  document.documentElement.style.setProperty('--panel-opacity', `${Math.max(.65,Math.min(1,Number(ui?.panel_opacity) || 1))}`);
  document.documentElement.classList.toggle('reduce-animations', Boolean(ui?.reduce_animations));
  document.documentElement.dataset.spriteMotion=['static','subtle','lively'].includes(ui?.sprite_motion)?ui.sprite_motion:'subtle';
  const previousIconStyle=document.documentElement.dataset.iconStyle;
  document.documentElement.dataset.iconStyle=normalizeIconStyle(ui?.icon_style);
  if(previousIconStyle!==document.documentElement.dataset.iconStyle)window.dispatchEvent(new Event('tracker-icon-style-change'));
  window.dispatchEvent(new Event('tracker-kubai-motion-refresh'));
  const previousSpriteStyle=document.documentElement.dataset.spriteStyle;
  document.documentElement.dataset.spriteStyle=ui?.sprite_style==='flat'?'flat':'stack';
  if(previousSpriteStyle&&previousSpriteStyle!==document.documentElement.dataset.spriteStyle)
    window.dispatchEvent(new Event('tracker-sprite-style-change'));
}
applyDisplay();
window.addEventListener('tracker-theme-refresh', applyDisplay);
window.addEventListener('tracker-clock-settings',async()=>{if(document.querySelector('.clock-customizer-sheet[open]'))return;const [ui,{createAnalogClockSettings}]=await Promise.all([store.getSetting('ui'),import('./ui/settings.js')]);const sheet=openSheet({title:t('Analog clock'),body:createAnalogClockSettings(store,ui)});sheet.el.classList.add('clock-customizer-sheet');});

// ---- sync indicator ----------------------------------------------------------------
let photoStatus={pending:0,error:null},conflictCount=0,warningLoad=0;
let knownConflictKeys=new Set(),acknowledgedConflictKeys=new Set();
const conflictBanner=h('div',{class:'banner warn sync-conflict-banner',role:'status',hidden:true});
function updateConflictBanner(conflicts){
  const keys=new Set(conflicts.map(c=>c.key));
  const fresh=newConflictKeys(knownConflictKeys,conflicts);
  const unreviewed=newConflictKeys(acknowledgedConflictKeys,conflicts);
  knownConflictKeys=keys;
  acknowledgedConflictKeys=new Set([...acknowledgedConflictKeys].filter(key=>keys.has(key)));
  if(fresh.length)toast(t('An older edit was kept only on this device — review in Sync'));
  conflictBanner.hidden=!unreviewed.length;
  if(!unreviewed.length)return;
  replace(conflictBanner,h('span',{},t('An older edit was kept only on this device — review in Sync')),
    h('div',{class:'inline-actions'},
    h('button',{class:'btn small',type:'button',onclick:()=>{void showSyncInfo();}},t('Review conflicts')),
    h('button',{class:'btn small ghost',type:'button',onclick:()=>{acknowledgedConflictKeys=new Set(keys);conflictBanner.hidden=true;}},t('Dismiss'))));
}
async function refreshPendingWarnings(){
  const version=++warningLoad;
  const [photosState,conflicts]=await Promise.all([photos.queueStatus(),getSyncConflicts(store)]);
  if(version!==warningLoad)return;
  photoStatus=photosState;
  conflictCount=conflicts.length;
  updateConflictBanner(conflicts);
  renderPill(mode==='cloud'?store.sync.getStatus():{state:'local'});
}
photos.subscribe(()=>{void refreshPendingWarnings().catch(console.warn);});
const SYNC_TEXT = {
  idle: 'Ready', syncing: 'Syncing', synced: 'Synced', offline: 'Offline',
  unreachable: "Can't reach database", 'auth-required': 'Sign in', error: 'Needs attention', local: 'Local',
};
function syncStatus() {
  if (store.adapter.kind === 'memory') return 'Temporary session: browser storage is unavailable. Changes can disappear when this page reloads. Export your records now.';
  if (mode === 'local') return 'Data is stored on this device only.';
  const s = store.sync.getStatus();
  const bits = [SYNC_TEXT[s.state] ?? s.state];
  if (s.pending) bits.push(`${s.pending} change${s.pending === 1 ? '' : 's'} waiting to upload`);
  if (photoStatus.pending) bits.push(`${photoStatus.pending} photo${photoStatus.pending===1?'':'s'} waiting to upload`);
  if (conflictCount) bits.push(`${conflictCount} device conflict cop${conflictCount===1?'y':'ies'} saved for review`);
  if (s.lastSyncAt) bits.push(`last synced ${new Date(s.lastSyncAt).toLocaleTimeString()}`);
  return `${bits.join('. ')}.`;
}

const pill = h('button', { class: 'pill', type: 'button', onclick: showSyncInfo,'aria-label':'Synchronization status','aria-live':'polite' });
function renderPill(s) {
  if (store.adapter.kind === 'memory') {
    pill.className = 'pill s-error';
    pill.textContent = locale().startsWith('es') ? 'Sesión temporal' : 'Temporary session';
    pill.setAttribute('aria-label', 'Temporary session: data may be lost after reload');
    return;
  }
  const state = mode === 'local' ? 'local' : s.state;
  pill.className = `pill s-${state}`;
  pill.textContent = SYNC_TEXT[state] ?? state;
  if (mode === 'cloud' && s.pending && state !== 'synced') pill.textContent += ` (${s.pending})`;
  if(mode==='cloud'&&photoStatus.pending){
    pill.className='pill s-error';
    pill.textContent=(s.pending?'Sync and photos pending':'Photos pending')+` (${photoStatus.pending})`;
  }
  if(conflictCount){pill.className='pill s-error';pill.textContent+=` · ${conflictCount} ${t('conflicts')}`; }
}
function reviewSyncConflict(item,onResolve){
  const label=(en,es)=>language()==='es'?es:en;
  const deviceTitle=label('Saved device edit','Edición guardada del dispositivo');
  const cloudTitle=label('Latest downloaded cloud version','Última versión descargada de la nube');
  const body=h('div',{class:'sync-review'});
  const status=h('p',{role:'status',class:'hint'});
  const sheet=openSheet({title:conflictLabel(item)||t('Review conflicts'),size:'sync-review-sheet',body});
  const edited=row=>row?.updated_at?new Date(row.updated_at).toLocaleString(locale()):label('Unknown edit time','Hora de edición desconocida');
  function display(value){
    if(value===undefined)return label('Field absent','Campo ausente');
    if(value===null)return label('Empty','Vacío');
    if(typeof value==='string'&&/^(data:|[A-Za-z0-9+/=]{300,}$)/.test(value))
      return label('Encoded data','Datos codificados');
    return typeof value==='string'?(value||label('Empty','Vacío')):JSON.stringify(value,null,2);
  }
  async function render(){
    replace(body,h('p',{role:'status'},label('Loading versions…','Cargando versiones…')));
    const comparable=canReviewSyncConflict(item);
    const [current,pending]=comparable?await Promise.all([
      store.get(item.table,item.id,{includeDeleted:true}),store.adapter.get('outbox',item.table+':'+item.id)
    ]):[];
    const ready=current?.synced_at&&current.synced_at!==item.local?.synced_at&&!pending;
    const differences=ready?conflictDifferences(item.table,item.local,current):[];
    if(ready&&!differences.length){
      await dismissSyncConflict(store,item.key);
      sheet.close();onResolve();return;
    }
    const protectedRecord=comparable&&!canRestoreSyncConflict(item);
    const detail=differences.map(({path,device,current})=>h('div',{class:'sync-review-change'},
      h('h3',{},path.join(' / ')),
      ...[[deviceTitle,device],[cloudTitle,current]].map(([title,value])=>h('div',{},
        h('strong',{},title),h('pre',{},path[0]==='deleted_at'
          ?(value?label('Deleted','Eliminado'):label('Active','Activo'))
          :(protectedRecord?label('Encrypted journal data','Datos cifrados del diario'):display(value)))))));
    const keep=h('button',{class:'btn',type:'button',onclick:()=>choose(false)},ready
      ?label('Keep cloud version','Conservar versión de la nube'):label('Discard saved edit','Descartar edición guardada'));
    const restore=h('button',{class:'btn primary',type:'button',onclick:()=>choose(true)},
      item.local?.deleted_at?label('Apply device deletion','Aplicar eliminación del dispositivo'):label('Restore device edit','Restaurar edición del dispositivo'));
    const actions=h('div',{class:'inline-actions'},keep,ready&&!protectedRecord?restore:null);
    async function choose(useDevice){
      keep.disabled=restore.disabled=true;
      try{
        const confirmed=await confirmDialog({
          title:useDevice?restore.textContent:keep.textContent,
          message:useDevice?label('This replaces the entire record with the saved device version and queues it for sync.','Esto reemplaza todo el registro con la versión guardada y lo pone en cola para sincronizar.'):
            label('This permanently discards the saved device edit.','Esto descarta permanentemente la edición guardada.'),
          confirmLabel:useDevice?restore.textContent:keep.textContent,danger:true
        });
        if(!confirmed)return;
        const done=useDevice?await store.restoreSyncConflict(item.key,current):await dismissSyncConflict(store,item.key);
        if(!done){
          await render();
          status.textContent=label('The record changed. Review the updated comparison before choosing again.','El registro cambió. Revisa la comparación actualizada antes de volver a elegir.');
          return;
        }
        sheet.close();onResolve();
        toast(useDevice?label('Device edit queued for sync.','Edición del dispositivo en cola.'):label('Saved edit discarded.','Edición guardada descartada.'));
      }catch(error){status.textContent=label('Could not resolve this conflict.','No se pudo resolver este conflicto.');console.warn(error);}
      finally{keep.disabled=restore.disabled=false;}
    }
    replace(body,h('p',{class:'hint'},item.table),
      h('div',{class:'sync-review-versions'},h('p',{},h('strong',{},deviceTitle),h('br'),edited(item.local)),
        h('p',{},h('strong',{},cloudTitle),h('br'),ready?edited(current):label('Unavailable','No disponible'))),
      ready?(detail.length?detail:h('p',{},label('Both versions contain the same values.','Ambas versiones contienen los mismos valores.'))):
        h('p',{},label('Sync first to download the cloud version or finish uploading pending edits, then reopen this comparison.','Sincroniza para descargar la versión de la nube o terminar de subir cambios pendientes y vuelve a abrir la comparación.')),
      protectedRecord?h('p',{class:'hint'},label('Use the private journal to restore encrypted records.','Usa el diario privado para restaurar registros cifrados.')):null,
      actions,status);
  }
  void render().catch(()=>replace(body,h('p',{role:'alert'},t('Conflict details unavailable.'))));
}

async function showSyncInfo() {
  if (store.adapter.kind === 'memory') {
    const body = h('p', { class: 'prose', role: 'alert' },
      'Browser storage is blocked or unavailable. This temporary session will disappear after a reload or closed tab. If online, some cloud writes may have synced, but pending writes may be lost. Download a structured backup now; photos, audio, and game backup files are not included.');
    openSheet({ title: 'Temporary session', size: 'small', body,
      footer: [h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        try { downloadBackup(await exportAll(store)); }
        catch (error) { toast('Could not export temporary data: ' + error.message); }
      } }, 'Download backup')] });
    return;
  }
  if (mode === 'local') { toast('Data is stored on this device only'); return; }
  const s = store.sync.getStatus();
  const body = [h('p', { class: 'prose' }, syncStatus())];
  const queue=h('div',{class:'sync-queue-details',role:'status'},h('p',{class:'hint'},'Checking queued changes…'));
  store.adapter.getAll('outbox').then(entries=>{
    queue.replaceChildren(h('h3',{},'Pending device changes ('+entries.length+')'),
      entries.length?h('ul',{},entries.slice(0,40).map(x=>h('li',{},x.table+' / '+x.id+(x.failedFor?' — rejected: '+(x.error||'validation error'):' — waiting to sync')))):h('p',{class:'hint'},'No pending uploads.'),
      entries.length>40?h('small',{},(entries.length-40)+' more changes not shown'):null);
  }).catch(()=>queue.replaceChildren(h('p',{class:'hint'},'Queue details unavailable.')));
  body.push(queue);
  if(photoStatus.pending)body.push(h('p',{class:'prose',role:'status'},
    `${photoStatus.pending} photo upload(s) are still pending. Cloud records may be synced even when the images are not visible on other devices. `+
    (photoStatus.error?'Last upload error: '+photoStatus.error:'Keep this device online and retry before clearing browser storage.')));
  let conflicts=[];
  try{conflicts=await getSyncConflicts(store);}catch{body.push(h('p',{class:'hint'},t('Conflict details unavailable.')));}
  if(conflicts.length){
    const list=h('ul',{class:'sync-conflict-list'});
    const section=h('section',{},h('h3',{},t('Review conflicts')),list,
      h('button',{class:'btn small',type:'button',onclick:async()=>{
        try{downloadBackup(await exportSyncConflicts(store),'personal-tracker-sync-conflicts.json');}
        catch{toast(t('Could not export conflicting edits'));}
      }},t('Export conflicting edits')));
    const resolved=row=>{
      row.remove();
      if(!list.childElementCount)section.remove();
      void refreshPendingWarnings().catch(console.warn);
    };
    for(const item of conflicts){
      const row=h('li',{},h('strong',{},conflictLabel(item)||item.table),
        h('p',{class:'hint'},new Date(item.savedAt).toLocaleString(locale())),
        h('button',{class:'btn small',type:'button',onclick:()=>reviewSyncConflict(item,()=>resolved(row))},
          language()==='es'?'Comparar versiones':'Compare versions'));
      list.append(row);
    }
    body.push(section);
  }
  if (s.error) body.push(h('p', { class: 'prose' }, `Details: ${s.error}`));
  if (s.state === 'unreachable') {
    body.push(h('p', { class: 'prose' },
      'The database is not responding. Free Supabase projects pause after a week with no activity. Open the Supabase dashboard, find your project and choose Restore. Your changes are safe on this device and will upload afterwards.'));
  }
  if (s.state === 'offline') body.push(h('p', { class: 'prose' }, 'You can keep working. Changes upload when the connection returns.'));
  openSheet({ title: 'Sync', size: 'small', body,
    footer: [h('span', { class: 'spacer' }), h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      try{
        await store.sync.syncNow();
        await photos.flushQueue();
        await refreshPendingWarnings();
        toast(photoStatus.pending?'Records checked; photos still waiting to upload':'Sync check complete');
      }catch(error){toast('Could not complete sync: '+error.message);}
    } }, 'Sync records and photos')] });
  for(const item of conflicts)acknowledgedConflictKeys.add(item.key);
  conflictBanner.hidden=[...knownConflictKeys].every(key=>acknowledgedConflictKeys.has(key));
}
renderPill(mode === 'cloud' ? store.sync.getStatus() : { state: 'local' });
void refreshPendingWarnings().catch(console.warn);

store.subscribe((e) => {
  if (e.type === 'sync') {
    renderPill(e.status);
    if (e.status.state === 'synced') void photos.flushQueue().catch(console.warn);
    void refreshPendingWarnings().catch(console.warn);
  }
  if (e.type === 'change' && e.tables?.includes('settings')) applyDisplay();
  if(e.type==='change')void refreshPendingWarnings().catch(console.warn);
});
window.addEventListener('online', () => { void photos.flushQueue().catch(console.warn); });

// ---- views -----------------------------------------------------------------------------
const inventory = lazyView(()=>import('./ui/inventory.js'),mod=>mod.createInventoryView({ store, photos, auth, config: ctx.config }));
const mud = createMudView({ store, weather });
const calendar = createCalendarView({ store, weather });
const feedView = lazyView(()=>import('./ui/feed.js'),mod=>mod.createFeedView({ store, feed, proxySuggestion }));
const audioPlayer = createAudioPlayer({ store, cloudMusic });
const overview = createOverviewView({ store, ctx: { store, weather, feed, audioPlayer } });
const diary = lazyView(()=>import('./ui/dream-diary.js'),mod=>mod.createDreamDiaryView({ store }));
const library = lazyView(()=>import('./ui/media-library.js'),mod=>mod.createMediaLibraryView({ store, backups:gameBackups, music:cloudMusic, audioPlayer, client }));
const hubView = lazyView(hubModule,mod=>mod.createPersonalHubView({ store }));
const expensesView = lazyView(()=>import('./ui/expenses.js'),mod=>mod.createExpensesView({ store }));
const VIEWS = {
  inventory,
  mud,
  calendar,
  feed: feedView,
  overview,
  diary,
  library,
  hub: hubView,
  expenses: expensesView,
};
const NAV=orderedNavRoutes(readNavOrder());

const main = h('main', { id: 'main', tabindex: '-1' });
for (const [key, view] of Object.entries(VIEWS)) { view.el.hidden = true; if(!view.lazy)view.el.dataset.view = key; main.append(view.el); }

main.prepend(conflictBanner);
const fontChoices = { pixel: "'Pixelify Sans', ui-monospace, monospace", clean: "system-ui, 'Segoe UI', sans-serif", mono: "Consolas, 'Courier New', monospace" };
function applyTypography() {
  let font='clean',size=16;
  try{font=localStorage.getItem('tracker-font-v1')||font;size=Math.max(14,Math.min(21,Number(localStorage.getItem('tracker-font-size-v1'))||16));}catch{}
  document.documentElement.style.setProperty('--font', fontChoices[font] || fontChoices.clean);
  document.documentElement.style.fontSize = `${size}px`;
}
applyTypography();
window.addEventListener('tracker-display-change', applyTypography);
// The Library route is a media shelf (books + vinyl), while its Games tab
// uses the separate controller art. User-selected alternate nav glyphs still win.
const libraryNavArt=()=>h('img',{class:'library-nav-art',src:'./icons/library-media-pixel.png',
 width:72,height:72,alt:'',decoding:'async',onerror:e=>{
  e.currentTarget.parentElement.innerHTML=navGlyphSvg('games');
 }});
const navButtons = NAV.map(([key, label, glyph]) => h('a', { class: 'slot', href: `#${key}`, 'data-route': key },
  h('span',key==='library'?{class:'slot-icon'}:{class:'slot-icon',html:navGlyphSvg(key==='hub'?'hub':glyph)},
   key==='library'?libraryNavArt():null), h('span', { class: 'slot-label' }, label)));
const packNav=navButtons.find(n=>n.dataset.route==='inventory');
const packIcon=packNav?.querySelector('.slot-icon');
const PACK_KEY='tracker-pack-appearance-v1';
const readPack=()=>{try{return packAppearance(JSON.parse(localStorage.getItem(PACK_KEY)||'{}'));}catch{return packAppearance();}};
let packSheet=null;
function refreshPackIcon(){
 if(!packIcon)return;
 const appearance=readPack(),original=packAppearance();
 const custom=appearance.shape!==original.shape||appearance.color!==original.color;
 packIcon.innerHTML=(!custom&&kubaiIconSvg('pack',currentIconStyle()))||navGlyphSvg('pack',appearance);
}
function customizePack(){
 if(packSheet)return;
 let draft=readPack();const es=language()==='es',tr=(a,b)=>es?b:a;
 const preview=h('div',{class:'pack-icon-preview'}),choices=h('div',{class:'pack-icon-choices'}),colors=h('div',{class:'pack-color-choices'});
 const picker=h('input',{type:'color',value:draft.color,'aria-label':tr('Custom backpack color','Color personalizado de mochila')});
 const names=[['Classic','Clásica'],['Rucksack','Excursionismo'],['Satchel','Bolso'],['Tactical','Táctica'],['Rolltop','Mochila enrollable'],['Messenger','Mensajero']];
 function draw(){preview.innerHTML=navGlyphSvg('pack',draft);picker.value=draft.color;choices.replaceChildren(...PACK_SHAPES.map((shape,i)=>h('button',{class:'btn pack-shape-choice'+(draft.shape===shape?' primary':''),type:'button','aria-pressed':String(draft.shape===shape),onclick:()=>{draft={...draft,shape};draw();}},h('span',{html:navGlyphSvg('pack',{...draft,shape})}),tr(...names[i]))));colors.replaceChildren(...PACK_COLORS.map(color=>{const b=h('button',{class:'pack-swatch',type:'button','aria-label':color,'aria-pressed':String(color===draft.color),onclick:()=>{draft={...draft,color};draw();}});b.style.backgroundColor=color;return b;}));}
 picker.oninput=()=>{draft={...draft,color:picker.value};draw();};draw();
 packSheet=openSheet({title:tr('Customize backpack','Personalizar mochila'),body:[preview,choices,h('label',{},tr('Color','Color')),colors,picker],footer:[h('button',{class:'btn',type:'button',onclick:()=>{draft=packAppearance();draw();}},tr('Reset','Restablecer')),h('button',{class:'btn primary',type:'button',onclick:()=>{try{localStorage.setItem(PACK_KEY,JSON.stringify(packAppearance(draft)));refreshPackIcon();packSheet?.close();}catch{toast(tr('Could not save appearance','No se pudo guardar la apariencia'));}}},tr('Save','Guardar'))],onClose:()=>{packSheet=null;}});
}
refreshPackIcon();
if(packNav){packNav.title='Double-click or right-click to customize backpack';packNav.addEventListener('dblclick',e=>{e.preventDefault();customizePack();});packNav.addEventListener('contextmenu',e=>{e.preventDefault();customizePack();});packNav.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.shiftKey){e.preventDefault();customizePack();}});}
window.addEventListener('tracker-customize-pack',customizePack);
// Every other section can use an alternate 32 px pixel icon and color. These
// device-local preferences never alter route names, links, or cloud records.
const NAV_ICON_KEY='tracker-nav-icon-choices-v1';
const NAV_ICON_GLYPHS=['board','weather','calendar','feed','moon','games','hub','expenses','gear','pack'];
const validNavColor=value=>/^#[0-9a-f]{6}$/i.test(value||'');
const readNavIconChoices=()=>{
 try{
  const value=JSON.parse(localStorage.getItem(NAV_ICON_KEY)||'{}');
  if(!value||typeof value!=='object'||Array.isArray(value))return {};
  if(value.games&&!value.library)value.library=value.games;
  return Object.fromEntries(Object.entries(value).filter(([route,choice])=>
   route!=='inventory'&&NAV.some(([key])=>key===route)
   &&NAV_ICON_GLYPHS.includes(choice?.glyph)&&validNavColor(choice?.color)));
 }catch{return {};}
};
const customNavIcon=route=>readNavIconChoices()[route]||null;
function applyNavIconChoices(){
 const choices=readNavIconChoices();
 for(const [route,,glyph] of NAV){
  if(route==='inventory')continue; // the backpack has its own compatible picker
  const el=navButtons.find(x=>x.dataset.route===route)?.querySelector('.slot-icon');
  if(!el)continue;
  const alt=choices[route];
  if(alt){el.innerHTML=navGlyphSvg(alt.glyph,alt);el.style.color=alt.color;}
  else{
   el.style.removeProperty('color');
   if(route==='mud'||route==='diary')continue;
   const key=route==='hub'?'hub':glyph;
   const modern=kubaiIconSvg(key,currentIconStyle());
   if(modern)el.innerHTML=modern;
   else if(route==='library')el.replaceChildren(libraryNavArt());
   else el.innerHTML=navGlyphSvg(key);
  }
 }
}
function customizeNavigationIcon(initialRoute='overview'){
 const alternateRoutes=NAV.filter(([key])=>key!=='inventory');
 const es=locale().startsWith('es'),tr=(en,sp)=>es?sp:en;
 const pending={...readNavIconChoices()};
 const routeSelect=h('select',{'aria-label':tr('Section to customize','Sección para personalizar')},
   alternateRoutes.map(([key,name])=>h('option',{value:key,selected:key===initialRoute},t(name))));
 const glyphSelect=h('select',{'aria-label':tr('Alternate icon','Icono alternativo')},
   [h('option',{value:'default'},tr('Live/default icon','Icono normal')),...NAV_ICON_GLYPHS.map(value=>h('option',{value},value))]);
 const color=h('input',{type:'color',value:'#509e85','aria-label':tr('Icon color','Color del icono')});
 const preview=h('div',{class:'nav-icon-preview'});
 const explain=h('p',{class:'hint'},tr('Choosing an alternate for Weather or Logs replaces its live weather or moon symbol until reset.','Elegir otro icono para Clima o Registros reemplaza su símbolo dinámico hasta restablecerlo.'));
 function draw(){
  const route=routeSelect.value;
  const selected=pending[route];
  glyphSelect.value=selected?.glyph||'default';
  color.value=selected?.color||'#509e85';
  const defaultGlyph=alternateRoutes.find(([key])=>key===route)?.[2]||'board';
  const modern=!selected&&kubaiIconSvg(route==='hub'?'hub':defaultGlyph,currentIconStyle());
  if(modern)preview.innerHTML=modern;
  else if(route==='library'&&!selected)preview.replaceChildren(libraryNavArt());
  else preview.innerHTML=navGlyphSvg(selected?.glyph||defaultGlyph,selected||{});
 }
 routeSelect.addEventListener('change',draw);
 glyphSelect.addEventListener('change',()=>{
  if(glyphSelect.value==='default')delete pending[routeSelect.value];
  else pending[routeSelect.value]={glyph:glyphSelect.value,color:color.value};
  draw();
 });
 color.addEventListener('input',()=>{
  const defaultGlyph=alternateRoutes.find(([key])=>key===routeSelect.value)?.[2]||'board';
  pending[routeSelect.value]={glyph:glyphSelect.value==='default'?defaultGlyph:glyphSelect.value,color:color.value};
  draw();
 });
 draw();
 let sheet;
 sheet=openSheet({title:tr('Customize navigation icons','Personalizar iconos de navegación'),
  body:[h('label',{},tr('Section','Sección'),routeSelect),
    h('label',{},tr('Icon','Icono'),glyphSelect),
    h('label',{},tr('Color','Color'),color),preview,explain],
  footer:[h('button',{class:'btn',type:'button',onclick:()=>{delete pending[routeSelect.value];draw();}},tr('Reset section','Restablecer sección')),
   h('button',{class:'btn primary',type:'button',onclick:()=>{
     try{localStorage.setItem(NAV_ICON_KEY,JSON.stringify(pending));applyNavIconChoices();refreshMoonNav();refreshWeatherNav();sheet.close();}
     catch{toast(tr('Could not save icons','No se pudieron guardar los iconos'));}
   }},tr('Save icons','Guardar iconos'))]});
}
applyNavIconChoices();
window.addEventListener('tracker-customize-nav-icons',()=>customizeNavigationIcon());
navButtons.filter(a=>a.dataset.route!=='inventory').forEach(a=>{
 a.addEventListener('contextmenu',e=>{e.preventDefault();customizeNavigationIcon(a.dataset.route);});
});

const moonNavIcon = navButtons.find(n => n.dataset.route === 'diary')?.querySelector('.slot-icon');
function refreshMoonNav(){ if(moonNavIcon&&!customNavIcon('diary')) moonNavIcon.innerHTML=moonPhaseSvg(); }
refreshMoonNav(); setInterval(() => { if (!document.hidden) refreshMoonNav(); }, 60*60*1000);
const weatherNavIcon=navButtons.find(n=>n.dataset.route==='mud')?.querySelector('.slot-icon');
let currentUi = {};
function refreshWeatherNav(){
  const state=weather.getState();
  const current=state.current;
  if(!weatherNavIcon || !current || customNavIcon('mud'))return;
  const code=Number(current.weather_code);
  const sky=skyLighting(state, currentUi, new Date());
  weatherNavIcon.innerHTML=weatherIconSvg(code,{night:sky.night});
  weatherNavIcon.title=sky.event ? `${sky.event.en} — local visibility unverified` : '';
}
const skyBadge=h('button',{class:'sky-today-badge',type:'button',hidden:true,'aria-label':'Sky event calendar',title:'Astronomical event (visibility varies)',onclick:()=>{location.hash='#mud';}});
async function refreshEnvironmentalLight(){
  try {
    currentUi=await store.getSetting('ui')||{};
    const hiddenTabs = new Set(Array.isArray(currentUi.hidden_tabs) ? currentUi.hidden_tabs : []);
    for (const a of navButtons) a.hidden = hiddenTabs.has(a.dataset.route);
    const sky=skyLighting(weather.getState(),currentUi,new Date());
    const rootStyle=document.documentElement.style;
    document.documentElement.dataset.skyLight=sky.mode==='off'?'off':'on';
    document.documentElement.dataset.dayPhase=sky.phase;
    rootStyle.setProperty('--sky-glow-rgb',sky.rgb);
    rootStyle.setProperty('--sky-glow-opacity',String(sky.opacity));
    // The header needs a visible accent; the broad background remains subdued.
    // Keep zero intensity truly off, and preserve the moon/weather color.
    rootStyle.setProperty('--sky-header-opacity',String(sky.opacity > 0 ? Math.min(0.48, 0.02 + sky.opacity * 4.5) : 0));
    document.documentElement.classList.toggle('sky-smooth',currentUi.sky_lighting_smooth!==false);
    if(sky.event){skyBadge.hidden=false;skyBadge.innerHTML=skyEventIconSvg(sky.event.kind);skyBadge.title=`${sky.event.en}: global event; local visibility not verified`;
      skyBadge.setAttribute('aria-label',skyBadge.title);
    } else {skyBadge.hidden=true;skyBadge.replaceChildren();}
    refreshWeatherNav();
  }catch(error){console.warn('Environmental lighting unavailable:',error);}
}
weather.subscribe(()=>{refreshEnvironmentalLight();});
refreshEnvironmentalLight();
setInterval(()=>{if(document.visibilityState!=='hidden')refreshEnvironmentalLight();},3*60*1000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshEnvironmentalLight();});
window.addEventListener('tracker-theme-refresh',refreshEnvironmentalLight);

const nav = h('nav', { class: 'hotbar', 'aria-label': 'Main' }, navButtons);
// Touch/keyboard alternative is on the Pack view itself.
const packCustomize=h('button',{class:'btn small pack-customize-button',type:'button',onclick:customizePack},'Customize backpack');inventory.el.prepend(packCustomize);
// Desktop-only draggable sidebar edge. Width is device-local and never synced.
const sidebarWidthKey = 'tracker-sidebar-width';
const sidebarMin = 92, sidebarMax = 310, sidebarDefault = 104;
const applySidebarWidth = value => {
  const width = Math.max(sidebarMin, Math.min(sidebarMax, Number(value) || sidebarDefault));
  document.documentElement.style.setProperty('--sidebar-width', `${width}px`);
  return width;
};
try { applySidebarWidth(localStorage.getItem(sidebarWidthKey)); } catch { applySidebarWidth(sidebarDefault); }
const sidebarGrip = h('div', { class: 'sidebar-resize-grip', role: 'separator', tabindex: '0',
  'aria-label': 'Resize sidebar', 'aria-orientation': 'vertical', title: 'Drag to resize; double-click to hide' });
nav.append(sidebarGrip);
const sidebarHiddenKey = 'tracker-sidebar-hidden';
let sidebarHidden = false;
const setSidebarHidden = (hidden, persist = true) => {
  sidebarHidden = Boolean(hidden);
  document.documentElement.classList.toggle('sidebar-collapsed', sidebarHidden);
  const es = locale() === 'es-MX';
  sidebarGrip.title = sidebarHidden ? (es ? 'Doble clic o Intro para mostrar la barra lateral' : 'Double-click or press Enter to show sidebar') : (es ? 'Arrastra para ajustar; doble clic o Intro para ocultar' : 'Drag to resize; double-click or press Enter to hide sidebar');
  sidebarGrip.setAttribute('aria-label', sidebarGrip.title);
  if (persist) { try { localStorage.setItem(sidebarHiddenKey, String(sidebarHidden)); } catch {} }
};
try { setSidebarHidden(localStorage.getItem(sidebarHiddenKey) === 'true', false); } catch { setSidebarHidden(false, false); }
sidebarGrip.addEventListener('pointerdown', event => {
  if (sidebarHidden || event.button !== 0 || matchMedia('(max-width: 899px)').matches) return;
  event.preventDefault();
  sidebarGrip.setPointerCapture(event.pointerId);
  const move = e => applySidebarWidth(e.clientX);
  const stop = e => {
    sidebarGrip.removeEventListener('pointermove', move);
    sidebarGrip.removeEventListener('pointerup', stop);
    sidebarGrip.removeEventListener('pointercancel', stop);
    try { localStorage.setItem(sidebarWidthKey, getComputedStyle(document.documentElement).getPropertyValue('--sidebar-width').trim().replace('px','')); } catch {}
  };
  sidebarGrip.addEventListener('pointermove', move);
  sidebarGrip.addEventListener('pointerup', stop);
  sidebarGrip.addEventListener('pointercancel', stop);
});
sidebarGrip.addEventListener('dblclick', event => {
  event.preventDefault();
  if (!matchMedia('(max-width: 899px)').matches) setSidebarHidden(!sidebarHidden);
});
sidebarGrip.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSidebarHidden(!sidebarHidden); return; }
  if (sidebarHidden || !['ArrowLeft','ArrowRight','Home'].includes(e.key)) return;
  e.preventDefault();
  const current = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--sidebar-width'),10) || sidebarDefault;
  const next = applySidebarWidth(e.key === 'Home' ? sidebarDefault : current + (e.key === 'ArrowRight' ? 12 : -12));
  try { localStorage.setItem(sidebarWidthKey, String(next)); } catch {}
});
function saveNavOrder() {
  if(!persistNavOrder([...nav.querySelectorAll('.slot')].map(n=>n.dataset.route)))toast(t('Could not save navigation order'));
}
function moveNav(from, to) {
  from=normalizeRoute(from);to=normalizeRoute(to);
  const items = [...nav.children];
  const source = items.find(n => n.dataset.route === from);
  const target = items.find(n => n.dataset.route === to);
  if (!source || !target || source === target) return;
  const sourceIndex = items.indexOf(source), targetIndex = items.indexOf(target);
  nav.insertBefore(source, sourceIndex < targetIndex ? target.nextSibling : target);
  saveNavOrder();
}
navButtons.forEach((a) => {
  a.draggable = true;
  a.title = 'Drag to rearrange navigation';
  a.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', a.dataset.route); e.dataTransfer.effectAllowed = 'move'; });
  a.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; });
  a.addEventListener('drop', e => { e.preventDefault(); moveNav(e.dataTransfer.getData('text/plain'), a.dataset.route); });
});
window.addEventListener('tracker-nav-change', e => { moveNav(e.detail.from, e.detail.to); });

// Fold accents in both the query and indexed labels (e.g. "album" -> "Álbum").
const searchFold = value => String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase();
const globalSearchInput = h('input', { type: 'search', class: 'global-search-input', placeholder: t('Search everything'), 'aria-label': t('Search everything'), autocomplete: 'off' });
const searchResults = h('div', { class: 'global-search-results', hidden: true, role: 'listbox', 'aria-label': t('Search') });
const searchToggle = h('button', { class: 'pixel-search-toggle', type: 'button', 'aria-label': t('Search'), title: 'Search (Ctrl+K)', 'aria-expanded': 'false', html: '<svg viewBox="0 0 16 16" width="24" height="24" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="M4 1h6v2H4zM2 3h2v7H2zM10 3h2v7h-2zM4 10h6v2H4zM10 11h2v2h-2zM12 13h2v2h-2z"/></svg>' });
const searchWrap = h('div', { class: 'global-search-wrap', 'data-open': 'false' }, searchToggle, globalSearchInput, searchResults);
const openSearch = () => { searchWrap.dataset.open = 'true'; searchToggle.setAttribute('aria-expanded','true'); globalSearchInput.focus(); void renderGlobalSearch().catch(() => {}); };
const closeSearch = () => { searchWrap.dataset.open = 'false'; searchToggle.setAttribute('aria-expanded','false'); searchResults.hidden = true; globalSearchInput.value = ''; };
searchToggle.addEventListener('click', () => searchWrap.dataset.open === 'true' ? closeSearch() : openSearch());
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); } else if (e.key === 'Escape' && searchWrap.dataset.open === 'true') closeSearch(); });
let searchSeq = 0;
let pendingDeepLink = null;
function quickCommands() {
  const es = locale().startsWith('es');
  const tr = (en, sp) => es ? sp : en;
  return [
    { type: tr('Action','Acción'),title:tr('Medications & health','Medicamentos y salud'),detail:'medication pharmacy farmacia health stock',run:()=>openMedications(store) },
    { type: tr('Action', 'Acción'), title: tr('Quick Capture (+)', 'Captura rápida (+)'), detail: 'add new task expense item book film album', run: () => openQuickCapture({ store }) },
    { type: tr('Action', 'Acción'), title: tr('New event', 'Nuevo evento'), detail: 'calendar schedule appointment', run: () => { location.hash = '#calendar'; } },
    { type: tr('Action', 'Acción'), title: tr('Log expense', 'Registrar gasto'), detail: 'money budget finance transaction', run: () => openQuickCapture({ store, initialKind: 'expense' }) },
    { type: tr('Action', 'Acción'), title: tr('Add item', 'Agregar artículo'), detail: 'pack inventory stock gear', run: () => openQuickCapture({ store, initialKind: 'item' }) },
    { type: tr('Action', 'Acción'), title: tr('Export backup', 'Exportar respaldo'), detail: 'download json tar archive restore', run: () => openSettings({ ctx: { ...ctx, photos, gameBackups, cloudMusic }, syncStatus, weather, feed, proxySuggestion }) },
    { type: tr('Action', 'Acción'), title: tr('Open Medications & health', 'Abrir Medicamentos y salud'), detail: 'dose schedule reminders', run: () => { import('./ui/medications.js').then(m => m.openMedications(store)).catch(error => toast(error.message)); } },
    { type: tr('Action', 'Acción'), title: tr('Switch language', 'Cambiar idioma'), detail: 'english spanish idioma', run: () => { try { localStorage.setItem('tracker-language', es ? 'en' : 'es'); } catch { toast(t('Could not save device preference')); return; } location.reload(); } },
    { type: tr('Action', 'Acción'), title: tr('Open Settings', 'Abrir Configuración'), detail: 'theme palette backup sync preferences', run: () => openSettings({ ctx: { ...ctx, photos, gameBackups, cloudMusic }, syncStatus, weather, feed, proxySuggestion }) },
    { type: tr('Action', 'Acción'), title: tr('Toggle Scanlines', 'Alternar líneas retro'), detail: 'crt display visual', run: async () => { const cur = await store.getSetting('ui') || {}; await store.setSetting('ui', { ...cur, scanlines: !cur.scanlines }); window.dispatchEvent(new Event('tracker-theme-refresh')); } },
    { type: tr('Action', 'Acción'), title: tr('Sync Now', 'Sincronizar ahora'), detail: 'cloud refresh upload', run: () => showSyncInfo() },
  ];
}
async function renderGlobalSearch() {
  const seq = ++searchSeq;
  const query = searchFold(globalSearchInput.value.trim());
  const commands = quickCommands();
  if (!query) {
    const es = locale().startsWith('es');
    const nodes = [
      h('div', { class: 'cmd-group-label' }, es ? 'Acciones rápidas' : 'Quick actions'),
      ...commands.map((cmd) => h('button', { class: 'global-search-result', type: 'button', role: 'option', onclick: () => { closeSearch(); cmd.run(); } },
        h('span', {}, cmd.title), h('small', {}, cmd.type))),
      h('div', { class: 'cmd-group-label' }, es ? 'Secciones' : 'Sections'),
      ...NAV.slice(0, 6).map(([target, label]) => h('button', { class: 'global-search-result', type: 'button', role: 'option', onclick: () => { closeSearch(); location.hash = `#${target}`; } },
        h('span', {}, t(label)), h('small', {}, es ? 'Ir' : 'Jump'))),
    ];
    searchResults.replaceChildren(...nodes);
    searchResults.hidden = false;
    return;
  }
  searchResults.replaceChildren();
  searchResults.hidden = true;
  const [items, events, places, hub, gameLibrary, otherMedia] = await Promise.all([
    store.list('items'),store.list('events'),store.list('locations'),loadHub(store),
    store.getSetting('game_library_v1'),store.getSetting('other_media_library_v1')
  ]);
  if (seq !== searchSeq) return;
  const languageLabel=(en,es)=>locale().startsWith('es')?es:en;
  const entries = [
    ...commands,
    ...NAV.map(([target,label])=>({type:languageLabel('Section','Sección'),title:t(label),detail:target,target})),
    ...items.map(x => ({ type: t('Pack'), title: x.name, detail: x.notes || '', target: 'inventory', itemId: x.id })),
    ...events.map(x => ({ type: t('Calendar'), title: x.title, detail: x.notes || '', target: 'calendar', eventId: x.id, dateKey: startParts(x).key })),
    ...places.map(x => ({ type: t('Places'), title: x.name, detail: x.notes || '', target: 'inventory' })),
    ...hub.task.map(x => ({ type: t('Task'), title: x.title, detail: x.body || '', deepLink:{target:'hub',kind:'task',id:x.id} })),
    ...hub.note.map(x => ({ type: t('Note'), title: x.title, detail: x.body || '', deepLink:{target:'hub',kind:'note',id:x.id} })),
    ...hub.expense.map(x => ({ type: t('Expense'), title: x.title, detail: x.category || '', deepLink:{target:'expenses',kind:'expense',id:x.id} })),
    ...(Array.isArray(gameLibrary?.games)?gameLibrary.games:[]).map(x=>({
      type:languageLabel('Game','Juego'),title:x.title,detail:[x.platform,x.notes,x.status].filter(Boolean).join(' '),deepLink:{target:'library',kind:'game',id:x.id}
    })),
    ...['books','films','albums'].flatMap(kind=>(Array.isArray(otherMedia?.[kind])?otherMedia[kind]:[]).map(x=>({
      type:languageLabel(kind==='books'?'Book':kind==='films'?'Film':'Album',kind==='books'?'Libro':kind==='films'?'Película':'Álbum'),
      title:x.title,detail:[x.creator,x.notes,x.status].filter(Boolean).join(' '),deepLink:{target:'library',kind,id:x.id}
    }))),
  ];
  const found = entries.filter(x => searchFold(`${x.title || ''} ${x.detail} ${x.type}`).includes(query)).slice(0, 14);
  searchResults.replaceChildren(...(found.length ? found.map(entry => h('button', { class: 'global-search-result', type: 'button', role: 'option', onclick: () => {
    closeSearch();
    if (entry.run) { entry.run(); return; }
    // Open saved records directly rather than landing on a long list. These
    // paths reuse the same item/event editors as ordinary navigation.
    if(entry.itemId){
      try{sessionStorage.setItem('tracker-open-item',entry.itemId);}catch{}
      if(location.hash==='#inventory')void inventory.show();
      else location.hash='#inventory';
    }else if(entry.eventId){
      window.dispatchEvent(new CustomEvent('tracker-calendar-open',{
        detail:{eventId:entry.eventId,dateKey:entry.dateKey}
      }));
      if(location.hash==='#calendar')void calendar.show();
      else location.hash='#calendar';
    }else if(entry.deepLink){
      pendingDeepLink = entry.deepLink;
      window.dispatchEvent(new CustomEvent('tracker-search-open',{detail:entry.deepLink}));
      const target='#'+entry.deepLink.target;
      if(location.hash===target){pendingDeepLink=null;void VIEWS[entry.deepLink.target].show?.();}
      else location.hash=target;
    }else if (entry.hub) openPersonalHub({ store });
    else location.hash = `#${entry.target}`;
  } }, h('span', {}, entry.title || entry.type), h('small', {}, entry.type))) : [h('p', { class: 'hint' }, t('No matching results.'))]));
  searchResults.hidden = false;
}
globalSearchInput.addEventListener('input', () => { renderGlobalSearch().catch(() => { searchResults.hidden = true; }); });
globalSearchInput.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeSearch(); globalSearchInput.blur(); }
  if (e.key === 'Enter' && !searchResults.hidden) { e.preventDefault(); searchResults.querySelector('button')?.click(); }
  if (e.key === 'ArrowDown' && !searchResults.hidden) { e.preventDefault(); searchResults.querySelector('button')?.focus(); }
});
searchResults.addEventListener('keydown', e=>{
  if(!['ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  const buttons=[...searchResults.querySelectorAll('button')];
  const index=buttons.indexOf(document.activeElement);
  const next=e.key==='ArrowDown'?index+1:index-1;
  if(next<0){globalSearchInput.focus();return;}
  buttons[Math.min(next,buttons.length-1)]?.focus();
});
document.addEventListener('keydown', e=>{
  if(e.defaultPrevented||e.ctrlKey||e.metaKey)return;
  const target=e.target;
  if(target?.closest?.('input,textarea,select,[contenteditable="true"]'))return;
  if(document.querySelector('dialog[open]'))return;
  if(e.altKey&&/^[1-9]$/.test(e.key)){
    const page=NAV[Number(e.key)-1]?.[0];
    if(page){e.preventDefault();location.hash='#'+page;}
  }else if(!e.altKey&&e.key==='?'){
    e.preventDefault();
    openSheet({title:locale().startsWith('es')?'Atajos de teclado':'Keyboard shortcuts',size:'small',body:h('div',{class:'prose'},
      h('p',{},'Ctrl/⌘ + K: ',locale().startsWith('es')?'Buscar':'Search'),
      h('p',{},'Ctrl/⌘ + Shift + K: ',locale().startsWith('es')?'Captura rápida':'Quick Capture'),
      h('p',{},'Alt + 1–9: ',locale().startsWith('es')?'Abrir una sección de la barra lateral':'Open the corresponding navigation section'),
      h('p',{},'Esc: ',locale().startsWith('es')?'Cerrar búsqueda':'Close search'))});
  }
});
document.addEventListener('pointerdown', e => { if (!searchWrap.contains(e.target)) closeSearch(); });

const captureButton = h('button',{class:'btn small ghost quick-capture-trigger',type:'button',
  title:'Quick Capture (Ctrl+Shift+K)','aria-label':locale().startsWith('es')?'Captura rápida':'Quick Capture',
  onclick:()=>openQuickCapture({store})},'+');
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='k'){
    e.preventDefault();openQuickCapture({store});
  }
});
try { localStorage.removeItem('tracker-privacy-display-v1'); } catch {}
const header = h('header', { class: 'top' },
  h('span', { class: 'brand' },
    h('span', { class: 'brand-glyph' }, h('img', { class: 'brand-emblem', src: './icons/icon-192.png', width: 26, height: 26, alt: '', decoding: 'async', onerror: (e) => { e.currentTarget.parentElement.innerHTML = glyphSvg('pack'); } })),
    h('span', { class: 'brand-name' }, 'Personal Tracker')),
  searchWrap, captureButton, h('span', { class: 'spacer' }), skyBadge, pill,
  h('button', { class: 'btn small ghost gear', type: 'button', 'aria-label': 'Settings',
    onclick: () => openSettings({ ctx: {...ctx, photos, gameBackups, cloudMusic}, syncStatus, weather, feed, proxySuggestion }) }, h('span', { class: 'gear-icon', html: navGlyphSvg('gear') })));

replace(root, h('a', { class: 'skip-link', href: '#main', onclick: e => { e.preventDefault(); main.focus(); } }, t('Skip to content')), header,
  store.adapter.kind==='memory'?h('div',{class:'temporary-storage-banner',role:'alert'},'Temporary device storage: changes may disappear after a refresh. Export a backup before leaving this page.'):null,
  ctx.offlineAuthorized?h('div',{class:'verified-offline-banner',role:'status'},'Offline device mode: previously verified account data is available. Uploads resume when you reconnect.'):null,
  main,nav,audioPlayer.el);
const measureHeader=()=>root.style.setProperty('--shell-header-height',header.offsetHeight+'px');
measureHeader();
if(typeof ResizeObserver==='function')new ResizeObserver(measureHeader).observe(header);
function refreshShellIconStyle(){
  applyNavIconChoices();refreshPackIcon();
  const style=currentIconStyle();
  const gear=header.querySelector('.gear-icon');
  if(gear)gear.innerHTML=kubaiIconSvg('gear',style)||navGlyphSvg('gear');
  captureButton.innerHTML=kubaiIconSvg('capture',style)||'+';
}
refreshShellIconStyle();
window.addEventListener('tracker-icon-style-change',refreshShellIconStyle);
installKubaiMotion(document);
startTranslations(document.body);

const mountController=createViewMountController(VIEWS);
let navigationVersion = 0;
async function route() {
  const version = ++navigationVersion;
  const rawHash = String(location.hash || '');
  const placeMatch = rawHash.match(/^#inventory\?place=([^&]+)/);
  if (placeMatch) {
    try { sessionStorage.setItem('tracker-open-place', decodeURIComponent(placeMatch[1])); } catch {}
  }
  const baseHash = rawHash.split('?')[0];
  const key = resolveRoute(baseHash);
  if(key==='library'&&location.hash!=='#library')
    history.replaceState(history.state,'',location.pathname+location.search+'#library');
  for (const [k, view] of Object.entries(VIEWS)) {
    view.el.hidden = k !== key;
    // Lock sensitive views immediately when leaving, not after another tab's
    // asynchronous first mount finishes.
    if (k !== key) view.hide?.();
  }
  navButtons.forEach((a) => { const on = a.dataset.route === key; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if(matchMedia('(max-width: 899px)').matches)
    requestAnimationFrame(()=>nav.querySelector('[aria-current="page"]')?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'}));
  try{
    if(!await mountController.show(key,()=>version===navigationVersion))return;
    if(pendingDeepLink&&pendingDeepLink.target===key){
      const detail=pendingDeepLink;pendingDeepLink=null;
      window.dispatchEvent(new CustomEvent('tracker-search-open',{detail}));
      await VIEWS[key].show?.();
    }
  }catch(error){
    if(version===navigationVersion)toast('Could not load this section: '+String(error?.message||error));
    return;
  }
  document.title = `${t(NAV.find((n) => n[0] === key)[1])} - Personal Tracker`;
}
window.addEventListener('hashchange', route);
await route();
// Reminders are independent of first paint; load only after the initial route.
void import('./ui/personal-hub.js').then(m=>m.startBrowserReminders(store)).catch(console.warn);

// ---- keep the forecast fresh (cheap: it only fetches when the saved copy is old) ------------
weather.refresh();
feed.refresh();
window.addEventListener('online', () => { weather.refresh(); feed.refresh(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { weather.refresh(); feed.refresh(); } });
setInterval(() => { if (document.visibilityState === 'visible') { weather.refresh(); feed.refresh(); } }, 5 * 60_000);

// Account changes destroy all in-memory views by reloading the document.
if(mode==='cloud'){
 const seal=()=>{store.sync.stop();audioPlayer.pause();document.querySelectorAll('dialog').forEach(d=>d.remove());root.replaceChildren(h('p',{},'Session changed. Reloading…'));location.reload();};
 auth.onAuthChange((_event,session)=>{if(session?.user?.id!==ctx.accountId)seal();});
 window.addEventListener('pageshow',e=>{if(e.persisted)auth.getSession().then(s=>{if(s?.user?.id!==ctx.accountId)seal();});});
}

// ---- service worker (offline + installable) -------------------------------------------------
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          toast('A new version is ready', { action: { label: 'Reload', onClick: () => location.reload() } });
        }
      });
    });
  }).catch((err) => console.warn('Service worker not registered:', err));
}

if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',e=>{
  if(e.data?.type==='open-reminder-tab' && ['#calendar','#hub'].includes(e.data.target))location.hash=e.data.target;
});

}
