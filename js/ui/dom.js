// Tiny DOM helpers: element builder, toasts, sheets (dialogs), confirmations.

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'for') el.htmlFor = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'html') el.innerHTML = v; // only ever used with our own generated SVG
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// el.replaceChildren(null) would insert the text "null"; this skips empty values.
export function replace(el, ...children) {
  el.replaceChildren(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
}

// ---- toasts ------------------------------------------------------------------

// Open dialogs live in the browser's "top layer", above everything else, so a
// toast shown while a sheet is open must be attached inside that sheet.
export function toast(message, { action, ms = 4000 } = {}) {
  const dialogs = document.querySelectorAll('dialog[open]');
  const parent = dialogs.length ? dialogs[dialogs.length - 1] : document.body;
  let host = parent.querySelector(':scope > .toasts');
  if (!host) {
    host = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    parent.append(host);
  }
  const el = h('div', { class: 'toast' }, h('span', {}, message));
  if (action) {
    el.append(h('button', { class: 'btn small', onclick: () => { action.onClick(); el.remove(); } }, action.label));
  }
  host.append(el);
  setTimeout(() => el.remove(), action ? Math.max(ms, 9000) : ms);
}

// ---- sheets -------------------------------------------------------------------
// A bottom sheet on phones, a side drawer on wide screens (see app.css).

export function openSheet({ title, body, footer, onClose, size = 'normal' }) {
  const dlg = h('dialog', { class: `sheet ${size}`, 'aria-label': title },
    h('div', { class: 'sheet-head' },
      h('h2', {}, title),
      h('button', { class: 'btn small ghost', type: 'button', onclick: () => dlg.close() }, 'Close')),
    h('div', { class: 'sheet-body' }, body),
    footer ? h('div', { class: 'sheet-foot' }, footer) : null);

  dlg.addEventListener('close', () => { dlg.remove(); onClose?.(); });
  // A click on the dim backdrop lands on the <dialog> itself (it has no padding).
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  document.body.append(dlg);
  dlg.showModal();
  return { el: dlg, close: () => dlg.close() };
}

export function confirmDialog({ title = 'Are you sure?', message, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    const sheet = openSheet({
      title,
      size: 'small',
      body: h('p', { class: 'prose' }, message),
      footer: [
        h('button', { class: 'btn ghost', type: 'button', onclick: () => sheet.close() }, 'Cancel'),
        h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, type: 'button',
          onclick: () => { answer = true; sheet.close(); } }, confirmLabel),
      ],
      onClose: () => resolve(answer),
    });
  });
}

export function promptDialog({title='Enter a value',label=title,initial='',maxLength=60,confirmLabel='Save'}={}){
 return new Promise(resolve=>{
  let value=null;
  const input=h('input',{type:'text',maxlength:maxLength,value:initial,'aria-label':label});
  const sheet=openSheet({title,size:'small',body:h('div',{class:'form'},h('label',{},label),input),
   footer:[h('button',{class:'btn ghost',type:'button',onclick:()=>sheet.close()},'Cancel'),
    h('button',{class:'btn primary',type:'button',onclick:()=>{value=input.value.trim();sheet.close();}},confirmLabel)],
   onClose:()=>resolve(value)});
  input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();value=input.value.trim();sheet.close();}});
  input.focus();
 });
}

export const todayKey = () => new Date().toISOString().slice(0, 10);

export function daysSince(iso) {
  if (!iso) return null;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

/** Cover buttons float toward the pointer and can share their artwork with
 * the detail view during the opening transition. */
export function libraryCoverButton(art,title,open,host,{transition=true}={}){
  const reduced=()=>document.documentElement.classList.contains('reduce-animations')||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const button=h('button',{class:'game-book',type:'button'},art,h('span',{},title));
  art.classList.add('library-cover-art');
  const settle=()=>button.classList.remove('cover-floating');
  function followPointer(event){
    if(event.pointerType!=='mouse'||event.buttons||reduced()||document.documentElement.dataset.spriteMotion==='static'){
      settle();
      return;
    }
    // Measure the artwork's layout position so its tilt never moves the hit area.
    const box=button.getBoundingClientRect();
    const width=art.offsetWidth,height=art.offsetHeight;
    const x=event.clientX-box.left-art.offsetLeft,y=event.clientY-box.top-art.offsetTop;
    if(!width||!height||x<0||x>width||y<0||y>height){settle();return;}
    art.style.setProperty('--cover-pointer-x',String(2*x/width-1));
    art.style.setProperty('--cover-pointer-y',String(2*y/height-1));
    button.classList.add('cover-floating');
  }
  for(const event of ['pointerenter','pointermove'])button.addEventListener(event,followPointer);
  for(const event of ['pointerleave','pointerdown','pointercancel'])button.addEventListener(event,settle);
  button.addEventListener('click',()=>{
    if(!transition||reduced()||!document.startViewTransition||document.documentElement.classList.contains('library-cover-transition')){open();return;}
    const root=document.documentElement;
    let target;
    art.style.viewTransitionName='tracker-library-cover';
    root.classList.add('library-cover-transition');
    const cleanup=()=>{
      art.style.removeProperty('view-transition-name');
      target?.style.removeProperty('view-transition-name');
      root.classList.remove('library-cover-transition');
    };
    try{
      const t=document.startViewTransition(()=>{
        open();
        target=host.querySelector('.media-case-front > img,.media-case-front > .game-placeholder');
        if(target)target.style.viewTransitionName='tracker-library-cover';
      });
      t.finished.then(cleanup,cleanup);
    }catch{cleanup();open();}
  });
  return button;
}
