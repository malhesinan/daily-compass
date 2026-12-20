// Daily Compass. The screens and actions come from the original Claude artifact;
// storage now goes to Supabase (see "store" below), plus a Next 5 queue on the To-do tab.
import { importToDocs, backupJSON } from "./importData.js";

const PRIO=[["high","High"],["normal","Normal"],["low","Low"]];
const PRANK={high:1,normal:2,low:3};
const CATS=["Investment","Personal"];
// Older tasks may still say Finance, Work or Family: Finance shows as Investment, the others as Personal.
const catOf=x=>x.cat==="Finance"||x.cat==="Investment"?"Investment":"Personal";
// The first tab shows the Timeline page instead of Today (check-in, Plan ahead). Set to false to bring Today back.
const TEST_TIMELINE=true;
const TABS=[
 TEST_TIMELINE?["today","Timeline",'<circle cx="5.5" cy="6" r="1.9"/><circle cx="5.5" cy="12" r="1.9"/><circle cx="5.5" cy="18" r="1.9"/><path d="M10.5 6H20M10.5 12H20M10.5 18H16"/>']
  :["today","Today",'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'],
 ["tasks","To-do",'<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.7 2.7 5.3-5.6"/>'],
 ["plans","Plans",'<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17.3h.01M12 17.3h.01"/>'],
 ["wishes","Wish list",'<path d="M12 20.3s-8-4.7-8-10.4A4.5 4.5 0 0 1 12 7.2a4.5 4.5 0 0 1 8 2.7c0 5.7-8 10.4-8 10.4z"/>']
];
// The Portfolio tab moved to its own app (portfolio.meshari.app), Dec 2026. The Mind tab was removed in v2.2.0 (Dec 2026).
const ICON_CHECK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>';
const NEXT_LIMIT=5;
// Compass brand: the arrow mark (same drawing as public/icons/icon.svg) and the wordmark, shown at the top of every page.
const MARK='<svg viewBox="60 70 592 528" aria-hidden="true"><path fill-rule="evenodd" d="M624.6 84.3 L86.4 304.7 Q66 313 88 314.3 L296 317 C342 318 372 336 385 366 C389 375 392 382 394 390 L436.2 568.5 Q441 590 449.1 569.6 L636.8 96.4 Q645 76 624.6 84.3 Z M520 190 L359 317 C371 324 380 340 384 360 C386 334 392 305 411 284 Z"/></svg>';
const BRAND='<div class="brand">'+MARK+'<span>Compass</span></div>';
const ICON_STAR='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>';

const S={items:[],checkins:{},tab:"today",open:null,adding:null,confirmDel:null,draft:[],addPrio:"normal",addCat:"Personal",loaded:false,mode:"loading",err:""};
// A device last left on a removed tab (Portfolio, Mind) opens on the first tab; the saved portfolio sort is cleared.
try{localStorage.removeItem("dc-pfsort");const t=localStorage.getItem("dc-tab");if(t&&TABS.some(x=>x[0]===t))S.tab=t;else localStorage.removeItem("dc-tab")}catch(e){}

/* ---------- dates ---------- */
const pad=n=>String(n).padStart(2,"0");
const key=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const parse=k=>{const[y,m,d]=k.split("-").map(Number);return new Date(y,m-1,d)};
const today=()=>key(new Date());
const addDays=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const fmt=k=>parse(k).toLocaleDateString("en-GB",{day:"numeric",month:"short"});
const daysTo=k=>Math.round((parse(k)-parse(today()))/864e5);
function dueLabel(k){if(!k)return"";const n=daysTo(k);
 if(n<0)return'<span class="overdue">overdue '+(-n)+'d</span>';
 if(n===0)return'<span class="overdue">today</span>';
 if(n===1)return"tomorrow";return fmt(k)+' <span class="mono">· '+n+'d</span>'}
function weekStart(){const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-d.getDay());return d.getTime()}
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid=()=>"i"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);

/* ---------- store: Supabase only ---------- */
// Data lives only in Supabase (project "Meshari Applications"):
//   compass_records   kind items | checkins
// (Holdings, fund values and daily totals live in portfolio_records and belong to the Portfolio app; Compass no longer reads or writes them.)
// Nothing is kept in this browser. Every change shows at once and is sent to Supabase in order.
// If the connection drops, unsent changes wait in memory (keep the app open) and go out when you're back.
// Changes made on your other devices arrive live.
let sb=null,userId=null,busy=false,again=false,outbox=[],legacyOutbox=false;
const TABLE={items:"compass_records",checkins:"compass_records"};
const TABLES=["compass_records"];
// Older versions kept a copy of the data and the outbox in this browser. Clear the copy now; the outbox
// (changes that never reached the old database) is sent to the new tables first, then cleared.
const OLD_KEYS=["dc-data","dc-last-user","dc-email","sb-lxnmkayhhoehhejcnayx-auth-token"],OLD_OUTBOX="dc-outbox";
function takeLegacy(){
 try{OLD_KEYS.forEach(k=>localStorage.removeItem(k));
  const o=JSON.parse(localStorage.getItem(OLD_OUTBOX)||"[]");
  if(Array.isArray(o)&&o.length){outbox.push(...o.filter(op=>op&&(op.del||Array.isArray(op.set))));legacyOutbox=true}
  else localStorage.removeItem(OLD_OUTBOX)}catch(e){}}
