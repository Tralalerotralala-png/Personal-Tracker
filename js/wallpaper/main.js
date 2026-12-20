// The wallpaper. A read-only, always-on screen drawn from the layout you saved in the
// editor. It loads a snapshot of your data (see snapshot.js), keeps the last good one on
// this device, and refreshes quietly in the background.
//
// Built into one classic script (wallpaper/wallpaper.js) by scripts/build-wallpaper.mjs,
// because a page opened from a folder cannot reliably load ES modules.
import { h, replace } from '../ui/dom.js';
import { createWidgetCard } from '../widgets/registry.js';
import { cleanLayout } from '../widgets/store.js';
import { DEFAULT_LAYOUTS } from '../data/defaults.js';
import { createWeatherService } from '../weather/service.js';
import { createFeedService } from '../feed/service.js';
import { createSnapshotStore } from './store.js';
import { fetchSnapshot, loadCachedSnapshot, saveCachedSnapshot, clearCachedSnapshot, validateSnapshot } from './snapshot.js';
import { mergeConfig, fromProperties, fromAddress, loadSaved, saveConfig, clearSavedConfig, isConfigured, fingerprint, receivePreviewCredentials } from './config.js';

// Wallpaper Engine looks for this at load time, so it is defined straight away, outside any event.
const pending = [];
let onProperties = (props) => pending.push(props);
window.wallpaperPropertyListener = {
  applyUserProperties(props) { onProperties(props); },
  applyGeneralProperties() { /* frame-rate limits are not needed: nothing here animates continuously */ },
};
// Lively Wallpaper sends individual property change events; forward them into the same pipeline.
window.livelyPropertyListener = (name, val) => {
  if (name) onProperties({ [name]: { value: val } });
};

const EMPTY = validateSnapshot({});

