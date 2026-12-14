// App shell: header, navigation, sign-in gate, sync indicator, service worker.
import { initData, readRuntimeConfig, saveRuntimeConfig } from './data/app-data.js';
import { startTranslations, t, locale, language } from './ui/language.js';
import {normalizeRoute,resolveRoute,orderedNavRoutes,readNavOrder,persistNavOrder,createViewMountController} from './ui/navigation.js';
document.documentElement.lang = locale();
import { h, toast, openSheet, replace, confirmDialog } from './ui/dom.js';
import { glyphSvg, weatherGlyph, weatherIconSvg, navGlyphSvg, packAppearance, PACK_SHAPES, PACK_COLORS } from './ui/pixel-icon.js';
import { normalizeIconStyle, currentIconStyle, kubaiIconSvg, installKubaiMotion } from './ui/kubai-icons.js';
import { moonPhaseSvg } from './weather/moon-phase.js';
import { skyLighting } from './weather/environment.js';
import { skyEventIconSvg } from './weather/sky-events.js';
import { createLogin } from './ui/login.js';
import { openSettings, createAnalogClockSettings } from './ui/settings.js';
import { openQuickCapture } from './ui/quick-capture.js';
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
  const key=h('input',{type:'password',value:existing?.SUPABASE_ANON_KEY||'',placeholder:'Publishable or anon key',autocomplete:'off',required:true});
  const ai=h('input',{type:'checkbox',checked:existing?.ENABLE_AI_ICONS===true});
  const feedProxy=h('input',{type:'checkbox',checked:existing?.ENABLE_FEED_PROXY===true});
  const esRecovery=language()==='es';
  const status=h('p',{class:'hint',role:'alert'});
  return h('form',{class:'form',onsubmit:event=>{
    event.preventDefault();
    try{
    saveRuntimeConfig({SUPABASE_URL:url.value,SUPABASE_ANON_KEY:key.value,ALLOW_NEW_USER:existing?.ALLOW_NEW_USER===true,
      ENABLE_AI_ICONS:ai.checked,ENABLE_FEED_PROXY:feedProxy.checked});
    location.reload();
    }catch(error){status.textContent=error.message;}
  }},h('p',{},'Reconnect to your existing Supabase project. This does not erase your account cache or pending uploads.'),
    h('label',{},'Supabase project URL',url),h('label',{},'Publishable / anon key',key),
    h('label',{class:'check-row'},ai,esRecovery?'Iconos IA (opcional)':'AI icons (optional)'),
    h('label',{class:'check-row'},feedProxy,esRecovery?'Proxy de noticias (opcional)':'Feed proxy (optional)'),
    h('button',{class:'btn primary',type:'submit'},esRecovery?'Reconectar sincronización':'Reconnect cloud sync'),status);
}
const root = document.getElementById('app');
let ctx;
try {
  ctx = await initData();
} catch (err) {
  const fatal=h('div',{class:'fatal'},
    h('h1',{},'The app could not start'),h('p',{},err.message));
  if(err.code==='TRACKER_CLOUD_CONFIG_MISSING'){
    fatal.append(cloudRecoveryForm(readRuntimeConfig()));
  }else fatal.append(h('p',{class:'hint'},'Reload the page. If it keeps happening, your browser may be blocking local storage.'));
  root.replaceChildren(fatal);
  throw err;
}
const { mode, store, auth, client } = ctx;

if(mode==='cloud'&&!store){
  const login=createLogin({auth});root.replaceChildren(login.el);
  if(ctx.accessError)login.el.append(h('p',{class:'hint'},ctx.accessError));
  const connection=h('details',{class:'cloud-setup-details'},
    h('summary',{},language()==='es'?'Cambiar conexión a la nube':'Change cloud connection'),
    cloudRecoveryForm(ctx.config));
  login.el.querySelector('.login-card')?.after(connection);
  auth.onAuthChange((event,session)=>{if(event!=='INITIAL_SESSION'&&session)location.reload();});
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
}else{
  const [{ createPhotos }, { createMudView }, { createCalendarView }, { createWeatherService }, { createFeedService }, { createOverviewView }, { createAudioPlayer }, { createCloudMusicService }, { createGameBackupService }] = await Promise.all([
    import('./photos.js'),
    import('./ui/mud.js'),
    import('./ui/calendar.js'),
    import('./weather/service.js'),
    import('./feed/service.js'),
    import('./ui/overview.js'),
    import('./ui/audio-player.js'),
    import('./audio-cloud.js'),
    import('./game-backups.js')
  ]);
  const photos = createPhotos({ store, client });
  if ('requestIdleCallback' in window) {
    requestIdleCallback(() => startAutomaticLibraryWiki(store));
  } else {
    setTimeout(() => startAutomaticLibraryWiki(store), 1000);
  }
  const gameBackups = client ? createGameBackupService({store,client}) : null;
  // Rest of app initialization continues as normal
}