// data = null means delete
function applyDoc(coll,id,data){
 if(!TABLE[coll])return; // anything that isn't Compass data (e.g. an old portfolio change) is ignored
 if(coll==="items"){const L=S.items,i=L.findIndex(x=>x.id===id);
  if(!data){if(i>=0)L.splice(i,1)}else if(i<0)L.push({id,...data});else L[i]={id,...data}}
 else if(S[coll]){if(data)S[coll][id]=data;else delete S[coll][id]}}
function queue(op){if(!sb)return;outbox.push(op);sync()}
async function put(coll,id,data){applyDoc(coll,id,data);render();queue({set:[{coll,id,data}]})}
async function del(coll,id){applyDoc(coll,id,null);render();queue({del:{coll,id}})}
// Many writes at once (used by import and price updates)
function putMany(docs){docs.forEach(d=>applyDoc(d.coll,d.id,d.data));render();
 for(let i=0;i<docs.length;i+=500)queue({set:docs.slice(i,i+500)})}
function setSync(s){if(S.sync!==s){S.sync=s;render()}}
async function send(op){
 if(op.del){const t=TABLE[op.del.coll];if(!t)return;
  const r=await sb.from(t).delete().match({user_id:userId,kind:op.del.coll,id:op.del.id});if(r.error)throw r.error;return}
 const now=new Date().toISOString();
 for(const t of TABLES){const rows=op.set.filter(d=>TABLE[d.coll]===t).map(d=>({user_id:userId,kind:d.coll,id:String(d.id),data:d.data,updated_at:now}));
  if(!rows.length)continue;const r=await sb.from(t).upsert(rows);if(r.error)throw r.error}}
async function download(){
 const rows=[];
 for(const t of TABLES)for(let from=0;;from+=1000){
  const r=await sb.from(t).select("kind,id,data").order("kind").order("id").range(from,from+999);
  if(r.error)throw r.error;rows.push(...r.data);if(r.data.length<1000)break}
 return rows}
// A device signed out from the Devices panel reads 0 rows and can't write: send it back to the sign-in screen.
async function stillTrusted(){try{const r=await sb.rpc("meshari_session_active");return r.error?null:r.data===true}catch(e){return null}}
async function sync(){
 if(!sb)return;
 if(busy){again=true;return}
 busy=true;setSync("syncing");
 try{
  // 1. send queued changes, oldest first
  while(outbox.length){await send(outbox[0]);outbox.shift()}
  if(legacyOutbox){legacyOutbox=false;try{localStorage.removeItem(OLD_OUTBOX)}catch(e){}}
  // 2. download everything, 1000 rows at a time
  const rows=await download();
  if(!rows.length&&S.items.length&&await stillTrusted()===false){location.reload();return}
  if(!outbox.length){S.items=[];S.checkins={};rows.forEach(r=>applyDoc(r.kind,r.id,r.data));render();tidy()}
  S.loaded=true;S.mode="db";setSync("synced")
 }catch(e){console.warn("Sync failed:",e);
  if(navigator.onLine&&await stillTrusted()===false){location.reload();return}
  if(!S.loaded){S.mode="offline";render();return}
  setSync(navigator.onLine?"error":"offline")}
 finally{busy=false;if(again&&S.loaded){again=false;sync()}}
}
async function init(){
 takeLegacy();
 S.mode="loading";S.sync="syncing";render();
 await sync();
 if(!S.loaded)return; // offline screen
 window.addEventListener("online",sync);
 window.addEventListener("offline",()=>setSync("offline"));
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")sync()});
 setInterval(()=>{if(outbox.length)sync()},30000);
 window.addEventListener("beforeunload",e=>{if(outbox.length){e.preventDefault();e.returnValue=""}});
 const pending=(coll,id)=>outbox.some(o=>o.del?o.del.coll===coll&&o.del.id===id:o.set.some(d=>d.coll===coll&&d.id===id));
 const ch=sb.channel("compass-live");
 TABLES.forEach(t=>ch.on("postgres_changes",{event:"*",schema:"public",table:t,filter:"user_id=eq."+userId},p=>{
  const r=p.eventType==="DELETE"?p.old:p.new;
  if(!r||!r.kind||!TABLE[r.kind]||pending(r.kind,r.id))return;
  applyDoc(r.kind,r.id,p.eventType==="DELETE"?null:r.data);render()}));
 ch.subscribe();
}
// Clear out what is no longer used: notes (the Notes tab is gone) and day plans for days that have passed.
// ASAP priority was removed too: those items become High.
function tidy(){S.items.filter(x=>x.type==="notes"||(x.type==="dayplan"&&x.date<today())).forEach(x=>del("items",x.id));
 S.items.filter(x=>x.prio==="asap").forEach(x=>patch(x.id,{prio:"high"}))}
const item=id=>S.items.find(x=>x.id===id);
function patch(id,changes){const it=item(id);if(!it)return;const v={...it,...changes};delete v.id;put("items",id,v)}

/* ---------- selectors ---------- */
const of=t=>S.items.filter(x=>x.type===t);
const byPrio=(a,b)=>(PRANK[a.prio]??2)-(PRANK[b.prio]??2)||((a.due||"9")<(b.due||"9")?-1:(a.due||"9")>(b.due||"9")?1:0)||(a.createdAt||0)-(b.createdAt||0);
// Next 5 order: priority, then oldest first
const byPrioAge=(a,b)=>(PRANK[a.prio]??2)-(PRANK[b.prio]??2)||(a.createdAt||0)-(b.createdAt||0);

