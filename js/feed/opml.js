import {safeUrl} from './parse.js';

const decode=s=>String(s).replace(/&quot;/gi,'"').replace(/&apos;|&#39;/gi,"'").replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&amp;/gi,'&');
const escape=s=>String(s??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
export function parseOpml(text){
 const xml=String(text??'');
 if(xml.length>2*1024*1024||!/<opml\b/i.test(xml)||!/<body\b/i.test(xml))throw Error('Choose a valid OPML 2.0 outline file.');
 const out=[],seen=new Set();
 for(const match of xml.matchAll(/<outline\b([^>]*?)\/?\s*>/gi)){
  const attrs={};for(const a of match[1].matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/g))attrs[a[1].toLowerCase()]=decode(a[3]);
  const url=safeUrl(attrs.xmlurl);if(!url)continue;
  const kind=/atom/i.test(attrs.type||'')?'atom':'rss',key=kind+'|'+url.toLowerCase();
  if(seen.has(key))continue;seen.add(key);
  out.push({kind,name:String(attrs.text||attrs.title||new URL(url).hostname).trim().slice(0,200),url});
 }
 return out;
}
export function serializeOpml(sources,title='Personal Tracker Feed'){
 const rows=(Array.isArray(sources)?sources:[]).filter(s=>['rss','atom'].includes(s.kind)&&safeUrl(s.url));
 return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0"><head><title>${escape(title)}</title></head><body>\n`+
  rows.map(s=>`  <outline type="${s.kind==='atom'?'atom':'rss'}" text="${escape(s.name)}" title="${escape(s.name)}" xmlUrl="${escape(s.url)}"/>`).join('\n')+
  '\n</body></opml>\n';
}
