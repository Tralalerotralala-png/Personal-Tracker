// Shared route identity, device-local ordering and asynchronous mount sequencing.
export const NAV_ROUTES=[
 ['overview','Overview','board'],['inventory','Pack','pack'],['mud','Weather','weather'],
 ['calendar','Calendar','calendar'],['feed','Feed','feed'],['diary','Logs','moon'],
 ['library','Library','games'],['hub','Personal Hub','board'],['expenses','Expenses','expenses']
];
export const NAV_KEY='tracker-nav-order-v1';
export const normalizeRoute=key=>key==='games'?'library':key;
export function resolveRoute(hash){
 const key=normalizeRoute(String(hash??'').replace(/^#\/?/,''));
 return NAV_ROUTES.some(route=>route[0]===key)?key:'overview';
}
export function orderedNavRoutes(saved){
 const order=Array.isArray(saved)?saved.map(normalizeRoute):[];
 const rank=key=>{const index=order.indexOf(key);return index<0?Number.MAX_SAFE_INTEGER:index;};
 return NAV_ROUTES.slice().sort((a,b)=>rank(a[0])-rank(b[0]));
}
export function readNavOrder(storage=()=>globalThis.localStorage){
 try{return JSON.parse(storage().getItem(NAV_KEY)||'null');}catch{return null;}
}
export function persistNavOrder(routes,storage=()=>globalThis.localStorage){
 try{storage().setItem(NAV_KEY,JSON.stringify(routes.map(normalizeRoute)));return true;}
 catch{return false;}
}
export function createViewMountController(views){
 const mounts=new Map();
 return {
  async show(key,isCurrent=()=>true){
   const view=views[key];
   const first=!mounts.has(key);
   if(first)mounts.set(key,Promise.resolve().then(()=>view.mount()));
   const promise=mounts.get(key);
   try{await promise;}catch(error){if(mounts.get(key)===promise)mounts.delete(key);throw error;}
   if(!isCurrent())return false;
   if(!first||(view.showAfterMount!==false&&view.mount!==view.show))await view.show?.();
   return isCurrent();
  }
 };
}