/* ---------- render helpers ---------- */
function prioSeg(name,val){return'<div class="seg" role="group" aria-label="Priority">'+PRIO.map(([k,l])=>'<button type="button" data-act="seg" data-name="'+name+'" data-val="'+k+'" aria-pressed="'+(val===k)+'">'+l+'</button>').join("")+'</div>'}
function catSeg(name,val){return'<div class="seg" role="group" aria-label="Category">'+CATS.map(c=>'<button type="button" data-act="seg" data-name="'+name+'" data-val="'+c+'" aria-pressed="'+(val===c)+'">'+c+'</button>').join("")+'</div>'}
function pill(p){const l=(PRIO.find(x=>x[0]===p)||PRIO[2])[1];return'<span class="pill '+esc(p||"normal")+'">'+l+'</span>'}

function editor(it){
 const t=it.type;let h='<div class="edit">';
 h+='<div class="field"><label for="e-title">Title</label><input type="text" id="e-title" value="'+esc(it.title)+'"></div>';
 if(t==="tasks")h+='<div class="field"><label>Category</label>'+catSeg("e-cat",catOf(it))+'</div>';
 h+='<div class="field"><label>Priority</label>'+prioSeg("e-prio",it.prio||"normal")+'</div>';
 if(t==="tasks"||t==="plans"||t==="wishes")h+='<div class="field"><label for="e-due">'+(t==="tasks"?"Due":"Target date")+'</label><input type="date" id="e-due" value="'+esc(it.due||"")+'"></div>';
 if(t==="wishes")h+='<div class="frow"><div class="field"><label for="e-price">Price (KD)</label><input type="number" inputmode="decimal" id="e-price" value="'+esc(it.price??"")+'"></div><div class="field"><label for="e-link">Link</label><input type="url" id="e-link" value="'+esc(it.link||"")+'"></div></div>';
 h+='<div class="field"><label for="e-note">Details</label><textarea id="e-note"'+(t==="plans"?' class="grow"':"")+'>'+esc(it.note||"")+'</textarea></div>';
 h+='<div class="actions"><button class="btn danger" data-act="del" data-id="'+it.id+'">'+(S.confirmDel===it.id?"Tap again to delete":"Delete")+'</button><button class="btn ghost" data-act="close">Cancel</button><button class="btn" data-act="save" data-id="'+it.id+'">Save</button></div></div>';
 return h}

function row(it,opts={}){
 const done=!!it.done,p=it.prio||"normal";let meta=[];
 if(opts.cat&&it.type==="tasks")meta.push(catOf(it));
 if(it.due&&!done)meta.push(dueLabel(it.due));
 if(it.type==="wishes"&&it.price)meta.push('<span class="mono">'+esc(it.price)+' KD</span>');
 if(it.type==="wishes"&&it.link)meta.push('<a href="'+esc(it.link)+'" target="_blank" rel="noopener">link</a>');
 if(it.note&&it.type!=="wishes")meta.push(esc(it.note.length>60?it.note.slice(0,60)+"…":it.note));
 const open=S.open===it.id;
 return'<div class="row p-'+esc(p)+(done?" done":"")+'"><div class="row-top">'+
  '<button class="check'+(done?" on":"")+'" data-act="toggle" data-id="'+it.id+'" aria-label="'+(done?"Mark not done":"Mark done")+'">'+(done?ICON_CHECK:"")+'</button>'+
  '<button class="row-main" data-act="open" data-id="'+it.id+'" aria-expanded="'+open+'"><span class="row-title">'+esc(it.title)+'</span>'+(meta.length?'<span class="row-meta">'+meta.join(" · ")+'</span>':"")+'</button>'+
  (opts.noPill?"":pill(p))+
  (it.type==="tasks"&&!done?'<button class="star'+(it.star?" on":"")+'" data-act="star" data-id="'+it.id+'" aria-pressed="'+!!it.star+'" aria-label="'+(it.star?"Remove from Next 5":"Add to Next 5")+'">'+ICON_STAR+'</button>':"")+
  '</div>'+(open?editor(it):"")+'</div>'}