function start() {
  const root = document.getElementById('wallpaper');
  let engineProps = {};
  // Capture URL preview settings once, then erase credential-bearing parameters
  // from the address to avoid accidental sharing or browser history exposure.
  const addressSettings=fromAddress(location.search,location.hash);
  const previewMode=new URLSearchParams(location.search).get('preview')==='1';
  const legacyPreview=Boolean(addressSettings.anonKey||addressSettings.wallpaperKey);
  let config=mergeConfig(previewMode?{}:loadSaved(),addressSettings,legacyPreview||previewMode?{rememberCredentials:false}:{});
  try{
    const clean=new URL(location.href);
    let changed=false;
    for(const name of ['key','anon'])if(clean.searchParams.has(name)){clean.searchParams.delete(name);changed=true;}
    const fragment=new URLSearchParams(clean.hash.replace(/^#/,''));
    for(const name of ['key','anon'])if(fragment.has(name)){fragment.delete(name);changed=true;}
    if(changed){clean.hash=fragment.toString();history.replaceState(history.state,'',clean.href);}
  }catch{/* file:// wallpaper previews may not support history replacement */}
  let session = null; // everything that belongs to one running configuration

  const status = h('div', { class: 'wp-status', role: 'status', hidden: true });
  document.body.append(status);
  const showStatus = (text, level = 'info') => { status.textContent = text; status.className = `wp-status ${level}`; status.hidden = !text; };

  function applyLook() {
    document.documentElement.style.setProperty('--wp-scale', String(config.textScale));
    document.documentElement.style.setProperty('--wp-margin', `${config.margin}vmin`);
    document.documentElement.classList.toggle('scanlines', config.scanlines);
    document.documentElement.classList.toggle('privacy-display',Boolean(config.privacyMode));
    if (config.accent) document.documentElement.style.setProperty('--accent', config.accent);
  }

  function message(title, text) {
    if (session) session.layoutKey = null; // the next real layout must redraw over this message
    replace(root, h('div', { class: 'wp-message' }, h('h1', {}, title), h('p', {}, text)));
  }

  function stop() {
    if (!session) return;
    session.timers.forEach(clearInterval);
    session.cards.forEach((c) => c.destroy());
    session.unsubscribes.forEach((u) => u());
    document.removeEventListener('visibilitychange', session.onVisibility);
    session = null;
  }

  function drawLayout(snapshot) {
    const layout = cleanLayout(snapshot.layout, 'wallpaper');
    const use = layout.length ? layout : cleanLayout(DEFAULT_LAYOUTS.wallpaper, 'wallpaper');
    const key = JSON.stringify([use, session.ctx.showPlaces]); // the privacy switch changes what widgets draw
    if (session.layoutKey === key) return;
    session.layoutKey = key;
    session.cards.forEach((c) => c.destroy());
    session.cards = [];
    const grid = h('div', { class: 'wp-grid' });
    for (const item of use) {
      const card = createWidgetCard(item.id, session.ctx);
      card.el.style.gridColumn = `${item.x + 1} / span ${item.w}`;
      card.el.style.gridRow = `${item.y + 1} / span ${item.h}`;
      grid.append(card.el);
      session.cards.push(card);
    }
    replace(root, grid);
  }

  async function begin() {
    stop();
    applyLook();
    if (!isConfigured(config)) {
      showStatus('');
      message('Almost there', 'Open this wallpaper\'s settings in Wallpaper Engine and fill in your Supabase project address, the public (anon) key, and the wallpaper key from the app (Settings, Wallpaper).');
      return;
    }
    if(!previewMode)saveConfig(config);

    const fp = fingerprint(config);
    if(!config.cacheSnapshot&&!previewMode)clearCachedSnapshot();
    const cached = config.cacheSnapshot ? loadCachedSnapshot(fp) : null;
    const store = createSnapshotStore(cached ? cached.snapshot : EMPTY);
    const weather = createWeatherService({ store });
    const feed = createFeedService({ store });
    const ctx = { store, weather, feed, showPlaces: false };
    session = { store, weather, feed, ctx, cards: [], timers: [], unsubscribes: [], layoutKey: null, onVisibility: null, hasData: Boolean(cached) };
    ctx.showPlaces = (cached?.snapshot ?? EMPTY).show_places;

    if (cached) drawLayout(cached.snapshot);
    else message('Loading', 'Fetching your data...');

    async function refresh() {
      const mine = session;
      try {
        const snap = await fetchSnapshot(config);
        if (session !== mine) return; // the configuration changed while waiting
        if(config.cacheSnapshot)saveCachedSnapshot(fp,snap);
        session.hasData = true;
        session.ctx.showPlaces = snap.show_places;
        session.store.update(snap);
        drawLayout(snap);
        showStatus('');
        weather.refresh();
        feed.refresh();
      } catch (err) {
        if (session !== mine) return;
        if (err.kind === 'key' || err.kind === 'setup') {
          if (!session.hasData) message('Cannot load your data', err.message);
          showStatus(err.message, 'bad');
        } else {
          showStatus(session.hasData ? 'Offline: showing saved data' : '', 'warn');
          if (!session.hasData) message('Cannot reach Supabase', `${err.message} It will keep trying.`);
        }
      }
    }

    const mine = session;
    await refresh();
    if (session !== mine) return; // settings changed while the first load was in flight
    weather.refresh();
    feed.refresh();
    const everyMs = config.refreshMinutes * 60_000;
    session.timers.push(setInterval(() => { if (!document.hidden) refresh(); }, everyMs));
    session.onVisibility = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', session.onVisibility);
  }

  // Wallpaper Engine properties arrive at load and whenever you change them.
  onProperties = (props) => {
    engineProps = { ...engineProps, ...fromProperties(props) };
    if(previewMode)return;
    config=mergeConfig(loadSaved(),addressSettings,legacyPreview?{rememberCredentials:false}:{},engineProps);
    if(props?.clearstoreddata?.value===true){
      clearCachedSnapshot();clearSavedConfig();config.cacheSnapshot=false;config.rememberCredentials=false;
      showStatus('Stored wallpaper data cleared. Turn off Clear stored data to allow offline caching again.');
    }
    begin();
  };
  pending.splice(0).forEach(onProperties);

  // In a plain browser no properties ever arrive, so start on our own after a moment.
  if(previewMode){
    message('Connecting preview','Waiting for the tracker app to securely send credentials…');
    receivePreviewCredentials().then(credentials=>{
      if(!credentials){message('Preview unavailable','Open Settings → Wallpaper in the tracker app and choose Preview in a browser again.');return;}
      config=mergeConfig(credentials,{rememberCredentials:false,cacheSnapshot:false});
      begin();
    });
  }else setTimeout(() => { if (!session) begin(); }, 600);
  window.__wallpaper = {
    reload: begin,
    clearPrivateData:()=>{clearCachedSnapshot();clearSavedConfig();config.cacheSnapshot=false;config.rememberCredentials=false;if(previewMode){stop();config=mergeConfig({cacheSnapshot:false});begin();}},
    getConfig:()=>({...config,anonKey:config.anonKey?'(set)':'',wallpaperKey:config.wallpaperKey?'(set)':''}),
  };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
