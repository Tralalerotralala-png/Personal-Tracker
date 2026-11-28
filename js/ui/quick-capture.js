import {usePackItem} from '../data/med-health.js';
// Fast entry forms reuse the actual app records, not a separate capture inbox.
import {h,replace,openSheet,toast} from './dom.js';
import {uuid} from '../data/util.js';
import {language} from './language.js';
import {updateReading} from '../feed/reading.js';
export const captureKey=(kind,id)=>'hub_'+kind+':'+id;
const tr=(a,b)=>{try{return language()==='es'?b:a;}catch{return a;}};
const text=(v,max=200)=>String(v??'').trim().slice(0,max);
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&Number.isFinite(Date.parse(d))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const currencies=['MXN','USD','EUR','GBP','CAD','JPY','BRL'];
const mediaStatus={game:['Backlog','Playing','Completed','On hold','Dropped'],book:['To read','Reading','Finished'],film:['To watch','Watching','Watched'],album:['To listen','Listening','Listened']};
const mediaKeys={book:'books',film:'films',album:'albums'};
const repeats={task:['none','daily','weekly','biweekly','monthly'],expense:['none','weekly','monthly','yearly'],income:['none','weekly','monthly','yearly']};
const whole=(v,max=1000000)=>{const n=Number(v);if(v===''||v==null||!Number.isInteger(n)||n<0||n>max)throw Error(tr('Enter a valid whole quantity.','Ingresa una cantidad entera válida.'));return n;};
export async function saveQuickCapture(store,{kind,title,body='',date= today(),amount=null,currency='MXN',category='',account='',repeat='none',time='',endTime='',quantity=1,categoryId='',locationId='',rarity='common',creator='',platform='',status='',url='',itemId='',readingKind='Observed peak / symptoms'}){
 const name=text(title),notes=text(body,5000);
 if(kind==='med_use'){if(!itemId)throw Error(tr('Choose an item.','Elige un objeto.'));return usePackItem(store,{itemId,amount:whole(quantity),notes});}
 if(kind==='health'){if(!name)throw Error(tr('Enter a reading.','Ingresa una lectura.'));const at=new Date();const item=itemId?await store.get('items',itemId):null;return store.setSetting('health:'+uuid(),{kind:readingKind,value:name,at:at.toISOString(),date:today(),itemId:item?.id||null,itemName:item?.name||null,notes});}
 if(!name)throw Error(tr('Enter a title.','Escribe un título.'));
 if(!validDate(date))throw Error(tr('Choose a valid date.','Elige una fecha válida.'));
 if(kind==='task'||kind==='note'||kind==='expense'||kind==='income'){
  const money=kind==='expense'||kind==='income';
  if(money&&(amount===null||amount===''||!Number.isFinite(Number(amount))||Number(amount)<0||!currencies.includes(currency)))throw Error(tr('Enter a valid amount.','Ingresa un importe válido.'));
  return store.setSetting(captureKey(kind==='income'?'expense':kind,uuid()),{title:name,body:notes,due:date,done:false,repeat:repeats[kind]?.includes(repeat)?repeat:'none',amount:money?Number(amount):null,currency,category:text(category,100),account:text(account,100),...(money?{type:kind}:{}),lastChangedAt:new Date().toISOString()});
 }
 if(kind==='event'){
  const timed=Boolean(time),make=t=>{if(!/^\d{2}:\d{2}$/.test(t))throw Error(tr('Choose a valid time.','Elige una hora válida.'));const d=new Date(date+'T'+t+':00');if(!Number.isFinite(d.getTime()))throw Error(tr('Choose a valid time.','Elige una hora válida.'));return d.toISOString();};
  const start=timed?make(time):date+'T00:00:00.000Z',end=timed&&endTime?make(endTime):null;
  if(end&&end<=start)throw Error(tr('End must be later than start.','La hora final debe ser posterior a la inicial.'));
  return store.upsert('events',{title:name,starts_at:start,ends_at:end,all_day:!timed,notes:notes||null,rrule:null});
 }
 if(kind==='item'){
  const n=whole(quantity),allowed=['common','uncommon','rare','legendary'];
  return store.upsert('items',{name,quantity:n,category_id:categoryId||null,location_id:locationId||null,rarity:allowed.includes(rarity)?rarity:'common',notes:notes||null});
 }
 if(kind==='location')return store.upsert('locations',{name,parent_id:locationId||null,notes:notes||null});
 if(kind==='category')return store.upsert('categories',{name});
 if(kind==='bookmark'){
  let link;try{link=new URL(url);}catch{throw Error(tr('Enter a valid article URL.','Ingresa una URL válida.'));}
  if(!['https:','http:'].includes(link.protocol)||link.username||link.password)throw Error(tr('Use an HTTP or HTTPS article link.','Usa un enlace HTTP o HTTPS.'));
  return updateReading(store,{id:uuid(),source_id:'quick-capture',source_name:link.hostname,title:name,link:link.href},{saved:true});
 }
 if(kind==='game'||mediaKeys[kind]){
  const chosen=mediaStatus[kind].includes(status)?status:mediaStatus[kind][0];
  const rec={id:uuid(),title:text(name,120),status:chosen,notes,cover:'',rating:null,journal:[]};
  if(kind==='game'){
   return store.updateSetting('game_library_v1',old=>{
    const current=old&&typeof old==='object'?old:{};
    const shelves=Array.isArray(current.shelves)&&current.shelves.length?current.shelves:['Favorites','Playing','Backlog','Completed'];
    return {...current,shelves,mode:current.mode||'shelf',games:[...(current.games||[]),{...rec,platform:text(platform,100),shelf:shelves.includes(chosen)?chosen:shelves.includes('Backlog')?'Backlog':shelves[0],lastOpened:null}]};
   },{});
  }
  const key=mediaKeys[kind];
  return store.updateSetting('other_media_library_v1',old=>{
   const current=old&&typeof old==='object'?old:{};
   const shelves=[...new Set([...(current.shelvesByKind?.[key]||[]),...(current[key]||[]).map(row=>row.shelf||'Collection')])];
   const shelf=shelves.includes('Collection')?'Collection':shelves[0]||'Collection';
   return {books:[],films:[],albums:[],...current,[key]:[...(current[key]||[]),{...rec,creator:text(creator,150),shelf}]};
  },{books:[],films:[],albums:[]});
 }
 throw Error('Unknown capture type.');
}
const types=[
 ['task','Task','Tarea','✓'],['note','Note','Nota','▤'],['event','Calendar event','Evento','▦'],
 ['expense','Expense','Gasto','−'],['income','Income','Ingreso','+'],
 ['med_use','Use medication / item','Usar medicamento / objeto','+'],['health','Health reading','Lectura de salud','+'],
 ['item','Pack item','Objeto','▣'],['location','Storage place','Lugar','⌂'],['category','Category','Categoría','▧'],
 ['game','Game','Juego','▰'],['book','Book','Libro','▥'],['film','Film','Película','▸'],['album','Album','Álbum','♫'],
 ['bookmark','Saved article','Artículo guardado','★'],
 ['dreams','Dream','Sueño','☾'],['sleep','Sleep','Sueño (descanso)','☽'],['moods','Mood','Estado de ánimo','◉'],['habits','Habit','Hábito','↻'],['vault','Private note','Nota privada','◇']
];
const privateTypes=new Set(['dreams','sleep','moods','habits','vault']);
let activeCapture=null;
export function openQuickCapture({store}){
 if(activeCapture?.el?.open)return;
 const recentKey='tracker-capture-recent:'+(store.accountId||'local'),favoriteKey='tracker-capture-favorites:'+(store.accountId||'local');
 const loadArray=key=>{try{const value=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(value)?value.filter(x=>types.some(t=>t[0]===x)).slice(0,12):[];}catch{return [];}};
 let recents=loadArray(recentKey),favorites=loadArray(favoriteKey);
 let chosen=recents[0]||'task',busy=false,locations=[],categories=[],packItems=[];
 const remember=kind=>{recents=[kind,...recents.filter(x=>x!==kind)].slice(0,8);try{localStorage.setItem(recentKey,JSON.stringify(recents));}catch{};};
 const toggleFavorite=kind=>{favorites=favorites.includes(kind)?favorites.filter(x=>x!==kind):[...favorites,kind];try{localStorage.setItem(favoriteKey,JSON.stringify(favorites));}catch{};drawKinds();};
 const kindBar=h('div',{class:'quick-capture-types'}),search=h('input',{type:'search',placeholder:tr('Find an action…','Buscar una acción…'),'aria-label':tr('Find capture action','Buscar acción')});
 const title=h('input',{type:'text',maxlength:200,required:true,placeholder:tr('What do you want to add?','¿Qué quieres agregar?')});
 const body=h('textarea',{rows:3,placeholder:tr('Details (optional)','Detalles (opcional)')});
 const date=h('input',{type:'date',value:today()}),amount=h('input',{type:'number',min:0,step:'.01',placeholder:'0.00'}),currency=h('select',{},currencies.map(v=>h('option',{value:v},v)));
 const category=h('input',{type:'text',maxlength:100}),account=h('input',{type:'text',maxlength:100});
 const repeat=h('select',{}),time=h('input',{type:'time'}),endTime=h('input',{type:'time'}),timed=h('input',{type:'checkbox'});
 const quantity=h('input',{type:'number',min:0,step:1,value:1}),cat=h('select',{}),location=h('select',{}),rarity=h('select',{},['common','uncommon','rare','legendary'].map((v,i)=>h('option',{value:v},language()==='es'?['Común','Poco común','Raro','Legendario'][i]:v)));
 const healthItem=h('select',{}),readingKind=h('select',{},['Blood pressure (mmHg)','Pulse (bpm)','Measured drug blood level','Observed peak / symptoms','Temperature (°C)','Weight (kg)'].map(v=>h('option',{value:v},v)));
 const creator=h('input',{type:'text',maxlength:150}),status=h('select',{}),url=h('input',{type:'url',placeholder:'https://…'});
 const form=h('form',{class:'form quick-capture-form',onsubmit:e=>{e.preventDefault();save(false);}}),fields=h('div',{class:'quick-capture-fields'}),error=h('p',{class:'form-error',role:'alert'}),saveButton=h('button',{class:'btn primary',type:'button',onclick:()=>save(false)},tr('Save','Guardar')),again=h('button',{class:'btn',type:'button',onclick:()=>save(true)},tr('Save & add another','Guardar y agregar otro'));
 const field=(a,b,node)=>h('label',{},tr(a,b),node);
 const option=(v,n)=>h('option',{value:v},n);
 const repeatLabels={none:['No repeat','Sin repetición'],daily:['Daily','Diaria'],weekly:['Weekly','Semanal'],biweekly:['Every two weeks','Cada dos semanas'],monthly:['Monthly','Mensual'],yearly:['Yearly','Anual']};
 const statusEs={'Backlog':'Pendiente','Playing':'Jugando','Completed':'Terminado','On hold':'En pausa','Dropped':'Abandonado','To read':'Por leer','Reading':'Leyendo','Finished':'Terminado','To watch':'Por ver','Watching':'Viendo','Watched':'Vista','To listen':'Por escuchar','Listening':'Escuchando','Listened':'Escuchado'};
 function fillPlaces(){const c=cat.value,l=location.value;replace(cat,option('',tr('None','Sin categoría')),...categories.map(x=>option(x.id,x.name)));replace(location,option('',tr('None / top level','Ninguno / nivel superior')),...locations.map(x=>option(x.id,x.name)));cat.value=c;location.value=l;}
 function drawKinds(){
  const q=search.value.toLowerCase().trim();
  const options=types.filter(x=>!q||x.join(' ').toLowerCase().includes(q))
    .sort((a,b)=>(favorites.includes(b[0])?1:0)-(favorites.includes(a[0])?1:0)||
      (recents.includes(b[0])?1:0)-(recents.includes(a[0])?1:0)||
      (recents.indexOf(a[0])<0?99:recents.indexOf(a[0]))-(recents.indexOf(b[0])<0?99:recents.indexOf(b[0])));
  replace(kindBar,...options.map(([id,en,es,icon])=>h('div',{class:'quick-capture-choice'},
    h('button',{class:'btn quick-capture-kind'+(chosen===id?' primary':''),type:'button','aria-pressed':String(chosen===id),onclick:()=>{chosen=id;error.textContent='';draw();if(!privateTypes.has(id))title.focus();}},h('span',{'aria-hidden':'true'},icon),tr(en,es)),
    h('button',{class:'quick-capture-favorite',type:'button','aria-pressed':String(favorites.includes(id)),'aria-label':tr('Toggle favorite: ','Marcar favorito: ')+tr(en,es),onclick:()=>toggleFavorite(id)},favorites.includes(id)?'★':'☆'))));
 }
 function draw(){
  drawKinds();const priv=privateTypes.has(chosen);saveButton.textContent=priv?tr('Open encrypted editor','Abrir editor cifrado'):tr('Save','Guardar');again.hidden=priv;
  if(priv){replace(fields,h('p',{class:'hint'},tr('This opens the original encrypted journal editor. Your PIN and private text never go into Quick Capture.','Se abre el editor cifrado original. Tu PIN y texto privado nunca pasan por captura rápida.')));return;}
  const money=['expense','income'].includes(chosen),med=chosen in mediaStatus;
  const rp=repeat.value,st=status.value;
  replace(repeat,...(repeats[chosen]||['none']).map(x=>option(x,tr(...repeatLabels[x]))));if(repeats[chosen]?.includes(rp))repeat.value=rp;
  replace(status,...(mediaStatus[chosen]||[]).map(x=>option(x,language()==='es'?statusEs[x]||x:x)));if(mediaStatus[chosen]?.includes(st))status.value=st;
  if(chosen==='med_use'||chosen==='health'){replace(fields,field('Backpack item','Objeto de la mochila',healthItem),chosen==='med_use'?field('Units used','Unidades usadas',quantity):field('Measurement type','Tipo de medición',readingKind),chosen==='health'?field('Reading','Lectura',title):null,field('Details (optional)','Detalles (opcional)',body));return;}
  replace(fields,field('Title','Título',title),['task','note','expense','income','event'].includes(chosen)?field('Date','Fecha',date):null,
   chosen==='event'?h('label',{class:'check'},timed,tr('Timed event','Evento con hora')):null,chosen==='event'&&timed.checked?h('div',{class:'quick-capture-pair'},field('Starts','Inicio',time),field('Ends (optional)','Fin (opcional)',endTime)):null,
   money?h('div',{class:'quick-capture-pair'},field('Amount','Importe',amount),field('Currency','Moneda',currency)):null,
   money?field('Category','Categoría',category):null,money?field('Account (optional)','Cuenta (opcional)',account):null,repeats[chosen]?field('Repeats','Repetición',repeat):null,
   chosen==='item'?h('div',{class:'quick-capture-pair'},field('Quantity','Cantidad',quantity),field('Rarity','Rareza',rarity)):null,chosen==='item'?field('Category','Categoría',cat):null,['item','location'].includes(chosen)?field(chosen==='location'?'Parent place':'Storage place',chosen==='location'?'Lugar superior':'Lugar',location):null,
   med?field('Status','Estado',status):null,med?field(chosen==='game'?'Platform':'Creator',chosen==='game'?'Plataforma':'Autor / creador',creator):null,chosen==='bookmark'?field('Article URL','URL del artículo',url):null,
   !['category','bookmark'].includes(chosen)?field('Details (optional)','Detalles (opcional)',body):null);
 }
 timed.onchange=draw;search.oninput=drawKinds;form.append(fields,error);
 activeCapture=openSheet({title:tr('Quick Capture','Captura rápida'),body:h('div',{class:'quick-capture'},search,kindBar,form),footer:[h('button',{class:'btn ghost',type:'button',onclick:()=>activeCapture?.close()},tr('Cancel','Cancelar')),again,saveButton],onClose:()=>{activeCapture=null;}});
 activeCapture.el.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();save(e.shiftKey);}});
 async function save(keep){
  if(busy)return;
  if(privateTypes.has(chosen)){remember(chosen);const type=chosen;activeCapture?.close();window.dispatchEvent(new CustomEvent('tracker-private-capture',{detail:{type}}));location.hash='#diary';return;}
  busy=true;saveButton.disabled=again.disabled=true;error.textContent='';
  try{if(chosen==='event'&&timed.checked&&!time.value)throw Error(tr('Choose a starting time.','Elige una hora de inicio.'));await saveQuickCapture(store,{kind:chosen,title:title.value,body:body.value,date:date.value,amount:amount.value,currency:currency.value,category:category.value,account:account.value,repeat:repeat.value,time:timed.checked?time.value:'',endTime:endTime.value,quantity:quantity.value,categoryId:cat.value,locationId:location.value,rarity:rarity.value,creator:creator.value,platform:creator.value,status:status.value,url:url.value,itemId:healthItem.value,readingKind:readingKind.value});window.dispatchEvent(new CustomEvent('tracker-quick-capture-saved',{detail:{kind:chosen}}));remember(chosen);drawKinds();if(keep){title.value=body.value=amount.value=url.value='';title.focus();toast(tr('Saved','Guardado'));refreshLists();}else{activeCapture?.close();toast(tr('Saved','Guardado'));}}
  catch(e){error.textContent=e.message;}finally{busy=false;saveButton.disabled=again.disabled=false;}
 }
 function refreshLists(){Promise.all([store.list('categories'),store.list('locations'),store.list('items')]).then(([c,l,items])=>{categories=c;locations=l;packItems=items;const selected=healthItem.value;replace(healthItem,option('',tr('Choose item / none','Elige objeto / ninguno')),...packItems.map(i=>option(i.id,i.name+' ('+i.quantity+')')));healthItem.value=selected;fillPlaces();}).catch(()=>{});}
 fillPlaces();refreshLists();draw();title.focus();
}