/* ---------- views ---------- */
// Three numbered slots; delAct is the action behind each ×
function slotList(L,delAct){return'<div class="slots">'+[0,1,2].map(i=>{const d=L[i];return d?'<div class="slot"><span class="n">'+(i+1)+'</span><span class="t">'+esc(d.t)+'</span><button class="x" data-act="'+delAct+'" data-i="'+i+'" aria-label="Remove">×</button></div>':'<div class="slot empty-slot"><span class="n">'+(i+1)+'</span><span class="t">Empty</span></div>'}).join("")+'</div>'}
function vToday(){
 const k=today(),ci=S.checkins[k],hr=new Date().getHours();
 const greet=hr<12?"Good morning":hr<17?"Good afternoon":"Good evening";
 let h='<header class="head"><div><div class="eyebrow">'+new Date().toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long"})+'</div><h1>'+greet+', Meshari</h1></div></header>';
 if(!ci){
  // Planned ahead for today: start the check-in with those (once, so removing them sticks)
  const plan=item(planId(k));
  if(plan&&!S.draft.length&&S.seeded!==k){S.draft=(plan.focus||[]).slice(0,3).map(x=>({t:x.t,itemId:x.itemId}));S.seeded=k}
  const picked=new Set(S.draft.map(d=>d.itemId).filter(Boolean));
  const sugg=[...of("tasks"),...of("plans")].filter(x=>!x.done&&(x.prio==="high"||(x.due&&daysTo(x.due)<=2))).sort(byPrio).slice(0,10);
  h+='<section class="card commit" aria-labelledby="ci-h"><div><div class="eyebrow">Morning check-in</div><h2 id="ci-h">Pick 3 things that make today a win</h2></div>';
  if(plan&&S.seeded===k&&S.draft.length)h+='<p class="hint">Filled in from your plan. Change anything, then commit.</p>';
  h+=slotList(S.draft,"undraft");
  if(S.draft.length<3){
   if(sugg.length)h+='<div class="field"><label>From your lists</label><div class="chips">'+sugg.map(x=>'<button class="chip" data-act="draft" data-id="'+x.id+'"'+(picked.has(x.id)?" disabled":"")+'>'+esc(x.title)+'</button>').join("")+'</div></div>';
   h+='<div class="frow"><div class="field" style="flex:3 1 200px"><label for="ci-add">Or type one</label><input type="text" id="ci-add" placeholder="e.g. Send forms review to GM"></div><button class="btn ghost" data-act="draftText" style="flex:0 0 auto;align-self:flex-end">Add</button></div>';
  }
  h+='<button class="btn brick" data-act="commit"'+(S.draft.length?"":" disabled")+'>Commit to today</button></section>';
 }else{
  const f=ci.focus||[],n=f.filter(x=>x.done).length;
  h+='<section class="card commit" aria-labelledby="cm-h"><div class="section-h"><div><div class="eyebrow">Today\'s commitment</div><h2 id="cm-h">'+(n===f.length&&f.length?"All done. Well kept.":n+" of "+f.length+" done")+'</h2></div><button class="btn ghost" data-act="recommit" style="padding:6px 10px;font-size:13px">Change</button></div>';
  h+='<div class="progress" aria-hidden="true"><i style="width:'+(f.length?n/f.length*100:0)+'%"></i></div>';
  h+='<div class="slots">'+f.map((x,i)=>'<div class="slot'+(x.done?" done":"")+'"><button class="check'+(x.done?" on":"")+'" data-act="focusToggle" data-i="'+i+'" aria-label="Toggle">'+(x.done?ICON_CHECK:"")+'</button><span class="t">'+esc(x.t)+'</span></div>').join("")+'</div>';
  h+='<div class="field"><label for="ci-ref">Evening close: what worked, what got in the way?</label><input type="text" id="ci-ref" value="'+esc(ci.reflection||"")+'"></div><div class="actions"><button class="btn ghost" data-act="reflect">Save note</button></div></section>';
 }
 h+=planAhead();
 h+=timeline();
 return h}

/* Plan ahead: up to 3 things for any of the next 7 days. Saved as an item {type:"dayplan", date, focus}
   with id "dp-<date>"; on that morning they fill the check-in. */
const planId=d=>"dp-"+d;
const planOf=d=>(item(planId(d))?.focus||[]).slice();
function setPlan(d,focus){if(focus.length)put("items",planId(d),{type:"dayplan",date:d,focus});else del("items",planId(d))}
function planAhead(){
 const days=[1,2,3,4,5,6,7].map(i=>key(addDays(new Date(),i)));
 if(!days.includes(S.planDay))S.planDay=days[0];
 const sel=S.planDay,f=planOf(sel),picked=new Set(f.map(x=>x.itemId).filter(Boolean));
 const n=days.filter(d=>planOf(d).length).length;
 let h='<section class="section"><div class="section-h"><div><h3>Plan ahead</h3><span class="muted" style="font-size:12.5px">'+(n?n+" of the next 7 days planned":"3 things for any of the next 7 days")+'</span></div><button class="linkbtn" data-act="planOpen" aria-expanded="'+!!S.planOpen+'">'+(S.planOpen?"Hide ↑":"Plan ↓")+'</button></div>';
 if(!S.planOpen)return h+'</section>';
 h+='<div class="card">';
 h+='<div class="week" role="group" aria-label="Day to plan">'+days.map(d=>{const n=planOf(d).length,dt=parse(d);
  return'<button class="day daybtn" data-act="planDay" data-day="'+d+'" aria-pressed="'+(d===sel)+'" aria-label="'+dt.toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long"})+', '+n+' planned"><span>'+dt.toLocaleDateString("en-GB",{weekday:"narrow"})+'</span><span class="dot'+(n>=3?" full":n?" in":"")+'">'+dt.getDate()+'</span></button>'}).join("")+'</div>';
 h+='<div class="eyebrow">'+parse(sel).toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"short"})+'</div>'+slotList(f,"planDel");
 if(f.length<3){
  const sugg=[...of("tasks"),...of("plans")].filter(x=>!x.done&&!picked.has(x.id)&&(x.prio==="high"||(x.due&&x.due<=sel))).sort(byPrio).slice(0,8);
  if(sugg.length)h+='<div class="field"><label>From your lists</label><div class="chips">'+sugg.map(x=>'<button class="chip" data-act="planPick" data-id="'+x.id+'">'+esc(x.title)+'</button>').join("")+'</div></div>';
  h+='<div class="frow"><div class="field" style="flex:3 1 200px"><label for="pl-add">Or type one</label><input type="text" id="pl-add" placeholder="e.g. Call the bank"></div><button class="btn ghost" data-act="planAdd" style="flex:0 0 auto;align-self:flex-end">Add</button></div>';
 }
 return h+'</div></section>'}

