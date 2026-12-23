"""No credentials and no live user data: Playwright intercepts config.js."""
from playwright.sync_api import expect, sync_playwright
BASE="http://127.0.0.1:8099/"
for width,height in [(390,844),(1280,900)]:
    with sync_playwright() as p:
        browser=p.chromium.launch(args=["--no-sandbox"])
        ctx=browser.new_context(viewport={"width":width,"height":height},service_workers="block")
        page=ctx.new_page()
        errors=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.route("**/config.js",lambda route: route.fulfill(status=200,content_type="text/javascript",body="export const CONFIG=null;"))
        page.goto(BASE,wait_until="domcontentloaded")
        try:
            page.locator(".top .gear").wait_for(timeout=25000)
        except Exception:
            print("Bootstrap page errors:", errors)
            print("Bootstrap visible body:", page.locator("body").inner_text()[:1800])
            print("Bootstrap failed imports:", page.evaluate("""() => [...performance.getEntriesByType('resource')]
                .filter(entry => entry.responseStatus >= 400).map(entry => ({
                    url: entry.name, status: entry.responseStatus
                }))"""))
            raise
        assert page.locator(".widget").count()>=3,"Dashboard widgets missing"
        first_widget=page.locator(".overview .widget").first
        first_widget.wait_for(state="visible",timeout=10000)
        rect=first_widget.bounding_box()
        assert rect and 0<=rect["y"]<height,"Overview widgets were pushed below the viewport"
        # Stress asynchronous tab mounts: only the final requested view may
        # complete its navigation and hide the current screen.
        page.evaluate("""async () => {
          for (const name of ['calendar','diary','library','hub','inventory','overview']) {
            location.hash='#'+name;
            await new Promise(resolve=>setTimeout(resolve,1));
          }
        }""")
        page.wait_for_timeout(350)
        assert page.locator('main [data-view]:not([hidden])').count()==1,"Multiple tabs stayed visible after rapid navigation"
        assert page.locator('main [data-view="overview"]').is_visible(),"The latest navigation did not win"
        assert not errors,"Rapid navigation raised browser errors: "+str(errors)
        # Every current route and the legacy Games URL must mount the real main view.
        for route in ['inventory','mud','calendar','feed','diary','library','hub','expenses','overview']:
            page.evaluate("route=>location.hash='#'+route",route)
            page.locator(f'main [data-view="{route}"]:not([hidden])').wait_for(state="visible")
            page.locator(f'.hotbar .slot[data-route="{route}"][aria-current="page"]').wait_for(state="visible")
        page.evaluate("location.hash='#games'")
        page.wait_for_function("()=>location.hash==='#library'")
        page.locator('main [data-view="library"]:not([hidden])').wait_for(state="visible")
        page.evaluate("location.hash='#overview'")
        page.locator('main [data-view="overview"]:not([hidden])').wait_for(state="visible")
        # Dashboard cards resolve the same individual cover records as the Library.
        widget_covers=page.evaluate("""async()=>{
          const {createStore}=await import('./js/data/store.js');
          const {createMemoryAdapter}=await import('./js/data/adapters.js');
          const {createCoverStorage}=await import('./js/data/media-covers.js');
          const {mountWidget}=await import('./js/widgets/registry.js');
          const store=createStore({adapter:createMemoryAdapter()});
          const canvas=document.createElement('canvas');canvas.width=12;canvas.height=12;
          const image=canvas.toDataURL('image/png');
          const fields=await createCoverStorage(store).prepare({},image);
          await store.setSetting('game_library_v1',{games:[{id:'widget-cover',title:'Widget cover',status:'Playing',lastOpened:'2026-01-01',...fields}]});
          const hosts=['games','recent'].map(()=>document.createElement('div'));
          const widgets=hosts.map((el,i)=>mountWidget(['games','recent'][i],el,{store}));
          try{
            for(let i=0;i<50&&!hosts.every(el=>el.querySelector('img'));i++)await new Promise(r=>setTimeout(r,20));
            return hosts.every(el=>el.querySelector('img')?.getAttribute('src')===image);
          }finally{widgets.forEach(w=>w.destroy());}
        }""")
        assert widget_covers,"Dashboard game widgets lost the uploaded cover reference"

        # Songbridge adaptation: imported song metadata lands in Albums without
        # touching existing ratings, notes, shelves or requiring provider login.
        songbridge_ui=page.evaluate("""async () => {
          const {createStore}=await import('./js/data/store.js');
          const {createMemoryAdapter}=await import('./js/data/adapters.js');
          const {createMediaLibraryView}=await import('./js/ui/media-library.js');
          const store=createStore({adapter:createMemoryAdapter()});
          await store.setSetting('other_media_library_v1',{books:[],films:[],albums:[
            {id:'keep',title:'Record',creator:'Artist',rating:8.5,
             notes:'Keep this',shelf:'My shelf',status:'Listened',journal:[{text:'Old note'}]}
          ]});
          const view=createMediaLibraryView({store});
          document.body.append(view.el);
          await view.mount();
          const albums=[...view.el.querySelectorAll('.media-category-tabs button')]
            .find(button=>/Albums|Álbumes/i.test(button.textContent));
          albums?.click();
          await new Promise(resolve=>setTimeout(resolve,100));
          const picker=view.el.querySelector('input[accept*=".csv"]');
          if(!picker){view.el.remove();return {picker:false};}
          const files=new DataTransfer();
          files.items.add(new File(['Title,Artist,Album,Duration\\nNew,Artist,Record,3:21\\n'],
            'songs.csv',{type:'text/csv'}));
          picker.files=files.files;
          picker.dispatchEvent(new Event('change',{bubbles:true}));
          let sheet;
          for(let tries=0;tries<35;tries++){
            sheet=[...document.querySelectorAll('dialog.sheet[open]')].at(-1);
            if(sheet)break;
            await new Promise(resolve=>setTimeout(resolve,30));
          }
          const preview=sheet?.textContent||'';
          const confirm=sheet?.querySelector('.sheet-foot button.primary');
          confirm?.click();
          let saved;
          for(let tries=0;tries<35;tries++){
            saved=await store.getSetting('other_media_library_v1');
            if(saved?.albums?.[0]?.tracklist?.length)break;
            await new Promise(resolve=>setTimeout(resolve,30));
          }
          sheet?.open&&sheet.close();
          view.el.remove();
          const record=saved?.albums?.[0];
          return {picker:true,preview:/New albums|Álbumes nuevos/.test(preview),
            tracks:record?.tracklist?.length||0,rating:record?.rating,
            notes:record?.notes,shelf:record?.shelf,journal:record?.journal?.length||0};
        }""")
        assert songbridge_ui=={"picker":True,"preview":True,"tracks":1,"rating":8.5,
            "notes":"Keep this","shelf":"My shelf","journal":1},songbridge_ui

        # Verify the real IndexedDB transaction, not only the in-memory test
        # adapter: device erasure must clear photo/cache metadata as well.
        erased=page.evaluate("""async () => {
          const {openIdbAdapter}=await import('./js/data/adapters.js');
          const {createStore}=await import('./js/data/store.js');
          const adapter=await openIdbAdapter('tracker-erase-atomic-regression');
          const store=createStore({adapter});
          await store.upsert('items',{id:'tmp-private',name:'Sensitive record'});
          await store.meta.set('photo:tmp-private',{dataUrl:'SENSITIVE'});
          await store.meta.set('sync-conflict:test',{value:'SENSITIVE'});
          await store.eraseDeviceCache();
          return {items:(await adapter.getAll('items')).length,
            meta:(await adapter.getAll('meta')).length,
            outbox:(await adapter.getAll('outbox')).length};
        }""")
        assert erased=={"items":0,"meta":0,"outbox":0},"Device erasure left cached data: "+str(erased)
        # B2 daily practice keeps the old beginner history and reveals the
        # next turn in an accessible sheet rather than growing a small widget.
        dialogue_ui=page.evaluate("""async () => {
          const {createPhraseOfDay}=await import('./js/ui/daily-phrases.js');
          const old=createPhraseOfDay({date:new Date(2026,10,20)});
          const newDay=createPhraseOfDay({date:new Date(2026,10,21)});
          const olderChar=!!old.querySelector('.phrase-char');
          const compact=document.createElement('div');
          compact.className='widget wd-phrase';
          const body=document.createElement('div');
          body.className='widget-body';compact.append(body);
          body.append(newDay);document.body.append(compact);
          const before={oldChar:olderChar,b2:newDay.classList.contains('phrase-b2-panel'),
            speech:!!newDay.querySelector('.phrase-b2-pattern'),
            turns:[...newDay.querySelectorAll('.phrase-b2-turn-head')].filter(x=>!x.closest('[hidden]')).length,
            pinyin:!!newDay.querySelector('[lang="zh-Latn-pinyin"]'),
            replyHidden:!!newDay.querySelector('.phrase-b2-answer[hidden]')};
          const toggle=newDay.querySelector('.phrase-b2-toggle');
          toggle.click();
          const sheet=[...document.querySelectorAll('dialog.sheet[open]')].at(-1);
          const reply=sheet?.querySelector('.phrase-b2-answer');
          const after={sheet:!!sheet,reply:!!reply&&!reply.hidden,
            notes:!!sheet?.querySelector('.phrase-b2-tip'),
            vocab:sheet?.querySelectorAll('.phrase-b2-vocab').length||0,
            pinyin:sheet?.querySelectorAll('[lang="zh-Latn-pinyin"]').length||0,
            inlineGlosses:sheet?.querySelectorAll('.phrase-b2-gloss-word').length||0,
            separateGlossPanel:!!sheet?.querySelector('.phrase-b2-literal')};
          sheet?.close();compact.remove();
          return {before,after};
        }""")
        assert dialogue_ui["before"]=={"oldChar":True,"b2":True,"speech":True,"turns":1,"pinyin":True,"replyHidden":True},dialogue_ui
        assert dialogue_ui["after"]["sheet"] and dialogue_ui["after"]["reply"] and dialogue_ui["after"]["notes"] and dialogue_ui["after"]["vocab"]==2 and dialogue_ui["after"]["pinyin"]>=2 and dialogue_ui["after"]["inlineGlosses"]>=3 and not dialogue_ui["after"]["separateGlossPanel"],dialogue_ui

        # The weather city must precede the live weather icon, never live in
        # a trailing sliver that splits the final character onto another line.
        city_layout=page.evaluate("""async () => {
          const {mountWidget}=await import('./js/widgets/registry.js');
          const store={getSetting:async()=>({}),subscribe:()=>()=>{}};
          const weather={getState:()=>({
            status:'ok',place:{name:'Example City'},
            current:{temperature_2m:14,weather_code:2},rows:[],summary:null
          }),subscribe:()=>()=>{}};
          const results=[];
          for(const width of [320,235]){
            const widget=document.createElement('section');
            widget.className='widget wd-mud';
            widget.style.cssText='position:fixed;top:5px;left:5px;width:'+width+'px;height:245px;z-index:9999';
            const body=document.createElement('div');body.className='widget-body';
            widget.append(body);document.body.append(widget);
            const instance=mountWidget('mud',body,{weather,store,interactive:true});
            const deadline=performance.now()+5000;
            while(!body.querySelector('.w-weather-place') && performance.now()<deadline){
              await new Promise(resolve=>requestAnimationFrame(resolve));
            }
            const city=body.querySelector('.w-weather-place');
            const icon=body.querySelector('.w-weather-glyph');
            results.push({width,text:city?.textContent,whitespace:city?getComputedStyle(city).whiteSpace:null,
              wraps:city?city.scrollHeight>city.clientHeight+2:true,
              beforeIcon:!!city&&!!icon&&city.getBoundingClientRect().left<icon.getBoundingClientRect().left,
              allTextFits:width!==320||city.scrollWidth<=city.clientWidth+2});
            instance.destroy();widget.remove();
          }
          return results;
        }""")
        assert len(city_layout)==2 and all(x["text"]=="Example City" and x["whitespace"]=="nowrap" and not x["wraps"] and x["beforeIcon"] and x["allTextFits"] for x in city_layout),city_layout

        # A partial forecast must occupy the entire row, never reserve a
        # blank seventh column; wrapped mobile rows must fill their own width.
        forecast_widths=page.evaluate("""async () => {
          const {mountWidget}=await import('./js/widgets/registry.js');
          const store={getSetting:async()=>({}),subscribe:()=>()=>{}};
          const sizes=window.innerWidth>=900
            ?[[1270,1],[1270,3],[1270,6],[1270,7],[900,6],[620,6]]
            :[[390,6],[320,7],[390,3],[320,1]];
          const results=[];
          for(const [width,count] of sizes){
            const weather={getState:()=>({
              status:'ok',place:{name:'Example City'},
              current:{temperature_2m:24,weather_code:3,uv_index:2},
              summary:null,
              rows:Array.from({length:count},(_,i)=>({
                date:new Date(Date.UTC(2026,10,21+i)).toISOString().slice(0,10),
                phase:i===0?'today':'future',
                raw:{weather_code:3,tmax:24,precip:.3},
                label:'Dry',index:i
              }))
            }),subscribe:()=>()=>{}};
            const widget=document.createElement('section');
            widget.className='widget wd-mud';
            widget.style.cssText='position:fixed;top:4px;left:4px;width:'+width+'px;height:420px;z-index:9999';
            const body=document.createElement('div');
            body.className='widget-body';widget.append(body);document.body.append(widget);
            const instance=mountWidget('mud',body,{weather,store,interactive:true});
            await new Promise(resolve=>setTimeout(resolve,80));
            const grid=body.querySelector('.w-forecast-cards');
            const cards=[...body.querySelectorAll('.w-forecast-day')];
            if(grid&&cards.length){
              const g=grid.getBoundingClientRect(),bounds=cards.map(x=>x.getBoundingClientRect());
              results.push({width,count,rendered:cards.length,display:getComputedStyle(grid).display,
                leftGap:Math.round(Math.min(...bounds.map(x=>x.left))-g.left),
                rightGap:Math.round(g.right-Math.max(...bounds.map(x=>x.right))),
                overflow:grid.scrollWidth>grid.clientWidth+2});
            }else results.push({width,count,rendered:cards.length,missing:true});
            instance.destroy();widget.remove();
          }
          return results;
        }""")
        assert all(x["rendered"]==x["count"] and not x.get("missing") and
                   abs(x["leftGap"])<=4 and abs(x["rightGap"])<=4 and
                   not x["overflow"] for x in forecast_widths),forecast_widths
        # Spanish translations and literal word chunks work from a compact
        # dashboard widget, and history lists both target languages and their
        # English/Spanish meanings.
        spanish_ui=page.evaluate("""async () => {
          const {createPhraseOfDay,openPhraseHistory}=await import('./js/ui/daily-phrases.js');
          const original=localStorage.getItem('tracker-language');
          localStorage.setItem('tracker-language','es');
          try{
            const beginner=createPhraseOfDay({date:new Date(2026,10,20)});
            const compact=document.createElement('section');
            compact.className='widget wd-phrase';
            const body=document.createElement('div');body.className='widget-body';
            const phrase=createPhraseOfDay({date:new Date(2026,10,21)});
            body.append(phrase);compact.append(body);document.body.append(compact);
            const translated=phrase.querySelector('.phrase-b2-english')?.textContent||'';
            phrase.querySelector('.phrase-b2-toggle').click();
            const sheet=[...document.querySelectorAll('dialog.sheet[open]')].at(-1);
            const chips=sheet?.querySelectorAll('.phrase-b2-gloss-word')||[];
            chips[0]?.click();
            const note=sheet?.querySelector('.phrase-b2-main-gloss')?.textContent||'';
            const glossCount=chips.length;
            const both=sheet?.querySelectorAll('.phrase-b2-translations p')||[];
            const response=sheet?.querySelector('.phrase-b2-answer');
            const detail={spanish:translated.includes('En principio'),
              beginnerSpanish:beginner.textContent.includes('Significado:'),
              glossary:glossCount>=10&&note.includes('—')&&!note.includes('EN:')&&!note.includes('ES:'),
              response:!!response&&!response.hidden,
              singleLanguageReply:both.length===0&&!!response?.querySelector('.phrase-b2-english')?.textContent?.includes('ES')};
            sheet?.close();compact.remove();
            openPhraseHistory();
            const history=[...document.querySelectorAll('dialog.sheet[open]')].at(-1);
            const first=history?.querySelector('.phrase-history-row');
            detail.history=!!first?.querySelector('[lang="zh-Hans"]')&&
              !!first?.querySelector('[lang="de"]')&&
              !!first?.querySelector('.phrase-history-meaning [lang="es"]')&&
              !first?.querySelector('.phrase-history-meaning [lang="en"]');
            history?.close();
            return detail;
          }finally{
            if(original===null)localStorage.removeItem('tracker-language');
            else localStorage.setItem('tracker-language',original);
          }
        }""")
        assert spanish_ui=={"spanish":True,"beginnerSpanish":True,"glossary":True,"response":True,
                          "singleLanguageReply":True,"history":True},spanish_ui

        # Actual Chromium integration: forecast-only days, meter, current UV,
        # and daily peak UV. Unavailable later dates now carry estimated wetness.
        agenda_fit=page.evaluate("""async () => {
          const {mountWidget}=await import('./js/widgets/registry.js');
          const {todayKeyLocal,addDaysKey}=await import('./js/calendar/recurrence.js');
          const from=todayKeyLocal(),tomorrow=addDaysKey(from,1),missing=addDaysKey(from,4);
          const raw={weather_code:0,uvMax:8};
          const dates=[from,tomorrow];
          const events=[
            {id:'one',title:'Forecast only today',starts_at:from+'T12:00:00',all_day:false},
            {id:'two',title:'Forecast only tomorrow',starts_at:tomorrow+'T12:00:00',all_day:false},
            {id:'three',title:'Estimated final day',starts_at:missing+'T12:00:00',all_day:false}
          ];
          const store={list:async()=>events,subscribe:()=>()=>{}};
          const weather={
            getState:()=>({rows:dates.map((date,i)=>({date,index:20+i*15,label:'Dry',
              phase:i===0?'today':'future',raw})),
              status:'ok',current:{uv_index:5}}),
            subscribe:()=>()=>{}
          };
          const widget=document.createElement('section');
          widget.className='widget wd-calendar';
          widget.style.cssText='position:fixed;top:10px;left:10px;width:350px;height:230px;z-index:9999';
          const head=document.createElement('header');head.className='widget-head';head.textContent='Coming up';
          const body=document.createElement('div');body.className='widget-body';
          widget.append(head,body);document.body.append(widget);
          const instance=mountWidget('calendar',body,{store,weather,interactive:true});
          await new Promise(resolve=>setTimeout(resolve,380));
          const labels=[...body.querySelectorAll('.w-cal-day')].map(x=>({
            date:x.dataset.date,meter:!!x.querySelector('.mud-bar'),dailyUV:x.textContent.includes('Peak UV 8'),estimated:x.textContent.includes('Est.')
          }));
          const result={labels,uv:body.textContent.includes('UV index 5'),
            estimated:body.textContent.includes('Estimated final day'),unavailable:body.textContent.includes('Unavailable'),
            height:body.clientHeight,scrollHeight:body.scrollHeight};
          instance.destroy();widget.remove();
          return result;
        }""")
        assert len(agenda_fit["labels"])==3 and all(row["meter"] for row in agenda_fit["labels"]),agenda_fit
        assert sum(row["dailyUV"] for row in agenda_fit["labels"])==2,agenda_fit
        assert any(row["estimated"] for row in agenda_fit["labels"]),agenda_fit
        assert agenda_fit["uv"] and agenda_fit["estimated"] and not agenda_fit["unavailable"],agenda_fit
        assert agenda_fit["scrollHeight"]<=agenda_fit["height"]+8,"Coming Up needed internal scroll: "+str(agenda_fit)
        # A day-detail drawer renders both hourly rain and UV on one compact
        # chart, and omits the UV curve if the model returns no UV values.
        chart_result=page.evaluate("""async () => {
          const {renderHourlyDay}=await import('./js/ui/day-hourly.js');
          const rows=Array.from({length:24},(_,i)=>({
            time:'2026-11-21T'+String(i).padStart(2,'0')+':00',
            precipitation:i===14?0.5:0,probability:i===14?45:0,
            uv_index:i>6&&i<19?Math.round((19-i)*(i-6)/4):0
          }));
          const a=renderHourlyDay(rows,'2026-11-21','America/Mexico_City');
          const info={charts:a?.querySelectorAll('.day-hourly-chart').length||0,
            rects:a?.querySelectorAll('.hourly-column').length||0,
            uv:!!a?.textContent.includes('UV over the day')};
          const empty=renderHourlyDay(rows.map(({uv_index,...x})=>x),'2026-11-21');
          info.noUv=empty?.querySelectorAll('.day-hourly-chart').length===1;
          return info;
        }""")
        assert chart_result=={"charts":2,"rects":48,"uv":True,"noUv":True},chart_result

        # Clicking celestial event opens local prose rather than a source-code
        # repository, on both mobile and desktop widget dimensions.
        sky_explanation=page.evaluate("""async () => {
          const {mountWidget}=await import('./js/widgets/registry.js');
          const widget=document.createElement('section');widget.className='widget wd-sky';
          widget.style.cssText='position:fixed;top:10px;left:10px;width:340px;height:240px;z-index:9999';
          const body=document.createElement('div');body.className='widget-body';
          widget.append(body);document.body.append(widget);
          const instance=mountWidget('sky',body,{weather:{getState:()=>({place:null}),subscribe:()=>()=>{}},interactive:true});
          await new Promise(resolve=>setTimeout(resolve,400));
          const button=body.querySelector('.w-sky-event');
          if(!button){instance.destroy();widget.remove();return {count:0};}
          button.click();
          const dialog=document.querySelector('dialog.sheet[open]');
          const result={count:body.querySelectorAll('.w-sky-event').length,
            explanation:dialog?.querySelector('.sky-explanation')?.textContent||'',
            links:[...body.querySelectorAll('a[href]')].map(a=>a.href)};
          dialog?.close();instance.destroy();widget.remove();
          return result;
        }""")
        assert sky_explanation["count"]>=1 and "What is happening" in sky_explanation["explanation"],sky_explanation
        assert "What it might mean" in sky_explanation["explanation"],sky_explanation
        assert not sky_explanation["links"],sky_explanation
        # Real mobile/desktop SVG DOM: layered sprites have two complete
        # directions; the classic style remains immediately available.
        page.evaluate("location.hash='#inventory'")
        art=page.locator(".inventory .tile svg.sprite-stacked-asset")
        art.first.wait_for(state="visible",timeout=15000)
        # Visibility can precede the artwork's first completed render.
        page.wait_for_function("""() => {
          const svg=document.querySelector('.inventory .tile svg.sprite-stacked-asset');
          return svg?.querySelector('.sprite-stack-direction-a')?.childElementCount>0 &&
            svg.querySelector('.sprite-stack-direction-b')?.childElementCount>0 &&
            svg.getBBox().width>0;
        }""",timeout=10000)
        pixels=art.first.evaluate("""svg => ({
          a:svg.querySelector('.sprite-stack-direction-a')?.childElementCount||0,
          b:svg.querySelector('.sprite-stack-direction-b')?.childElementCount||0,
          bbox:svg.getBBox().width
        })""")
        assert pixels["a"]>0 and pixels["b"]>0 and pixels["bbox"]>0,"Stacked pixel art was blank"
        page.evaluate("""() => {
          document.documentElement.dataset.spriteStyle='flat';
          window.dispatchEvent(new Event('tracker-sprite-style-change'));
        }""")
        page.locator(".inventory .tile .sprite-stack-face").first.wait_for(state="visible",timeout=10000)
        assert page.locator(".inventory .tile svg.sprite-stacked-asset").count()==0,"Classic flat mode still rendered stacks"
        page.evaluate("""() => {
          document.documentElement.dataset.spriteStyle='stack';
          window.dispatchEvent(new Event('tracker-sprite-style-change'));
        }""")
        page.locator(".inventory .tile svg.sprite-stacked-asset").first.wait_for(state="visible",timeout=10000)
        page.evaluate("location.hash='#overview'")
        page.locator(".overview .widget").first.wait_for(state="visible",timeout=10000)

        stray_text=page.locator("#app").evaluate(
            "(el) => [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => n.textContent.trim())"
        )
        assert not stray_text,"Unexpected text nodes in app grid: "+str(stray_text)
        # A real IndexedDB transaction must preserve a losing local edit and
        # its recoverable conflict copy atomically, not just in memory tests.
        pull_case=page.evaluate("""async () => {
          const {openIdbAdapter}=await import('./js/data/adapters.js');
          const db=await openIdbAdapter('tracker-regression-pull-conflict');
          for(const table of ['items','outbox','meta'])await db.clear(table);
          const id='77777777-7777-4777-8777-777777777777';
          await db.put('items',{id,name:'Offline edit',updated_at:'2026-11-20T09:00:00Z'});
          await db.put('outbox',{key:'items:'+id,table:'items',id});
          await db.applyRemoteRow('items',{
            id,name:'Other-device version',updated_at:'2026-11-21T09:00:00Z',
            synced_at:'2026-11-21T09:00:01Z'
          });
          const saved=await db.getAll('meta');
          return {name:(await db.get('items',id)).name,outbox:(await db.getAll('outbox')).length,
            conflicts:saved.filter(x=>x.key.startsWith('sync-conflict:')).map(x=>x.value.local.name)};
        }""")
        assert pull_case=={"name":"Other-device version","outbox":0,"conflicts":["Offline edit"]},pull_case
        # A stale upload must not remove a newer photo queue entry after an
        # IndexedDB transaction has committed that newer upload marker.
        photo_case=page.evaluate("""async () => {
          const {openIdbAdapter}=await import('./js/data/adapters.js');
          const db=await openIdbAdapter('tracker-regression-photo-queue');
          await db.clear('meta');
          const key='photoq:77777777-7777-4777-8777-777777777777';
          await db.put('meta',{key,value:{path:'photo-A.webp'}});
          await db.put('meta',{key,value:{path:'photo-B.webp'}});
          const stale=await db.deleteMetaIfPath(key,'photo-A.webp');
          const kept=(await db.get('meta',key))?.value?.path;
          const current=await db.deleteMetaIfPath(key,'photo-B.webp');
          return {stale,kept,current,empty:(await db.get('meta',key))===undefined};
        }""")
        assert photo_case=={"stale":False,"kept":"photo-B.webp","current":True,"empty":True},photo_case
        # An older signed URL request must not overwrite a newly selected
        # photo's cache in the real IndexedDB adapter.
        download_cache=page.evaluate("""async () => {
          const {openIdbAdapter}=await import('./js/data/adapters.js');
          const db=await openIdbAdapter('tracker-regression-photo-cache');
          await db.clear('items');await db.clear('meta');
          const id='88888888-8888-4888-8888-888888888888';
          await db.put('items',{id,photo_path:'old.webp'});
          await db.put('meta',{key:'photo:'+id,value:{path:'new.webp',dataUrl:'data:new'}});
          const blocked=await db.cachePhotoIfCurrent(id,'old.webp','data:stale');
          const kept=(await db.get('meta','photo:'+id))?.value;
          await db.put('items',{id,photo_path:'new.webp'});
          const accepted=await db.cachePhotoIfCurrent(id,'new.webp','data:refresh');
          const fresh=(await db.get('meta','photo:'+id))?.value;
          return {blocked,kept,accepted,fresh};
        }""")
        assert download_cache=={
          "blocked":False,"kept":{"path":"new.webp","dataUrl":"data:new"},
          "accepted":True,"fresh":{"path":"new.webp","dataUrl":"data:refresh"}
        },download_cache
        skip=page.locator(".skip-link")
        skip.focus()
        assert skip.bounding_box()["y"]>=0,"Keyboard skip link did not appear on focus"
        skip.press("Enter")
        assert page.evaluate("document.activeElement.id")=="main","Skip link did not move keyboard focus to main content"
        # The global Library route uses a combined books/vinyl icon;
        # Games inside Library uses its distinct controller icon.
        library_nav=page.locator('.hotbar .slot[data-route="library"] .library-nav-art')
        assert library_nav.count()==1
        assert library_nav.evaluate("el=>el.complete&&el.naturalWidth===72")
        bounds=library_nav.bounding_box()
        limit=28 if width<=480 else 36
        expected=25 if width<=480 else 32
        assert bounds and 0<bounds['width']<=limit and 0<bounds['height']<=limit,bounds
        assert abs(bounds['width']-expected)<=1 and abs(bounds['height']-expected)<=1,bounds
        reference=page.locator('.hotbar .slot[data-route="calendar"] .slot-icon svg').bounding_box()
        assert reference and all(abs(bounds[k]-reference[k])<=1 for k in ('width','height')),(bounds,reference)
        # Exercise the real navigation controller with a quota-failing storage write.
        nav_failure=page.evaluate("""() => {
          const nav=document.querySelector('.hotbar');
          const routes=()=>[...nav.children].map(el=>el.dataset.route);
          const before=routes();
          const [from,to]=before;
          const setItem=Storage.prototype.setItem;
          const errors=[];
          const onError=e=>errors.push(e.message);
          window.addEventListener('error',onError);
          const move=(a,b)=>window.dispatchEvent(new CustomEvent('tracker-nav-change',{detail:{from:a,to:b}}));
          let changed,restored;
          try {
            Storage.prototype.setItem=function(key,value){
              if(key==='tracker-nav-order-v1')throw new DOMException('Test quota failure','QuotaExceededError');
              return setItem.call(this,key,value);
            };
            move(from,to);
            changed=routes()[0]===to&&routes()[1]===from;
            move(from,to);
            restored=JSON.stringify(routes())===JSON.stringify(before);
          } finally {
            Storage.prototype.setItem=setItem;
            window.removeEventListener('error',onError);
          }
          return {changed,restored,errors};
        }""")
        assert nav_failure=={'changed':True,'restored':True,'errors':[]},nav_failure
        assert page.locator('.toast').filter(has_text='Could not save navigation order').count()>=1
        # Customize a non-backpack icon, then verify it persists across reloads.
        page.locator(".top .gear").click()
        page.locator(".settings-tabs button",has_text="Appearance").click()
        before_order=page.locator('.hotbar .slot').evaluate_all("nodes=>nodes.map(n=>n.dataset.route)")
        page.get_by_role("button",name="Move Library earlier",exact=True).click()
        after_order=page.locator('.hotbar .slot').evaluate_all("nodes=>nodes.map(n=>n.dataset.route)")
        assert after_order.index('library')==before_order.index('library')-1
        assert page.evaluate("JSON.parse(localStorage.getItem('tracker-nav-order-v1'))")==after_order
        page.get_by_role("button",name="Move Library later",exact=True).click()
        assert page.locator('.hotbar .slot').evaluate_all("nodes=>nodes.map(n=>n.dataset.route)")==before_order
        page.get_by_role("button",name="Customize navigation icons").click()
        picker=page.locator("dialog.sheet[open]").last
        picker.locator('select[aria-label="Section to customize"]').select_option("library")
        preview=picker.locator('.nav-icon-preview > .library-nav-art')
        preview.wait_for(state='visible')
        page.wait_for_function("()=>{const el=document.querySelector('dialog[open] .nav-icon-preview > .library-nav-art');return el&&el.complete&&el.naturalWidth===72;}")
        preview_bounds=preview.bounding_box()
        assert preview_bounds and all(abs(preview_bounds[k]-76)<=1 for k in ('width','height')),preview_bounds
        picker.locator('select[aria-label="Alternate icon"]').select_option("gear")
        picker.locator('input[aria-label="Icon color"]').fill("#bc6745")
        picker.get_by_role("button",name="Save icons").click()
        assert page.evaluate("JSON.parse(localStorage.getItem('tracker-nav-icon-choices-v1')).library.glyph")=="gear"
        # The optional Kubai modes update both the shell and Overview immediately.
        icon_style=page.locator("#st-icon-style")
        assert icon_style.input_value()=="classic"
        for style,kind in [("kubai","layered"),("minimal","line")]:
            icon_style.select_option(style)
            page.wait_for_function("(style)=>document.documentElement.dataset.iconStyle===style",arg=style)
            page.locator('.slot[data-route="calendar"] svg.kubai-'+kind).wait_for(state="attached")
            assert page.locator('.slot[data-route="expenses"] svg.kubai-'+("duotone" if style=="kubai" else "line")).count()==1
            assert page.locator('.top .gear svg.kubai-line').count()==1
            assert page.locator('.slot[data-route="library"] .slot-icon svg.kubai-icon').count()==0,"User's custom library icon was replaced"
            assert page.locator('.slot[data-route="mud"] .slot-icon svg.kubai-icon').count()==0
            assert page.locator('.slot[data-route="diary"] .slot-icon svg.kubai-icon').count()==0
            assert page.locator('.kubai-style-preview svg.kubai-icon').count()==4
            assert page.locator('.overview .widget-head svg.kubai-icon').count()>=1
            assert page.evaluate("""() => {
              const ids=[...document.querySelectorAll('svg.kubai-icon [id]')].map(el=>el.id);
              return ids.length===new Set(ids).size;
            }"""),"Kubai SVG definition IDs collided"
        icon_style.select_option("kubai")
        page.wait_for_function("()=>document.documentElement.dataset.iconStyle==='kubai'")
        # Light palette controls must remain readable, including selected nav and primary actions.
        for palette,preset in [("Lavender Dawn","dawn"),("Paper Archive","parchment")]:
            page.locator(".theme-choice",has_text=palette).click()
            page.wait_for_function("(id)=>document.documentElement.dataset.theme===id",arg=preset)
            ratios=page.evaluate("""() => {
              const rgb=value=>{const nums=[...String(value).matchAll(/[-+]?(?:\\d*\\.)?\\d+(?:e[-+]?\\d+)?/gi)].slice(0,3).map(x=>Number(x[0]));return String(value).startsWith('color(srgb')?nums:nums.map(n=>n/255);};
              const lum=value=>{const [r,g,b]=rgb(value).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return r*.2126+g*.7152+b*.0722;};
              const ratio=(a,b)=>{const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
              const input=document.createElement('input'),button=document.createElement('button');
              input.type='text';button.className='btn primary';document.body.append(input,button);
              const i=getComputedStyle(input),b=getComputedStyle(button),nav=getComputedStyle(document.querySelector('.slot.on'));
              const data={input:ratio(i.color,i.backgroundColor),button:ratio(b.color,b.backgroundColor),nav:ratio(nav.color,nav.backgroundColor),scheme:getComputedStyle(document.documentElement).colorScheme};
              input.remove();button.remove();return data;
            }""")
            assert ratios["scheme"]=="light",ratios
            assert min(ratios["input"],ratios["button"],ratios["nav"])>=4.5,(palette,ratios)
        page.locator(".theme-choice",has_text="Original / Classic").click()
        page.wait_for_function("() => document.documentElement.dataset.theme==='classic'")
        page.keyboard.press("Escape")
        page.reload(wait_until="domcontentloaded")
        page.locator(".top .gear").wait_for(timeout=25000)
        assert "#bc6745" in page.locator('.slot[data-route="library"] .slot-icon').inner_html()
        page.wait_for_function("()=>document.documentElement.dataset.iconStyle==='kubai'")
        assert page.locator('.slot[data-route="calendar"] svg.kubai-layered').count()==1
        # Restore classic before the remaining visual regressions.
        page.locator(".top .gear").click()
        page.locator(".settings-tabs button",has_text="Appearance").click()
        page.locator("#st-icon-style").select_option("classic")
        page.wait_for_function("()=>document.documentElement.dataset.iconStyle==='classic'")
        assert page.locator(".hotbar svg.kubai-icon, .top svg.kubai-icon").count()==0
        page.keyboard.press("Escape")
        if width<899:
            page.evaluate("location.hash='#expenses'")
            page.locator('.slot[data-route="expenses"][aria-current="page"]').wait_for(timeout=10000)
            page.wait_for_timeout(150)
            x=page.locator('.slot[data-route="expenses"]').bounding_box()
            assert x and 0<=x["x"]<width and x["x"]+x["width"]<=width+3,"Active mobile tab not revealed"
            page.evaluate("location.hash='#overview'")
        page.locator(".overview .widget").first.wait_for(state="visible",timeout=10000)
        # End-to-end pharmacy stock: use, calendar record, undo, and exact refund.
        page.evaluate("location.hash='#inventory'")
        page.locator('.inventory:not([hidden]) .fab').click()
        page.locator('#it-name').fill('Example tablet stock test')
        page.locator('#it-cat').select_option('c0000000-0000-4000-8000-000000000007')
        page.locator('#it-qty').fill('10')
        page.locator('#it-qty').dispatch_event('change')
        page.locator('dialog.sheet[open] .sheet-foot .btn.primary').click()
        item=page.locator('.inventory .pack-use-wrap').filter(has_text='Example tablet stock test')
        item.wait_for(state='visible',timeout=10000)
        assert 'quantity 10' in item.locator('.tile').get_attribute('aria-label')
        item.get_by_role('button',name='Use',exact=True).click()
        page.wait_for_function("()=>[...document.querySelectorAll('.inventory .tile')].some(e=>e.getAttribute('aria-label')?.includes('Example tablet stock test')&&e.getAttribute('aria-label')?.includes('quantity 9'))")
        page.evaluate("location.hash='#calendar'")
        page.locator('.calendar:not([hidden]) .cal-month-nav').get_by_role('button',name='Today',exact=True).click()
        today_cell=page.locator('.calendar .cal-day.today')
        today_cell.locator('.cal-health-count').wait_for(state='visible',timeout=10000)
        today_cell.click()
        usage=page.locator('dialog.sheet[open] .day-health-host .health-dose').filter(has_text='Example tablet stock test')
        usage.get_by_role('button',name='Undo',exact=True).click()
        usage.wait_for(state='detached',timeout=10000)
        page.keyboard.press('Escape')
        page.evaluate("location.hash='#inventory'")
        page.wait_for_function("()=>[...document.querySelectorAll('.inventory .tile')].some(e=>e.getAttribute('aria-label')?.includes('Example tablet stock test')&&e.getAttribute('aria-label')?.includes('quantity 10'))")
        page.evaluate("location.hash='#overview'")
        page.locator(".overview .widget").first.wait_for(state="visible",timeout=10000)
        # Search must read the real locations table, not a missing "places" table.
        page.locator(".pixel-search-toggle").click()
        page.locator(".global-search-input").fill("Headlamp")
        first_result=page.locator(".global-search-results .global-search-result").filter(has_text="Headlamp").first
        first_result.wait_for(state="visible",timeout=5000)
        assert "Headlamp" in first_result.inner_text(),"Global search did not return a seeded inventory item"
        first_result.click()
        assert page.evaluate("window.location.hash")=="#inventory","Search result failed to navigate"
        page.locator("dialog.sheet[open]").wait_for(state="visible",timeout=10000)
        assert page.locator("dialog.sheet[open] #it-name").input_value()=="Headlamp","Search did not open the actual item"
        page.keyboard.press("Escape")
        page.locator("dialog.sheet[open]").wait_for(state="detached",timeout=5000)
        page.evaluate("location.hash='#overview'")
        page.locator(".overview .widget").first.wait_for(state="visible",timeout=10000)
        page.locator(".pixel-search-toggle").click()
        page.locator(".global-search-input").fill("Bin day")
        calendar_result=page.locator(".global-search-results .global-search-result").filter(has_text="Bin day").first
        calendar_result.wait_for(state="visible",timeout=5000)
        assert "Bin day" in calendar_result.inner_text()
        calendar_result.click()
        assert page.evaluate("location.hash")=="#calendar","Event search did not open Calendar"
        page.locator("dialog.sheet[open] #ev-title").wait_for(state="visible",timeout=10000)
        assert page.locator("dialog.sheet[open] #ev-title").input_value()=="Bin day"
        page.keyboard.press("Escape")
        page.locator("dialog.sheet[open]").wait_for(state="detached",timeout=5000)
        page.locator(".overview").evaluate("(el) => { location.hash='#overview'; }")
        page.locator(".overview .widget").first.wait_for(state="visible",timeout=10000)
        # Search doubles as a keyboard-accessible section picker.
        page.locator(".pixel-search-toggle").click()
        page.locator(".global-search-input").fill("weather")
        page.locator(".global-search-result").filter(has=page.locator("small",has_text="Section")).first.click()
        assert page.evaluate("location.hash")=="#mud","Search did not route to a section"
        # Each media collection must start without the previous shelf's filters.
        page.evaluate("location.hash='#library'")
        tabs=page.locator(".media-category-tabs")
        for name in ["Games","Books","Films & TV","Albums"]:
            tab=tabs.get_by_role("button",name=name,exact=True)
            tab.click()
            expect(tab).to_have_attribute("aria-pressed","true")
            more=page.locator(".media-library-view .media-collection-more")
            sort=more.locator("select")
            expect(sort).to_be_hidden()
            more.locator("summary").click()
            expect(sort).to_be_visible()
            expect(sort.locator("option:checked")).to_have_text("Default order")
            more.locator("summary").click()
        page.reload()
        expect(tabs.get_by_role("button",name="Albums",exact=True)).to_have_attribute("aria-pressed","true")
        tabs.get_by_role("button",name="Games",exact=True).click()
        game_toolbar=page.locator(".games-view .media-collection-toolbar")
        game_toolbar.wait_for(state="visible",timeout=10000)
        game_bounds=game_toolbar.bounding_box()
        assert game_toolbar.locator(".media-collection-actions button").count()==5
        game_action_names=[x.strip() for x in game_toolbar.locator(".media-collection-actions button").all_inner_texts()]
        assert game_action_names==["Manage shelves","Repair covers","Grid view","New shelf","Add game"],game_action_names
        assert game_toolbar.locator(".media-collection-title").count()==0
        assert game_toolbar.locator(".media-pixel-icon").count()==0
        controller=page.locator(".media-category-tabs button",has_text="Games").locator(".media-pixel-icon img.media-pixel-image")
        assert controller.count()==1
        assert controller.get_attribute("src")=="./icons/games-controller-pixel.png"
        controller.wait_for(state="visible")
        assert controller.evaluate("el=>el.complete&&el.naturalWidth===72")
        icons=page.locator(".media-category-tabs .media-pixel-icon svg.sprite-stacked-asset")
        assert icons.count()==3
        # Measure the resting transform away from the category hover animation.
        page.mouse.move(1, 1)
        page.wait_for_function("""() => {
          const el=document.querySelector('.media-category-tabs .media-pixel-icon svg.sprite-stacked-asset');
          const t=getComputedStyle(el).transform;
          if(t==='none')return true;
          const m=new DOMMatrix(t);
          return Math.abs(m.m11-1)<.001&&Math.abs(m.m22-1)<.001&&
                 Math.abs(m.m33-1)<.001&&Math.abs(m.m41)<.001&&Math.abs(m.m42)<.001;
        }""")
        actions_bounds=game_toolbar.locator(".media-collection-actions").bounding_box()
        assert abs((actions_bounds["x"]+actions_bounds["width"])-(game_bounds["x"]+game_bounds["width"]))<=4,(game_bounds,actions_bounds)
        page.locator(".media-library-view .hub-tabs button",has_text="Books").click()
        books_toolbar=page.locator(".media-library-view > .media-collection-toolbar")
        books_toolbar.wait_for(state="visible",timeout=10000)
        books_bounds=books_toolbar.bounding_box()
        assert books_toolbar.locator(".media-collection-actions button").count()==5
        assert abs(game_bounds["x"]-books_bounds["x"])<=4,(game_bounds,books_bounds)
        assert abs(game_bounds["width"]-books_bounds["width"])<=4,(game_bounds,books_bounds)
        def action_names(toolbar):
            return [s.strip() for s in toolbar.locator(".media-collection-actions button").all_inner_texts()]
        assert game_action_names[:3]==action_names(books_toolbar)[:3],(game_action_names,action_names(books_toolbar))
        assert action_names(books_toolbar)==["Manage shelves","Repair covers","Grid view","New shelf","Add book"],action_names(books_toolbar)
        books_toolbar.locator("button",has_text="New shelf").click()
        shelf_prompt=page.locator("dialog.sheet[open]").last
        shelf_prompt.locator("input[type=text]").fill("Example comics shelf")
        shelf_prompt.locator("button",has_text="Save").click()
        shelf_prompt.wait_for(state="detached",timeout=5000)
        shelf=page.locator(".media-library-view .game-shelf",has=page.locator("h3",has_text="Example comics shelf"))
        shelf.wait_for(state="visible",timeout=10000)
        assert shelf.locator(".media-empty-shelf").count()==1
        expect(shelf.locator(".game-shelf-count")).to_have_text("0 books")
        books_toolbar.locator("button",has_text="New shelf").click()
        shelf_prompt=page.locator("dialog.sheet[open]").last
        shelf_prompt.locator("input[type=text]").fill("Example second shelf")
        shelf_prompt.locator("button",has_text="Save").click()
        shelf_prompt.wait_for(state="detached")
        shelves=page.locator(".media-library-view .game-shelf")
        second=shelves.filter(has=page.get_by_role("heading",name="Example second shelf"))
        handle=second.get_by_role("button",name="Reorder Example second shelf")
        expect(handle).to_have_text("")
        dots=handle.locator(".shelf-grip-dots")
        expect(dots).to_have_css("opacity","0.28")
        handle.scroll_into_view_if_needed()
        start=handle.bounding_box()
        end=shelf.locator(".game-shelf-head").bounding_box()
        sx,sy=start["x"]+start["width"]/2,start["y"]+start["height"]/2
        tx,ty=end["x"]+end["width"]/2,end["y"]+end["height"]/2
        if width < 500:
            touch=ctx.new_cdp_session(page)
            touch.send("Emulation.setTouchEmulationEnabled",{"enabled":True})
            touch.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[{"x":sx,"y":sy}]})
            touch.send("Input.dispatchTouchEvent",{"type":"touchMove","touchPoints":[{"x":tx,"y":ty}]})
            expect(shelf).to_have_attribute("data-shelf-landing","before")
            touch.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
            touch.send("Emulation.setTouchEmulationEnabled",{"enabled":False})
            touch.detach()
        else:
            page.mouse.move(sx,sy)
            expect(dots).to_have_css("opacity","1")
            assert start["width"]<=28 and start["height"]<=28
            page.mouse.down()
            page.mouse.move(tx,ty,steps=8)
            expect(shelf).to_have_attribute("data-shelf-landing","before")
            page.mouse.up()
        expect(shelves.locator("h3")).to_have_text(["Example second shelf","Example comics shelf"])
        handle.press("ArrowDown")
        expect(shelves.locator("h3")).to_have_text(["Example comics shelf","Example second shelf"])
        expect(handle).to_be_focused()
        # The new shelf manager must remove only the selected empty shelf.
        books_toolbar.get_by_role("button",name="Manage shelves",exact=True).click()
        manager=page.locator("dialog.sheet[open] .shelf-manager")
        manager.wait_for(state="visible")
        row=manager.locator(".shelf-manager-row").filter(has=page.locator("strong",has_text="Example comics shelf"))
        row.get_by_role("button",name="Remove shelf",exact=True).click()
        manager.wait_for(state="detached",timeout=10000)
        shelf.wait_for(state="detached",timeout=10000)
        expect(shelves.locator("h3")).to_have_text(["Example second shelf"])
        books_toolbar.get_by_role("button",name="Manage shelves",exact=True).click()
        manager.get_by_role("button",name="Remove shelf",exact=True).click()
        manager.wait_for(state="detached")
        # No personal media is seeded on a fresh account.
        assert page.locator(".media-library-view .game-book").count()==0
        page.locator(".media-library-view > .media-collection-toolbar .btn.primary").click()
        page.locator(".media-editor input[type=text]").first.fill("Sample Illustrated Book")
        page.locator(".media-editor input.media-stars-number").fill("7.5")
        page.locator(".media-editor select").nth(1).select_option("comic")
        # A tiny in-memory cover verifies the same decoded image element survives
        # Games -> Books -> Games -> Books without fetching or rebuilding it.
        page.locator(".media-editor input[type=file]").first.evaluate("""async el=>{
          const canvas=document.createElement('canvas');canvas.width=12;canvas.height=12;
          const ctx=canvas.getContext('2d');ctx.fillStyle='#305178';ctx.fillRect(0,0,12,12);
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
          const transfer=new DataTransfer();
          transfer.items.add(new File([blob],'book-cover.png',{type:'image/png'}));
          el.files=transfer.files;el.dispatchEvent(new Event('change',{bubbles:true}));
        }""")
        # Two harmless canvas-made page images. They stay in local metadata.
        page.locator(".media-editor .library-editor-options summary").click()
        page.locator(".media-interior-editor input[type=file]").evaluate("""async el=>{
          const canvas=document.createElement('canvas');canvas.width=12;canvas.height=12;
          const ctx=canvas.getContext('2d');
          ctx.fillStyle='#e8e1d3';ctx.fillRect(0,0,12,12);
          ctx.fillStyle='#1e304c';ctx.fillRect(3,2,6,8);
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
          const transfer=new DataTransfer();
          transfer.items.add(new File([blob],'example-left.png',{type:'image/png'}));
          transfer.items.add(new File([blob],'example-right.png',{type:'image/png'}));
          el.files=transfer.files;
          el.dispatchEvent(new Event('change',{bubbles:true}));
        }""")
        page.locator(".media-interior-edit-item").first.wait_for(state="visible",timeout=10000)
        assert page.locator(".media-interior-edit-item").count()==2
        page.locator(".library-editor-header").get_by_role("button",name="Save",exact=True).click()
        page.locator(".media-case-books .media-mini-right img").wait_for(state="visible",timeout=10000)
        assert page.locator(".media-case-books .media-case-disc").count()==0
        assert page.locator(".media-case-books .media-case-front .media-case-badge").count()==0
        assert "mediaBookCover" in page.locator(".media-case-books .media-case-front").evaluate("(el)=>getComputedStyle(el).animationName")
        page.locator(".media-case-books.has-interior-art .media-mini-left img").wait_for(state="visible",timeout=10000)
        assert page.locator(".media-case-books .media-mini-right img").count()==1
        assert page.locator(".media-library-view .media-inner-gallery .media-inner-page-card").count()==2,"Interior images should appear as two separate page cards"
        assert "7.5 / 10" in page.locator(".media-detail-info .media-stars-score").inner_text()
        assert page.locator(".media-detail-info .media-stars-filled").evaluate("(el)=>el.style.width")=="75%"
        # Preserve the actual cover element, not just the selected title.
        book_cover=page.locator(".media-case-books .media-case-front > img")
        book_cover.wait_for(state="visible",timeout=10000)
        assert book_cover.evaluate("el=>el.complete&&el.naturalWidth===12")
        page.evaluate("window.__savedLibraryCover=document.querySelector('.media-case-books .media-case-front > img')")
        page.locator(".media-library-view .hub-tabs button",has_text="Games").click()
        page.locator(".media-library-view .hub-tabs button",has_text="Books").click()
        assert "Sample Illustrated Book" in page.locator(".media-detail-info h2").inner_text()
        assert book_cover.evaluate("el=>el===window.__savedLibraryCover&&el.complete&&el.naturalWidth===12"),"Switching tabs must reuse the decoded cover element"
        # A second round trip cannot retrigger the async image load.
        page.locator(".media-library-view .hub-tabs button",has_text="Games").click()
        page.locator(".media-library-view .hub-tabs button",has_text="Books").click()
        assert book_cover.evaluate("el=>el===window.__savedLibraryCover&&el.complete&&el.naturalWidth===12")
        page.locator(".media-library-view .hub-tabs button",has_text="Books").click()
        assert "Sample Illustrated Book" in page.locator(".media-detail-info h2").inner_text()
        page.locator(".media-case-stage .media-replay").click()
        page.locator(".media-library-view .game-page-head button",has_text="Back").click()
        cover_tile=page.locator(".media-library-view .game-book",has_text="Sample Illustrated Book")
        cover_art=cover_tile.locator(".library-cover-art")
        cover_tile.evaluate("el=>el.scrollIntoView({block:'center'})")
        bounds=cover_art.bounding_box()
        cover_handle=cover_art.element_handle()
        for x_fraction,direction in [(0.22,-1),(0.78,1)]:
            page.mouse.move(bounds["x"]+bounds["width"]*x_fraction,bounds["y"]+bounds["height"]*0.25)
            page.wait_for_function("""([art,direction])=>{
                const transform=getComputedStyle(art).transform;
                if(transform==='none')return false;
                const pose=new DOMMatrix(transform);
                return pose.m41*direction>1 && pose.m13*direction<-.02 && pose.m42<-4;
            }""",arg=[cover_handle,direction])
        expect(cover_art).to_have_css("animation-name","mediaCoverDrift")
        start_drift=cover_art.evaluate("el=>getComputedStyle(el).translate.split(' ').map(parseFloat)")
        page.wait_for_function("""([art,start])=>{
            const [x,y=0]=getComputedStyle(art).translate.split(' ').map(parseFloat);
            return Math.abs(x-start[0])>0.25 && Math.abs(y-(start[1]??0))>0.35;
        }""",arg=[cover_handle,start_drift],timeout=7000)
        cover_tile.locator("span").last.hover()
        expect(cover_art).to_have_css("animation-play-state","paused")
        expect(cover_art).to_have_css("--cover-drift-distance","0px")
        expect(cover_art).to_have_css("transform","none")
        page.emulate_media(reduced_motion="reduce")
        page.mouse.move(bounds["x"]+bounds["width"]*0.22,bounds["y"]+bounds["height"]*0.25)
        expect(cover_tile.and_(page.locator(".cover-floating"))).to_have_count(0)
        expect(cover_art).to_have_css("animation-name","none")
        expect(cover_art).to_have_css("transform","none")
        expect(cover_art).to_have_css("translate","none")
        page.emulate_media(reduced_motion="no-preference")
        cover_tile.click()
        page.locator(".media-case-books.has-interior-art .media-mini-left img").wait_for(state="visible",timeout=10000)
        assert page.locator(".media-case-books .media-mini-right img").count()==1
        assert page.locator(".media-library-view .media-inner-gallery .media-inner-page-card").count()==2,"Interior images should appear as two separate page cards"
        page.locator(".media-library-view .game-page-head button",has_text="Back").click()
        page.locator(".media-library-view .hub-tabs button",has_text="Films").click()
        films_toolbar=page.locator(".media-library-view > .media-collection-toolbar")
        assert action_names(films_toolbar)==["Manage shelves","Repair covers","Grid view","New shelf","Add title"],action_names(films_toolbar)
        films_toolbar.locator(".btn.primary").click()
        page.locator(".media-editor input[type=text]").first.fill("Example TV Series")
        page.locator(".media-editor input.media-stars-number").fill("4.0")
        page.locator(".media-editor select").nth(1).select_option("series")
        page.locator(".library-editor-header").get_by_role("button",name="Save",exact=True).click()
        page.locator(".media-case-films .media-case-disc").first.wait_for(state="visible",timeout=10000)
        assert "mediaOpticalDiscReveal" in page.locator(".media-case-films .media-case-disc").evaluate("(el)=>getComputedStyle(el).animationName")
        assert "mediaDvdCoverReveal" in page.locator(".media-case-films .media-case-front").evaluate("(el)=>getComputedStyle(el).animationName")
        assert page.locator(".media-case-films .media-case-front .media-case-badge").count()==0
        page.locator(".media-detail-info").get_by_role("button",name="Edit",exact=True).click()
        page.locator(".media-editor input.media-stars-number").fill("9.7")
        page.locator(".media-editor select").first.select_option("Watched")
        page.locator(".library-editor-header").get_by_role("button",name="Save",exact=True).click()
        page.locator(".media-detail-info").wait_for(state="visible",timeout=10000)
        assert "9.7 / 10" in page.locator(".media-detail-info .media-stars-score").inner_text()
        assert page.locator(".media-detail-info .media-stars-filled").evaluate("(el)=>el.style.width")=="97%"
        assert "Status: Watched" in page.locator(".media-detail-info").inner_text()
        # Film selection and saved edit survive a category change without
        # forcing the user to find and reopen the same title.
        page.locator(".media-library-view .hub-tabs button",has_text="Books").click()
        page.locator(".media-library-view .hub-tabs button",has_text="Films").click()
        assert "Example TV Series" in page.locator(".media-detail-info h2").inner_text()
        assert "9.7 / 10" in page.locator(".media-detail-info .media-stars-score").inner_text()
        assert page.locator(".media-detail-info .media-stars-filled").evaluate("(el)=>el.style.width")=="97%"
        page.locator(".media-library-view .game-page-head button",has_text="Back").click()
        page.locator(".media-library-view .hub-tabs button",has_text="Books").click()
        media_search=page.locator(".media-library-view .media-search-filters input[type=search]")
        media_search.fill("unmatched title")
        page.locator(".media-library-view .media-search-filters select[aria-label=\"Filter by status\"]").select_option("Finished")
        page.locator(".media-library-view .hub-tabs button",has_text="Albums").click()
        assert page.locator(".media-library-view .media-search-filters input[type=search]").input_value()==""
        albums_toolbar=page.locator(".media-library-view > .media-collection-toolbar")
        albums_toolbar.wait_for(state="visible",timeout=10000)
        album_bounds=albums_toolbar.bounding_box()
        assert abs(game_bounds["x"]-album_bounds["x"])<=4,(game_bounds,album_bounds)
        assert abs(game_bounds["width"]-album_bounds["width"])<=4,(game_bounds,album_bounds)
        assert action_names(albums_toolbar)==["Manage shelves","Repair covers","Grid view","New shelf","Add album"],action_names(albums_toolbar)
        assert page.locator(".media-library-view .media-search-filters select[aria-label=\"Filter by status\"]").input_value()=="all"
        more=page.locator(".media-library-view .media-collection-more")
        more.locator("summary").click()
        assert more.get_by_label("Sort",exact=True).is_visible()
        assert more.locator('input[accept*=".csv"]').count()==1
        more.locator("summary").click()
        page.locator(".media-library-view > .media-collection-toolbar .btn.primary").click()
        page.locator(".media-editor input[type=text]").first.fill("Example Album")
        page.locator(".library-editor-header").get_by_role("button",name="Save",exact=True).click()
        page.locator(".media-case-albums .media-vinyl-record").wait_for(state="visible",timeout=10000)
        assert page.locator(".media-case-albums .media-vinyl-record").count()==1
        assert page.locator(".media-case-albums .media-case-disc").count()==0
        assert page.locator(".media-case-albums .media-case-front .media-case-badge").count()==0
        assert "mediaSleeveReveal" in page.locator(".media-case-albums .media-case-front").evaluate("(el)=>getComputedStyle(el).animationName")
        assert "mediaVinylReveal" in page.locator(".media-case-albums .media-vinyl-record").evaluate("(el)=>getComputedStyle(el).animationName")
        # On wide screens the optical medium stays in its own column, away from text.
        if page.viewport_size["width"]>850:
            art=page.locator(".media-case-stage").bounding_box()
            text=page.locator(".media-detail > div:last-child").bounding_box()
            assert art["x"]+art["width"]<=text["x"]+4,(art,text)
        page.locator(".media-case-stage .media-replay").click()
        page.locator(".media-library-view .game-page-head button",has_text="Back").click()
        page.evaluate("location.hash='#overview'")
        page.locator(".overview .widget").first.wait_for(state="visible",timeout=10000)
        # Search deep links must open the exact saved note and expense,
        # not merely switch to the relevant section.
        page.evaluate("""async () => {
          const db=await new Promise((resolve,reject)=>{
            const req=indexedDB.open('personal-tracker-local',1);
            req.onsuccess=()=>resolve(req.result);
            req.onerror=()=>reject(req.error);
          });
          const now=new Date().toISOString();
          await new Promise((resolve,reject)=>{
            const tx=db.transaction('settings','readwrite');
            for(const [key,value] of [
              ['hub_note:99999999-9999-4999-8999-999999999991',{title:'Unique test notebook',body:'Search deep-link test'}],
              ['hub_expense:99999999-9999-4999-8999-999999999992',{title:'Unique test payment',amount:12,currency:'MXN',category:'Other',due:'2026-11-01',type:'expense'}],
              ['game_library_v1',{games:[{id:'99999999-9999-4999-8999-999999999993',title:'Unique test game',platform:'PC',status:'Playing',shelf:'Backlog'}],shelves:['Backlog'],mode:'shelf'}]
            ])tx.objectStore('settings').put({key,value,created_at:now,updated_at:now,deleted_at:null});
            tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
          });
          db.close();
        }""")
        page.locator(".pixel-search-toggle").click()
        page.locator(".global-search-input").fill("Unique test notebook")
        page.locator(".global-search-result").first.click()
        page.locator("dialog.sheet[open] input").first.wait_for(timeout=10000)
        assert page.locator("dialog.sheet[open] input").first.input_value()=="Unique test notebook"
        page.keyboard.press("Escape")
        page.evaluate("location.hash='#overview'")
        page.locator(".overview .widget").first.wait_for(state="visible",timeout=10000)
        page.locator(".pixel-search-toggle").click()
        page.locator(".global-search-input").fill("Unique test payment")
        page.locator(".global-search-result").first.click()
        page.locator(".expense-editor input").first.wait_for(timeout=10000)
        assert page.locator(".expense-editor input").first.input_value()=="Unique test payment"
        page.evaluate("location.hash='#overview'")
        page.locator(".overview .widget").first.wait_for(state="visible",timeout=10000)
        page.locator(".pixel-search-toggle").click()
        page.locator(".global-search-input").fill("Unique test game")
        page.locator(".global-search-result").first.click()
        page.locator(".game-detail").first.wait_for(timeout=10000)
        assert "Unique test game" in page.locator(".games-view").inner_text()
        assert page.locator(".games-view .game-detail .media-case-stage").count()==1
        assert page.locator(".games-view .game-detail .media-detail-info").count()==1
        assert page.locator(".games-view .media-case-stage .media-replay").count()==1
        assert page.locator(".games-view .game-page-head button").count()==1,"Game details should only have Back, no side-panel toggle"
        game_detail=page.locator(".games-view .game-detail")
        game_heading=game_detail.locator(".media-detail-heading")
        expect(game_heading.get_by_role("button")).to_have_text(["Edit","Delete"])
        platform_row=game_detail.locator(".media-detail-byline")
        expect(platform_row.locator("p")).to_have_text("Platform: PC")
        platform_menu=platform_row.locator(".game-platform-dropdown")
        platform_trigger=platform_menu.locator("summary")
        expect(platform_trigger).to_have_text("Platform labels")
        expect(platform_menu).to_have_js_property("open",False)
        expect(platform_menu.locator(".game-platform-detail-choices")).to_be_hidden()
        journal_draft=game_detail.locator(".game-journal textarea")
        journal_draft.fill("Unsubmitted draft")
        page.evaluate("""async () => {
          const view=document.querySelector('.games-view .game-detail');
          const front=view.querySelector('.media-case-front'), disc=view.querySelector('.media-case-disc');
          await Promise.allSettled([...front.getAnimations(),...disc.getAnimations()].map(animation=>animation.finished));
          window.gameRevealProbe={front,disc,starts:0};
          view.addEventListener('animationstart',event=>{
            if(['mediaDvdCoverReveal','mediaOpticalDiscReveal'].includes(event.animationName))window.gameRevealProbe.starts++;
          });
        }""")
        platform_trigger.click()
        first_platform=platform_menu.locator(".game-platform-choice").first
        expect(first_platform).to_have_text("PC")
        platform=platform_menu.get_by_role("checkbox",name="PS5",exact=True)
        platform_choice=platform.locator("..")
        platform_choice.scroll_into_view_if_needed()
        platform_text=platform_choice.locator("span").bounding_box()
        label_x=platform_text["x"]+platform_text["width"]/2
        label_y=platform_text["y"]+platform_text["height"]/2
        page.mouse.click(label_x,label_y)
        expect(platform).to_be_checked()
        expect(game_detail.locator(".game-platform-tag")).to_have_text(["PS5"])
        platform_box=platform_choice.bounding_box()
        page.mouse.click(platform_box["x"]+platform_box["width"]-4,label_y)
        expect(platform).not_to_be_checked()
        expect(game_detail.locator(".game-platform-tag")).to_have_count(0)
        page.mouse.click(label_x,label_y)
        expect(game_detail.locator(".game-platform-tag")).to_have_text(["PS5"])
        expect(first_platform).to_have_text("PC")
        expect(platform_menu).to_have_js_property("open",True)
        expect(journal_draft).to_have_value("Unsubmitted draft")
        page.evaluate("""() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))""")
        assert game_detail.evaluate("""view=>window.gameRevealProbe.starts===0 &&
          view.querySelector('.media-case-front')===window.gameRevealProbe.front &&
          view.querySelector('.media-case-disc')===window.gameRevealProbe.disc"""),"A platform label restarted the case reveal"
        platform.press("Escape")
        expect(platform_menu).to_have_js_property("open",False)
        expect(platform_trigger).to_be_focused()
        platform_trigger.click()
        expect(first_platform).to_have_text("PS5")
        assert platform_menu.locator(".game-platform-detail-choices").evaluate("panel=>panel.scrollTop") == 0
        game_heading.get_by_role("heading").click()
        expect(platform_menu).to_have_js_property("open",False)
        quick_edit=page.locator(".library-quick-edit[open]")
        status=game_detail.locator(".media-quick-status")
        status.click()
        expect(quick_edit).to_have_count(0)
        status.dblclick()
        quick_edit.get_by_role("combobox",name="Status",exact=True).select_option("Completed")
        quick_edit.get_by_role("button",name="Save",exact=True).click()
        expect(status).to_have_text("Status: Completed")
        game_detail.locator(".media-quick-rating").press("Enter")
        score=quick_edit.get_by_role("spinbutton")
        score.fill("9.4")
        score.press("Enter")
        expect(game_detail.locator(".media-stars-score")).to_have_text("9.4 / 10")
        expect(journal_draft).to_have_value("Unsubmitted draft")
        assert game_detail.evaluate("view=>view.querySelector('.media-case-front')===window.gameRevealProbe.front && window.gameRevealProbe.starts===0")
        page.locator(".games-view .media-case-stage .media-replay").click()
        assert page.locator(".games-view .game-detail").is_visible(),"Replay must keep the selected game open"
        page.wait_for_function("()=>window.gameRevealProbe.starts>0")
        game_heading.get_by_role("button",name="Edit",exact=True).click()
        game_editor=page.locator(".game-editor-form")
        game_save=page.locator(".games-view .library-editor-header").get_by_role("button",name="Save",exact=True)
        expect(game_save).to_be_in_viewport()
        assert game_save.evaluate("(el)=>{const header=el.closest('.library-editor-header');const form=document.querySelector('.game-editor-form');return !!(header&&form&&(header.compareDocumentPosition(form)&Node.DOCUMENT_POSITION_FOLLOWING));}"),"Save header must precede the editor"
        expect(game_editor.locator(".library-editor-options")).to_have_js_property("open",False)
        game_editor.locator(".library-editor-options summary").click()
        editor_platform=game_editor.get_by_role("checkbox",name="PS4",exact=True)
        editor_choice=editor_platform.locator("..")
        editor_choice.scroll_into_view_if_needed()
        editor_text=editor_choice.locator("span").bounding_box()
        page.mouse.click(editor_text["x"]+editor_text["width"]/2,editor_text["y"]+editor_text["height"]/2)
        expect(editor_platform).to_be_checked()
        assert game_editor.evaluate("node=>getComputedStyle(node).gridTemplateColumns.split(' ').length")== (2 if width>=760 else 1)
        page.evaluate("window.scrollTo(0,document.documentElement.scrollHeight)")
        expect(game_save).to_be_in_viewport()
        game_save.click()
        expect(game_detail.locator(".game-platform-tag")).to_have_text(["PS5","PS4"])
        platform_trigger.click()
        expect(platform_menu.locator(".game-platform-choice").nth(0)).to_have_text("PS4")
        expect(platform_menu.locator(".game-platform-choice").nth(1)).to_have_text("PS5")
        platform_trigger.press("Escape")
        expect(game_detail.locator(".media-quick-status")).to_have_text("Status: Completed")
        expect(game_detail.locator(".media-stars-score")).to_have_text("9.4 / 10")
        assert game_detail.locator(".media-case-front").evaluate("face=>getComputedStyle(face).animationName==='none'")
        page.locator(".media-library-view .hub-tabs button",has_text="Books").click()
        page.locator(".media-library-view .hub-tabs button",has_text="Games").click()
        assert "Unique test game" in page.locator(".games-view .game-page-head").inner_text()
        page.evaluate("location.hash='#overview'")
        page.locator(".overview .widget").first.wait_for(state="visible",timeout=10000)
        # The decrypted private journal must close on navigation, not merely
        # disappear visually while its plaintext remains in memory.
        page.evaluate("location.hash='#diary'")
        page.get_by_role("button",name="Open private journal").click(timeout=10000)
        page.locator(".journal-unlock input[type=password]").first.wait_for(timeout=10000)
        keys=page.locator(".journal-unlock input[type=password]")
        assert keys.count()==2,"Expected new local journal key setup"
        keys.nth(0).fill("local regression passphrase")
        keys.nth(1).fill("local regression passphrase")
        page.get_by_role("button",name="Create journal key").click()
        page.locator(".journal-shell").wait_for(state="visible",timeout=12000)
        # The v3 journal must persist independently encrypted entries through
        # a complete lock/unlock cycle in a real browser and IndexedDB.
        page.locator(".journal-shell .hub-tabs button",has_text="Private Vault").click()
        page.locator(".journal-list-head button",has_text="New entry").click()
        page.locator(".journal-inline-editor input[type=text]").first.fill("Sensitive vault entry")
        page.locator(".journal-inline-editor textarea").first.fill("Never appears in the public search")
        page.locator(".journal-editor-actions button",has_text="Save").click()
        page.locator(".journal-shell .journal-entry").filter(has_text="Sensitive vault entry").wait_for(timeout=10000)
        page.evaluate("location.hash='#overview'")
        page.locator(".journal-shell").wait_for(state="detached",timeout=5000)
        page.evaluate("location.hash='#diary'")
        page.get_by_role("button",name="Open private journal").wait_for(state="visible",timeout=10000)
        assert page.locator(".journal-shell").count()==0,"Private journal remained unlocked after navigating away"
        page.get_by_role("button",name="Open private journal").click()
        page.locator(".journal-unlock input[type=password]").first.fill("local regression passphrase")
        page.get_by_role("button",name="Unlock",exact=True).click()
        page.locator(".journal-shell").wait_for(state="visible",timeout=12000)
        page.locator(".journal-shell .hub-tabs button",has_text="Private Vault").click()
        assert page.locator(".journal-shell .journal-entry").filter(has_text="Sensitive vault entry").count()==1
        page.evaluate("location.hash='#overview'")
        page.locator(".overview .widget").first.wait_for(state="visible",timeout=10000)
        page.locator(".top .gear").click()
        page.locator("dialog.sheet[open]").wait_for(timeout=5000)
        # Local-mode TAR export and merge roundtrip use only synthetic data.
        page.locator(".settings-tabs button",has_text="Data & tools").click()
        page.locator('select[aria-label="Portable media categories"]').select_option("records")
        page.locator("button",has_text="Download portable TAR").click()
        top=page.locator("dialog.sheet[open]").last
        with page.expect_download(timeout=15000) as archive_download:
            top.locator("button",has_text="Create private TAR").click()
        archive=archive_download.value
        assert archive.suggested_filename.endswith((".tar", ".tar.gz"))
        portable_path=archive.path()
        page.locator('input[aria-label="Portable TAR archive"]').set_input_files(str(portable_path))
        page.locator("button",has_text="Restore portable TAR").click()
        top=page.locator("dialog.sheet[open]").last
        top.locator("button",has_text="Download checkpoint and restore").click()
        page.locator("p[role=status]").filter(has_text="Restore completed").first.wait_for(timeout=20000)
        page.keyboard.press("Escape")
        assert page.locator("dialog.sheet[open]").count()==0,"Settings dialog did not close"
        page.locator(".widget-expand").first.click()
        page.locator("dialog.sheet[open]").wait_for(timeout=5000)
        page.keyboard.press("Escape")
        assert not errors,"Browser JS errors: "+str(errors)
        print(f"OK {width}x{height}: {page.locator('.widget').count()} widgets")
        # Simulate private-browsing/storage-blocked environments. Report volatile
        # data explicitly and offer a structured backup instead of "Synced".
        memory_page=ctx.new_page()
        memory_page.add_init_script("""Object.defineProperty(window,'indexedDB',{
          configurable:true,
          value:{open(){throw new Error('IndexedDB blocked by test');}}
        });""")
        memory_page.route("**/config.js",lambda route: route.fulfill(status=200,content_type="text/javascript",body="export const CONFIG=null;"))
        memory_page.goto(BASE,wait_until="domcontentloaded")
        memory_page.locator(".pill").wait_for(timeout=25000)
        assert "Temporary session" in memory_page.locator(".pill").inner_text(),"Volatile storage was not reported"
        memory_page.locator(".pill").click()
        memory_page.locator("dialog.sheet[open]").wait_for(timeout=5000)
        assert "Download backup" in memory_page.locator("dialog.sheet[open]").inner_text()
        memory_page.close()
        browser.close()