// Round + button in a page header: opens that page's add box, and turns into × to close it
function addToggle(key){const on=S.adding===key;
 return'<button class="addbtn'+(on?' on':'')+'" data-act="addToggle" data-key="'+key+'" aria-label="'+(on?"Close":"Add")+'" aria-expanded="'+on+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">'+(on?'<path d="M6 6l12 12M18 6L6 18"/>':'<path d="M12 5v14M5 12h14"/>')+'</svg></button>'}
function quickAdd(type){
 if(S.adding!==type)return"";
 let h='<section class="card"><div class="field"><label for="q-title">'+({tasks:"New task",plans:"New plan",wishes:"Add to wish list"})[type]+'</label>';
 h+='<input type="text" id="q-title" placeholder="'+({tasks:"What needs doing?",plans:"e.g. Classic Porsche import",wishes:"e.g. Outdoor jacket"})[type]+'">';
 h+='</div>';
 if(type==="tasks")h+=catSeg("addCat",S.addCat);
 if(type==="tasks"||type==="plans"||type==="wishes")h+=prioSeg("addPrio",S.addPrio);
 if(type==="tasks"||type==="plans"||type==="wishes")h+='<div class="field"><label for="q-due">'+(type==="tasks"?"Due (optional)":"Target date (optional)")+'</label><input type="date" id="q-due"></div>';
 if(type==="wishes")h+='<div class="frow"><div class="field"><label for="q-price">Price (KD)</label><input type="number" inputmode="decimal" id="q-price"></div><div class="field"><label for="q-link">Link</label><input type="url" id="q-link"></div></div>';
 h+='<div class="actions"><button class="btn" data-act="add" data-type="'+type+'">Add</button></div></section>';
 return h}

// Mind items (type "mind") no longer show anywhere: the Mind tab was removed in v2.2.0.
const SRC={tasks:"To-do",plans:"Plan",wishes:"Wish"};
const SRC_TAB={tasks:"tasks",plans:"plans",wishes:"wishes"};
function dated(){return S.items.filter(x=>SRC[x.type]&&!x.done&&x.due).sort((a,b)=>a.due<b.due?-1:a.due>b.due?1:byPrio(a,b))}
function tlRow(x){const n=daysTo(x.due),d=parse(x.due),late=n<0;
 const left=late?(-n)+"d late":n===0?"today":n===1?"tomorrow":"in "+n+"d";
 return'<div class="tl-row'+(late?" late":"")+'"><div class="tl-date"><b>'+d.getDate()+'</b><span>'+d.toLocaleDateString("en-GB",{month:"short"})+'</span></div>'+
  '<button class="row-main" data-act="goto" data-id="'+x.id+'"><span class="row-title">'+esc(x.title)+'</span><span class="row-meta"><span class="src s-'+x.type+'">'+SRC[x.type]+'</span>'+(x.type==="tasks"?catOf(x):"")+(x.prio?" "+pill(x.prio):"")+'<span>'+d.toLocaleDateString("en-GB",{weekday:"short"})+'</span></span></button>'+
  '<span class="tl-left'+(late?" late":"")+'">'+left+'</span></div>'}
// Today's "Coming up this week", which expands into the full timeline: everything open with a date, grouped.
const TL_GROUPS=[["Overdue",x=>daysTo(x.due)<0],["Today",x=>daysTo(x.due)===0],["Tomorrow",x=>daysTo(x.due)===1],["Next 7 days",x=>{const n=daysTo(x.due);return n>=2&&n<=7}],["Next 30 days",x=>{const n=daysTo(x.due);return n>7&&n<=30}],["Later",x=>daysTo(x.due)>30]];
const undatedHint=()=>{const n=S.items.filter(x=>SRC[x.type]&&!x.done&&!x.due).length;return n?'<p class="hint">'+n+' open items have no date, so they don\'t show here. Give a date to anything that has a real deadline.</p>':""};
function timeline(){
 const all=dated();if(!all.length)return"";
 const full=!!S.tlFull;
 let h='<section class="section"><div class="section-h"><h3>'+(full?"Full timeline":"Coming up this week")+'</h3><button class="linkbtn" data-act="tlFull" aria-expanded="'+full+'">'+(full?"Show less ↑":"Full timeline ↓")+'</button></div>';
 if(!full){const soon=all.filter(x=>daysTo(x.due)<=7);
  return h+(soon.length?'<div class="tl">'+soon.slice(0,6).map(tlRow).join("")+'</div>':'<div class="empty">Nothing due in the next 7 days.</div>')+'</section>'}
 TL_GROUPS.forEach(([g,f])=>{const L=all.filter(f);if(!L.length)return;
  h+='<div class="section-h tl-g"><h4'+(g==="Overdue"?' class="late-h"':"")+'>'+g+'</h4><span class="mono muted">'+L.length+'</span></div><div class="tl">'+L.map(tlRow).join("")+'</div>'});
 return h+undatedHint()+'</section>'}
// Timeline as a full page (shown in place of Today while TEST_TIMELINE is on)
function vTimeline(){
 const all=dated(),soon=all.filter(x=>daysTo(x.due)<=7).length;
 let h='<header class="head"><div><div class="eyebrow">Everything with a date</div><h1>Timeline</h1></div><div class="mono muted">'+soon+' in the next 7 days</div></header>';
 if(!all.length)h+='<div class="empty">Nothing dated yet. Add a due or target date to tasks, plans or wishes and they appear here in order.</div>';
 TL_GROUPS.forEach(([g,f])=>{const L=all.filter(f);if(!L.length)return;
  h+='<section class="section"><div class="section-h"><h3'+(g==="Overdue"?' class="late-h"':"")+'>'+g+'</h3><span class="mono muted">'+L.length+'</span></div><div class="tl">'+L.map(tlRow).join("")+'</div></section>'});
 return h+undatedHint()}

function vTasks(){
 const t=of("tasks"),open=t.filter(x=>!x.done).sort(byPrio),ws=weekStart();
 const doneW=t.filter(x=>x.done&&(x.doneAt||0)>=ws).sort((a,b)=>b.doneAt-a.doneAt);
 let h='<header class="head"><div><div class="eyebrow">'+open.length+' open</div><h1>To-do</h1></div>'+addToggle("tasks")+'</header>'+quickAdd("tasks");
 const next=open.filter(x=>x.star).sort(byPrioAge),rest=open.filter(x=>!x.star);
 if(next.length<NEXT_LIMIT)S.nextFull=false;
 h+='<section class="section"><div class="section-h"><h3 class="next-h">'+ICON_STAR+'Next 5 to do</h3><span class="mono muted">'+next.length+'/'+NEXT_LIMIT+'</span></div>'+
  (S.nextFull?'<div class="notice" role="status">Next 5 is full — finish or unstar one first.</div>':"")+
  (next.length?'<div class="list">'+next.map(x=>row(x,{cat:true})).join("")+'</div>':'<div class="empty next-empty">Tap <svg class="ico-inline" viewBox="0 0 24 24" aria-label="the star"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg> on any task to line up your next five.</div>')+'</section>';
 CATS.forEach(c=>{const l=rest.filter(x=>catOf(x)===c);
  h+='<section class="section"><div class="section-h"><h3>'+c+'</h3><span class="mono muted">'+l.length+'</span></div>'+(l.length?'<div class="list">'+l.map(x=>row(x)).join("")+'</div>':'<div class="empty">No open tasks.</div>')+'</section>'});
 h+='<section class="section"><div class="section-h"><h3 class="muted">Done this week</h3><span class="mono muted">'+doneW.length+'</span></div>'+(doneW.length?'<div class="list">'+doneW.map(x=>row(x,{cat:true,noPill:true})).join("")+'</div>':'<div class="empty">Ticked tasks land here until Saturday night.</div>')+'</section>';
 return h}

function vPlans(){
 const p=of("plans"),open=p.filter(x=>!x.done).sort((a,b)=>(a.due||"9")<(b.due||"9")?-1:1),done=p.filter(x=>x.done);
 let h='<header class="head"><div><div class="eyebrow">'+open.length+' active</div><h1>Plans</h1></div>'+addToggle("plans")+'</header>'+quickAdd("plans");
 h+=open.length?'<div class="list">'+open.map(x=>row(x)).join("")+'</div>':'<div class="empty">Bigger things with a target date: a trip, a purchase, a project.</div>';
 if(done.length)h+='<section class="section"><h3 class="muted">Completed</h3><div class="list">'+done.map(x=>row(x,{noPill:true})).join("")+'</div></section>';
 return h}

function vWishes(){
 const w=of("wishes"),open=w.filter(x=>!x.done).sort(byPrio),got=w.filter(x=>x.done);
 const total=open.reduce((s,x)=>s+(parseFloat(x.price)||0),0);
 let h='<header class="head"><div><div class="eyebrow">'+open.length+' items</div><h1>Wish list</h1></div><div class="head-r">'+(total?'<div class="total">'+total.toLocaleString("en-GB",{maximumFractionDigits:3})+' KD priced</div>':"")+addToggle("wishes")+'</div></header>'+quickAdd("wishes");
 h+=open.length?'<div class="list">'+open.map(x=>row(x)).join("")+'</div>':'<div class="empty">Nothing on the list yet.</div>';
 if(got.length)h+='<section class="section"><h3 class="muted">Got it</h3><div class="list">'+got.map(x=>row(x,{noPill:true})).join("")+'</div></section>';
 return h}

/* ---------- import, backup, footer ---------- */
function vImport(){
 return'<header class="head"><div><div class="eyebrow">Bring data in</div><h1>Import</h1></div></header>'+
 '<section class="card"><p class="hint">Paste either a Daily Compass backup (from "Export backup") or the old task list: a JSON array of {text, area, priority, done, pinned, created}. Imported items are added to what you already have.</p>'+
 '<div class="field"><label for="imp-json">JSON</label><textarea id="imp-json" rows="8" placeholder="[ … ] or { &quot;items&quot;: [ … ] }"></textarea></div>'+
 (S.importMsg?'<div class="notice">'+esc(S.importMsg)+'</div>':"")+
 '<div class="actions"><button class="btn ghost" data-act="importClose">Cancel</button><button class="btn" data-act="importRun">Import</button></div></section>'}
const SYNC_LABEL={synced:"Synced",syncing:"Syncing…",offline:"Offline",error:"Sync error"};
function footer(){
 const st='<span class="sync-dot s-'+(S.sync||"syncing")+'"></span>'+SYNC_LABEL[S.sync||"syncing"];
 return'<footer class="foot"><span>'+st+'</span><button class="linkbtn" data-act="import">Import</button><button class="linkbtn" data-act="export">Export backup</button>'+
  '<button class="linkbtn" data-act="devices">Devices</button><button class="linkbtn" data-act="signout">Sign out this device</button></footer>'}
// Supabase can't be reached at start: nothing is kept on this device, so there is nothing to show.
function vOffline(){
 return'<header class="head"><div><div class="eyebrow">Daily Compass</div><h1>Can’t reach your data</h1></div></header>'+
 '<section class="card"><p class="muted" style="margin:0">Check your connection and try again. Nothing is kept on this device.</p>'+
 '<div class="actions"><button class="btn" data-act="reload">Try again</button></div></section>'}

/* ---------- render with input preservation ---------- */
function render(){
 if(!S.started)return; // still on the sign-in screen
 const app=document.getElementById("app");
 const keep={};app.querySelectorAll("input[id],textarea[id]").forEach(el=>keep[el.id]=el.value);
 const act=document.activeElement&&document.activeElement.id;
 let h=BRAND;
 if(S.mode==="offline"){app.innerHTML=BRAND+vOffline();document.getElementById("tabs").innerHTML="";return}
 if(S.sync==="offline")h+='<div class="notice">Offline. Keep the app open: changes not sent yet go to Supabase when you\'re back online.</div>';
 if(S.sync==="error")h+='<button class="notice notice-btn" data-act="retry">Couldn\'t sync just now. Tap to try again.</button>';
 if(S.err)h+='<div class="notice">'+esc(S.err)+'</div>';
 if(!S.loaded)h+='<p class="muted">Loading your board…</p>';
 else if(S.panel==="import")h+=vImport();
 else h+=({today:TEST_TIMELINE?vTimeline:vToday,tasks:vTasks,plans:vPlans,wishes:vWishes})[S.tab]();
 if(S.loaded)h+=footer();
 app.innerHTML=h;
 if(!S.fresh)for(const id in keep){const el=document.getElementById(id);if(el)el.value=keep[id]}
 S.fresh=false;
 app.querySelectorAll("textarea.grow").forEach(grow);
 if(act){const el=document.getElementById(act);if(el)el.focus()}
 document.getElementById("tabs").innerHTML=TABS.map(([k,l,svg])=>'<button class="tab" data-act="tab" data-tab="'+k+'"'+(S.tab===k?' aria-current="page"':"")+'><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+svg+'</svg>'+l+'</button>').join("");
}
// Plan details: the box grows with the text instead of scrolling inside it
function grow(el){el.style.height="auto";el.style.height=el.scrollHeight+2+"px"}
document.addEventListener("input",e=>{if(e.target.matches("textarea.grow"))grow(e.target)});
const val=id=>{const el=document.getElementById(id);return el?el.value.trim():""};
const clear=(...ids)=>ids.forEach(id=>{const el=document.getElementById(id);if(el)el.value=""});
const segVal=name=>{const b=document.querySelector('[data-name="'+name+'"][aria-pressed="true"]');return b?b.dataset.val:null};

/* ---------- actions ---------- */
async function act(a,d){
 S.err="";
 switch(a){
 case"tab":S.fresh=true;S.tab=d.tab;S.open=null;S.adding=null;try{localStorage.setItem("dc-tab",S.tab)}catch(e){}render();window.scrollTo(0,0);break;
 case"seg":document.querySelectorAll('[data-name="'+d.name+'"]').forEach(b=>b.setAttribute("aria-pressed",b.dataset.val===d.val));if(d.name==="addPrio")S.addPrio=d.val;if(d.name==="addCat")S.addCat=d.val;break;
 case"open":S.fresh=true;S.open=S.open===d.id?null:d.id;S.confirmDel=null;render();break;
 case"goto":{const x=item(d.id);if(!x)return;if(S.tab!==SRC_TAB[x.type])S.adding=null;S.tab=SRC_TAB[x.type];S.fresh=true;S.open=x.id;S.confirmDel=null;try{localStorage.setItem("dc-tab",S.tab)}catch(e){}render();setTimeout(()=>{const el=document.querySelector('[data-act="open"][data-id="'+x.id+'"]');if(el)el.scrollIntoView({block:"center"})},30);break}
 case"close":S.open=null;S.confirmDel=null;render();break;
 case"toggle":{const it=item(d.id);if(it)patch(d.id,it.done?{done:false,doneAt:null}:{done:true,doneAt:Date.now(),star:false});break}
 case"star":{const it=item(d.id);if(!it)return;
  if(!it.star&&of("tasks").filter(x=>x.star&&!x.done).length>=NEXT_LIMIT){S.nextFull=true;render();clearTimeout(S.nextTimer);S.nextTimer=setTimeout(()=>{S.nextFull=false;render()},4000);return}
  S.nextFull=false;patch(d.id,{star:!it.star});break}
 case"retry":sync();break;
 case"import":S.fresh=true;S.panel="import";S.importMsg="";render();window.scrollTo(0,0);break;
 case"importClose":S.fresh=true;S.panel=null;render();break;
 case"importRun":{try{const docs=importToDocs(val("imp-json"),S,uid);
   if(!docs.length)throw new Error("Nothing to import was found in that text.");
   putMany(docs);S.fresh=true;S.panel=null;S.err="";render();
  }catch(e){S.importMsg=e.message;render()}break}
 case"export":{const blob=new Blob([backupJSON(S)],{type:"application/json"}),a=document.createElement("a");
  a.href=URL.createObjectURL(blob);a.download="daily-compass-backup-"+today()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);break}
 case"devices":window.MeshariAuth.openDevices();break;
 case"reload":location.reload();break;
 case"signout":{const n=outbox.length;
  if(!confirm(n?n+" change(s) haven't reached Supabase yet and will be lost. Sign out this device anyway?":"Sign out this device? You'll need your email and password here next time."))return;
  outbox=[];await window.MeshariAuth.signOut();break}
 case"add":{const t=d.type,title=val("q-title");if(!title){document.getElementById("q-title").focus();return}
  const v={type:t,title,createdAt:Date.now(),done:false};
  if(t==="tasks"){v.cat=S.addCat;v.prio=S.addPrio;v.due=val("q-due")}
  if(t==="plans"){v.prio=S.addPrio;v.due=val("q-due")}
  if(t==="wishes"){v.prio=S.addPrio;v.price=val("q-price");v.link=val("q-link");v.due=val("q-due")}
  clear("q-title","q-due","q-price","q-link");S.addPrio="normal";
  await put("items",uid(),v);break}
 case"save":{const it=item(d.id);if(!it)return;const ch={title:val("e-title")||it.title,note:val("e-note")};
  if(segVal("e-prio"))ch.prio=segVal("e-prio");if(segVal("e-cat"))ch.cat=segVal("e-cat");
  if(document.getElementById("e-due"))ch.due=val("e-due");
  if(document.getElementById("e-price")){ch.price=val("e-price");ch.link=val("e-link")}
  S.open=null;patch(d.id,ch);break}
 case"del":if(S.confirmDel!==d.id){S.confirmDel=d.id;render();return}S.confirmDel=null;S.open=null;await del("items",d.id);break;
 case"draft":{const it=item(d.id);if(it&&S.draft.length<3){S.draft.push({t:it.title,itemId:it.id});render()}break}
 case"draftText":{const t=val("ci-add");if(t&&S.draft.length<3){clear("ci-add");S.draft.push({t,itemId:null});render()}break}
 case"undraft":S.draft.splice(Number(d.i),1);render();break;
 case"commit":{if(!S.draft.length)return;const k=today();const v={date:k,focus:S.draft.map(x=>({t:x.t,itemId:x.itemId,done:false})),at:Date.now()};S.draft=[];await put("checkins",k,v);if(item(planId(k)))del("items",planId(k));break}
 case"planDay":S.fresh=true;S.planDay=d.day;render();break;
 case"planPick":{const it=item(d.id),f=planOf(S.planDay);if(it&&f.length<3){f.push({t:it.title,itemId:it.id});setPlan(S.planDay,f)}break}
 case"planAdd":{const t=val("pl-add"),f=planOf(S.planDay);if(t&&f.length<3){clear("pl-add");f.push({t,itemId:null});setPlan(S.planDay,f)}break}
 case"planDel":{const f=planOf(S.planDay);f.splice(Number(d.i),1);setPlan(S.planDay,f);break}
 case"planOpen":S.planOpen=!S.planOpen;render();break;
 case"tlFull":S.tlFull=!S.tlFull;render();break;
 case"recommit":{const c=S.checkins[today()];if(!c)return;S.draft=(c.focus||[]).map(x=>({t:x.t,itemId:x.itemId}));await del("checkins",today());break}
 case"focusToggle":{const k=today(),c=S.checkins[k];if(!c)return;const f=(c.focus||[]).map(x=>({...x}));const x=f[Number(d.i)];x.done=!x.done;
  await put("checkins",k,{...c,focus:f});if(x.itemId&&item(x.itemId))patch(x.itemId,x.done?{done:true,doneAt:Date.now(),star:false}:{done:false,doneAt:null});break}
 case"addToggle":S.adding=S.adding===d.key?null:d.key;S.addPrio="normal";render();
  if(S.adding)setTimeout(()=>{const el=document.getElementById("q-title");if(el)el.focus()},30);break;
 case"reflect":{const k=today(),c=S.checkins[k];if(c)await put("checkins",k,{...c,reflection:val("ci-ref")});break}
 }
}
document.addEventListener("click",e=>{const b=e.target.closest("[data-act]");if(!b||b.disabled)return;e.preventDefault();act(b.dataset.act,b.dataset)});
document.addEventListener("keydown",e=>{if(e.key!=="Enter"||e.shiftKey)return;const id=e.target.id;
 if(id==="q-title"&&e.target.tagName==="INPUT"){e.preventDefault();act("add",{type:S.tab})}
 else if(id==="ci-add"){e.preventDefault();act("draftText",{})}
 else if(id==="pl-add"){e.preventDefault();act("planAdd",{})}});
// roll over at midnight if the page stays open
let day=today();setInterval(()=>{if(today()!==day){day=today();S.draft=[];render()}},60000);
export function startApp(opts){sb=opts.supabase;userId=opts.userId;S.started=true;document.body.classList.add("signed-in");render();init()}
export function showOffline(){S.started=true;S.mode="offline";render()}
