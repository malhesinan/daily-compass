// Daily Compass v3 (Dec 2026): Today, To-do, Plans, Wishes.
// One row design, one add/edit sheet and one header for every tab. Storage is unchanged: Supabase only (see "store").
import { importToDocs, backupJSON } from "./importData.js";

const VERSION="3.1.0";
const PRIO=[["high","High"],["normal","Normal"],["low","Low"]];
const PRANK={high:1,normal:2,low:3};
const CATS=["Investment","Personal"];
// Older tasks may still say Finance, Work or Family: Finance shows as Investment, the others as Personal.
const catOf=x=>x.cat==="Finance"||x.cat==="Investment"?"Investment":"Personal";
const NEXT_LIMIT=5; // Focus: at most five starred tasks
const svg=(d,w)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(w||1.8)+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>';
const TABS=[
 ["today","Today",'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'],
 ["tasks","To-do",'<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.7 2.7 5.3-5.6"/>'],
 ["plans","Plans",'<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17.3h.01M12 17.3h.01"/>'],
 ["wishes","Wishes",'<path d="M12 20.3s-8-4.7-8-10.4A4.5 4.5 0 0 1 12 7.2a4.5 4.5 0 0 1 8 2.7c0 5.7-8 10.4-8 10.4z"/>']
];
// The Portfolio tab moved to its own app (Dec 2026). The Mind tab went in v2.2.0. The morning check-in and
// Plan ahead were retired in v3.0.0: their saved records stay in Supabase and in backups, and are no longer shown.
const I={
 check:svg('<path d="M5 12l5 5 9-10"/>',3),
 star:svg('<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',1.7),
 search:svg('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.3-4.3"/>'),
 gear:svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.3.9a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4l-.5 2.5a7.6 7.6 0 0 0-2.6 1.5l-2.3-.9-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.3-.9a7.6 7.6 0 0 0 2.6 1.5l.5 2.5h4l.5-2.5a7.6 7.6 0 0 0 2.6-1.5l2.3.9 2-3.4z"/>',1.6),
 plus:svg('<path d="M12 5v14M5 12h14"/>',2),
 x:svg('<path d="M6 6l12 12M18 6L6 18"/>',2),
 back:svg('<path d="M15 5l-7 7 7 7"/>',2),
 down:svg('<path d="M6 9l6 6 6-6"/>',2),
 up:svg('<path d="M6 15l6-6 6 6"/>',2),
 right:svg('<path d="M9 5l7 7-7 7"/>',2),
 link:svg('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
 done:svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.7 2.7 5.3-5.6"/>'),
 bag:svg('<path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2"/>'),
 camera:svg('<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.4-2h5.2L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="13" r="3.4"/>'),
 crop:svg('<path d="M7 2.5V17h14.5M2.5 7H17v14.5"/>'),
 photo:svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l4.5-4.5 3.5 3.5 2.5-2.5L20 19"/>',1.6)
};
// Compass brand: the arrow mark (same drawing as public/icons/icon.svg). In the header it is white on a Royal Blue tile, as on the app icon.
const MARK='<svg viewBox="60 70 592 528" aria-hidden="true"><path fill-rule="evenodd" d="M624.6 84.3 L86.4 304.7 Q66 313 88 314.3 L296 317 C342 318 372 336 385 366 C389 375 392 382 394 390 L436.2 568.5 Q441 590 449.1 569.6 L636.8 96.4 Q645 76 624.6 84.3 Z M520 190 L359 317 C371 324 380 340 384 360 C386 334 392 305 411 284 Z"/></svg>';
// The brand: the white arrow on the Royal Blue tile (the same mark as the header and the Home Screen icon), then the name.
const BRAND='<div class="brand"><span class="mark">'+MARK+'</span><span class="word">Compass</span></div>';

// View settings kept on this device only (never data): last tab, To-do filter and sort, appearance.
const ls={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}}};
const S={items:[],checkins:{},tab:"today",panel:null,sheet:null,filter:"all",sort:"prio",theme:"auto",q:"",loaded:false,mode:"loading",err:"",addCat:"Personal"};
ls.set("dc-pfsort",null);
{const t=ls.get("dc-tab");if(t&&TABS.some(x=>x[0]===t))S.tab=t;else ls.set("dc-tab",null);
 const f=ls.get("dc-filter");if(f==="all"||CATS.includes(f))S.filter=f;
 const s=ls.get("dc-sort");if(["prio","due","new"].includes(s))S.sort=s;
 const th=ls.get("dc-theme");if(th==="light"||th==="dark")S.theme=th}
// Appearance: Auto follows the device; Light and Dark are fixed for this device.
function applyTheme(){const r=document.documentElement;if(S.theme==="auto")delete r.dataset.theme;else r.dataset.theme=S.theme;
 document.querySelectorAll('meta[name="theme-color"]').forEach(m=>{const dark=/dark/.test(m.media);m.content=S.theme==="auto"?(dark?"#071331":"#FAFBFD"):S.theme==="dark"?"#071331":"#FAFBFD"})}
applyTheme();
const wideMQ=window.matchMedia("(min-width:960px)");
const isWide=()=>wideMQ.matches;

/* ---------- dates and numbers ---------- */
const pad=n=>String(n).padStart(2,"0");
const key=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const parse=k=>{const[y,m,d]=k.split("-").map(Number);return new Date(y,m-1,d)};
const today=()=>key(new Date());
const addDays=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const daysTo=k=>Math.round((parse(k)-parse(today()))/864e5);
// "20 Jan"; the year is added only when the date is more than six months away, where the month alone could mislead
const fmt=k=>parse(k).toLocaleDateString("en-GB",Math.abs(daysTo(k))<=183?{day:"numeric",month:"short"}:{day:"numeric",month:"short",year:"numeric"});
// Short due label for the right side of a row: [text, late?]
function dueText(k){const n=daysTo(k);
 if(n<0)return[(-n)+"d late",true];if(n===0)return["Today",false];if(n===1)return["Tomorrow",false];
 if(n<7)return[parse(k).toLocaleDateString("en-GB",{weekday:"short",day:"numeric"}),false];
 return[fmt(k),false]}
function weekStart(){const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-d.getDay());return d.getTime()}
const kd=v=>(parseFloat(v)||0).toLocaleString("en-GB",{minimumFractionDigits:3,maximumFractionDigits:3}); // KWD, 3 decimals
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid=()=>"i"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const safeUrl=u=>/^https?:\/\//i.test(u||"")?u:"";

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
// Many writes at once (used by import)
function putMany(docs){docs.forEach(d=>applyDoc(d.coll,d.id,d.data));render();
 for(let i=0;i<docs.length;i+=500)queue({set:docs.slice(i,i+500)})}
function setSync(s){if(S.sync!==s){S.sync=s;render();if(S.sheet&&S.sheet.kind==="settings")renderSheet()}}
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
 window.addEventListener("online",()=>{pics.forEach((v,k)=>{if(v==="x")pics.delete(k)});sync()});
 window.addEventListener("offline",()=>setSync("offline"));
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")sync();else{flushSheet();endToast()}});
 setInterval(()=>{if(outbox.length)sync()},30000);
 window.addEventListener("beforeunload",e=>{flushSheet();if(outbox.length){e.preventDefault();e.returnValue=""}});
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
const bare=it=>{const v={...it};delete v.id;return v};
function patch(id,changes){const it=item(id);if(!it)return;put("items",id,bare({...it,...changes}))}

/* ---------- selectors ---------- */
const SRC={tasks:"To-do",plans:"Plan",wishes:"Wish"};
const NOUN={tasks:"task",plans:"plan",wishes:"wish"};
const of=t=>S.items.filter(x=>x.type===t);
const dueKey=x=>x.due||"9";
const byPrio=(a,b)=>(PRANK[a.prio]??2)-(PRANK[b.prio]??2)||(dueKey(a)<dueKey(b)?-1:dueKey(a)>dueKey(b)?1:0)||(a.createdAt||0)-(b.createdAt||0);
// Focus order: priority, then oldest first
const byPrioAge=(a,b)=>(PRANK[a.prio]??2)-(PRANK[b.prio]??2)||(a.createdAt||0)-(b.createdAt||0);
const byDue=(a,b)=>(dueKey(a)<dueKey(b)?-1:dueKey(a)>dueKey(b)?1:0)||byPrioAge(a,b);
const byNew=(a,b)=>(b.createdAt||0)-(a.createdAt||0);
const SORTS={prio:["Priority",byPrio],due:["Due date",byDue],new:["Newest",byNew]};
// A plan's steps are ordinary tasks that carry its id (planId). Open steps first.
const stepsOf=pid=>of("tasks").filter(x=>x.planId===pid).sort((a,b)=>(!!a.done-!!b.done)||byPrio(a,b));
const planOfTask=t=>{const p=t.planId&&item(t.planId);return p&&p.type==="plans"?p:null};
const focusCount=()=>of("tasks").filter(x=>x.star&&!x.done).length;
const openDated=()=>S.items.filter(x=>SRC[x.type]&&!x.done&&x.due).sort(byDue);

/* ---------- wish pictures ---------- */
// A wish can carry one picture. The file lives in the private Supabase Storage bucket "compass" as
// <user id>/wishes/<item id>-<time>.jpg, with a small square copy for the list rows; the item keeps the path (data.pic)
// and how the list copy was cropped (data.crop, see "crop" below). The same rules as the data apply: owner only, trusted device only. Nothing is kept in this browser:
// pictures are read with the signed-in session when they are needed and shown as data: pictures, so the page's
// Content-Security-Policy needs no new address.
const BUCKET="compass";
// data.crop is "zoom,centre x,centre y,key". The list copy is <picture>.<key>.jpg: "t" for the first crop, a time after a
// later one (a new name each time, so another device never keeps showing the old crop). A picture added before v3.1.0 has
// no crop: its row shows the full picture, filled into the tile.
const extPic=(p,k)=>p.replace(/\.jpg$/,"."+k+".jpg");
const cropKey=c=>(String(c||"").split(",")[3]||"").replace(/[^a-z0-9]/g,"");
const thumbOf=(p,c)=>cropKey(c)?extPic(p,cropKey(c)):p;
const filesOf=x=>x&&x.pic?[...new Set([x.pic,extPic(x.pic,"t"),thumbOf(x.pic,x.crop)])]:[];
const pics=new Map(),picBusy=new Set(); // path -> data: picture, or "x" when it could not be read
// The next-wish card takes the shape of its picture, between square and 16:9, so the whole picture shows (nothing is cut).
const picShape=new Map(); // path -> width / height, known once the picture has loaded
const boxShape=r=>Math.min(16/9,Math.max(1,r||1.6)).toFixed(3);
function fitHero(el){if(!el.classList.contains("hero-img")||!el.naturalWidth)return;
 const r=el.naturalWidth/el.naturalHeight;picShape.set(el.dataset.pic,r);const box=el.closest(".hero-pic");if(box)box.style.aspectRatio=boxShape(r)}
const bucket=()=>sb.storage.from(BUCKET);
const blobToURL=b=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(r.error);r.readAsDataURL(b)});
// An <img> that showPics() fills in after the page is drawn (so big pictures never travel through innerHTML)
// `full`: shown instead when the list copy can't be read
const picTag=(path,cls,full)=>'<img class="'+cls+' wait" data-pic="'+esc(path)+'"'+(full&&full!==path?' data-full="'+esc(full)+'"':"")+' alt="">';
function showPics(){document.querySelectorAll("img[data-pic]").forEach(el=>{
 if(pics.get(el.dataset.pic)==="x"&&el.dataset.full){el.dataset.pic=el.dataset.full;delete el.dataset.full}
 const p=el.dataset.pic,v=pics.get(p);
 if(v==="x"){if(el.classList.contains("thumb-img")){el.parentNode.classList.add("none");el.outerHTML=I.photo}else el.classList.add("gone")} // file missing: an empty tile
 else if(v){if(el.getAttribute("src")!==v){el.addEventListener("load",()=>fitHero(el),{once:true});el.src=v}el.classList.remove("wait");if(el.complete)fitHero(el)}
 else if(!picBusy.has(p)&&sb&&sb.storage){picBusy.add(p);loadPic(p)}})}
async function loadPic(p){let v="x";
 try{const r=await bucket().download(p);if(!r.error&&r.data)v=await blobToURL(r.data)}catch(e){}
 pics.set(p,v);picBusy.delete(p);showPics()}
// Shrink a chosen picture on the device: at most 1280 px on its long side, in its own shape (nothing is cut off). Always
// JPEG. The list copy is made from it by the crop step.
const loadImage=url=>new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>rej(new Error("That picture couldn't be read."));i.src=url});
function draw(img,w,h,dx,dy,dw,dh){const c=document.createElement("canvas");c.width=w;c.height=h;const x=c.getContext("2d");
 x.imageSmoothingQuality="high";x.fillStyle="#fff";x.fillRect(0,0,w,h);x.drawImage(img,dx,dy,dw,dh);return c}
const jpeg=(c,q)=>new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error("That picture couldn't be read.")),"image/jpeg",q));
async function makePic(file){
 if(!file||!/^image\//.test(file.type||""))throw new Error("That file is not a picture.");
 const img=await loadImage(await blobToURL(file)),W=img.naturalWidth,H=img.naturalHeight;
 if(!W||!H)throw new Error("That picture couldn't be read.");
 const k=Math.min(1,1280/Math.max(W,H)),w=Math.max(1,Math.round(W*k)),h=Math.max(1,Math.round(H*k));
 const b=await jpeg(draw(img,w,h,0,0,w,h),.82);
 return{full:await b.arrayBuffer(),url:await blobToURL(b)}}
async function upload(path,body){const r=await bucket().upload(path,body,{contentType:"image/jpeg",cacheControl:"31536000",upsert:false});if(r.error)throw r.error}
async function uploadPic(id,pic){
 const path=userId+"/wishes/"+String(id).replace(/[^A-Za-z0-9_-]/g,"")+"-"+Date.now().toString(36)+".jpg",t=thumbOf(path,pic.crop);
 await upload(path,pic.full);
 try{await upload(t,pic.thumb)}catch(e){dropPics([path]);throw e}
 pics.set(path,pic.url);pics.set(t,pic.turl);return path}
// Remove picture files no item points to any more (after a replace or a new crop, or once an Undo can no longer bring them back)
function dropPics(files){const all=files.filter(Boolean);if(!all.length||!sb||!sb.storage)return;
 all.forEach(p=>pics.delete(p));try{bucket().remove(all).then(()=>{},()=>{})}catch(e){}}

/* ---------- crop: the square list copy of a wish picture ---------- */
// zoom 1 = the picture's short side fills the frame; below 1 it shrinks until the whole picture fits (white around it).
// cx, cy = the point of the picture (0 to 1) in the middle of the frame. The full picture is never changed by a crop.
const TILE=300,ZMAX=4;
const minZoom=c=>Math.min(c.W,c.H)/Math.max(c.W,c.H);
const cropSize=(c,f)=>[f*c.z*c.W/Math.min(c.W,c.H),f*c.z*c.H/Math.min(c.W,c.H)];
function fixCrop(c){c.z=Math.min(ZMAX,Math.max(minZoom(c),c.z||1));const[w,h]=cropSize(c,1);
 const fit=(v,n)=>n<=1.0001?.5:Math.min(1-.5/n,Math.max(.5/n,v));c.cx=fit(c.cx,w);c.cy=fit(c.cy,h);return c}
// Move by dx,dy and zoom by k around the point mx,my, all in screen px from the middle of a frame of f px
function moveCrop(c,f,dx,dy,k=1,mx=0,my=0){const z=Math.min(ZMAX,Math.max(minZoom(c),c.z*k)),q=z/c.z,[w,h]=cropSize(c,f);
 const ox=mx-(mx-(.5-c.cx)*w)*q+dx,oy=my-(my-(.5-c.cy)*h)*q+dy;c.z=z;c.cx=.5-ox/(w*q);c.cy=.5-oy/(h*q);fixCrop(c);drawCrop()}
const cropText=(c,key)=>[c.z,c.cx,c.cy].map(n=>+n.toFixed(4)).join(",")+","+key;
const frameSize=()=>Math.round(Math.max(170,Math.min(300,innerWidth-70,innerHeight*.36)));
async function makeTile(c){const[w,h]=cropSize(c,TILE),b=await jpeg(draw(c.img,TILE,TILE,TILE/2-c.cx*w,TILE/2-c.cy*h,w,h),.85);
 return{thumb:await b.arrayBuffer(),turl:await blobToURL(b)}}
// Open the crop step in the sheet. `add` = a newly chosen picture ({full,url}); without it, the wish's present picture.
async function openCrop(sh,url,add,text){const img=await loadImage(url);if(S.sheet!==sh)return;
 const[z,cx,cy]=text?String(text).split(",").map(Number):[1,.5,.5];
 collect();sh.crop=fixCrop({img,url,add:add||null,W:img.naturalWidth,H:img.naturalHeight,z:z||1,cx:isFinite(cx)?cx:.5,cy:isFinite(cy)?cy:.5});renderSheet()}
function sheetCrop(sh){const c=sh.crop,f=frameSize(),v=sh.v,min=minZoom(c);
 return'<div class="sheet-h crop-h"><h2>Crop for the list</h2></div><div class="sheet-b crop-b"><p class="hint">Drag to move, pinch or slide to zoom</p>'+
  '<div class="crop-stage" id="crop-stage" tabindex="0" role="group" aria-label="Picture. Arrow keys move it." style="height:'+(f+40)+'px"><img class="crop-img" src="'+c.url+'" alt="" draggable="false"><i class="crop-frame" style="width:'+f+'px;height:'+f+'px"></i></div>'+
  '<div class="crop-z"><label for="crop-zoom">Zoom</label><input type="range" id="crop-zoom" min="0" max="100" step="0.5"></div>'+
  (min<.97?'<div class="crop-q"><button type="button" class="btn ghost" data-act="cropFill">Fill the frame</button><button type="button" class="btn ghost" data-act="cropWhole">Whole picture</button></div>':"")+
  '<div class="field"><label>How it looks in the list</label><div class="group"><div class="row wish"><div class="row-in"><span class="thumb"><img class="crop-tile" src="'+c.url+'" alt=""></span><span class="row-main"><span class="row-title">'+esc(v.title.trim()||"New wish")+'</span>'+
   (v.due?'<span class="row-sub">'+fmt(v.due)+'</span>':"")+(v.price?'<span class="price">KD '+kd(v.price)+'</span>':"")+'</span></div></div></div></div>'+
  '</div><div class="sheet-f"><button class="btn ghost" data-act="cropCancel">Cancel</button><button class="btn grow1" data-act="cropUse">'+(c.add?"Use picture":"Save crop")+'</button></div>'}
// The zoom slider runs evenly by ratio, so each step feels the same
const zoomOf=(c,s)=>minZoom(c)*Math.pow(ZMAX/minZoom(c),s/100),sliderOf=c=>100*Math.log(c.z/minZoom(c))/Math.log(ZMAX/minZoom(c));
function drawCrop(){const c=S.sheet&&S.sheet.crop,st=$("crop-stage");if(!c||!st)return;
 const put_=(el,f,bw,bh)=>{const[w,h]=cropSize(c,f);el.style.cssText="width:"+w+"px;height:"+h+"px;left:"+(bw/2-c.cx*w)+"px;top:"+(bh/2-c.cy*h)+"px"};
 put_(st.querySelector(".crop-img"),st.querySelector(".crop-frame").offsetWidth,st.clientWidth,st.clientHeight);
 const t=document.querySelector(".crop-tile"),b=t.parentNode;put_(t,b.clientWidth,b.clientWidth,b.clientHeight);
 const r=$("crop-zoom");if(document.activeElement!==r||Math.abs(r.value-sliderOf(c))>.6)r.value=sliderOf(c)}
// Use picture / Save crop
async function useCrop(){const sh=S.sheet,c=sh&&sh.crop;if(!c||sh.busy)return;sh.busy=true;
 let tile;try{tile=await makeTile(c)}catch(e){sh.busy=false;toast(e.message);return}
 if(S.sheet!==sh)return;
 sh.crop=null;
 if(sh.mode==="add"){sh.busy=false;sh.pend={...(c.add||sh.pend),...tile,crop:cropText(c,"t")};renderSheet();return} // saved together with the new wish, on Add
 const it=item(sh.id);if(!it){sh.busy=false;return}
 const old={pic:it.pic||"",crop:it.crop||""},ch={};
 if(c.add)sh.pend={...c.add,...tile,crop:cropText(c,"t")};
 renderSheet();
 try{
  if(c.add){ch.pic=await uploadPic(sh.id,sh.pend);ch.crop=sh.pend.crop}
  else{ch.pic=old.pic;ch.crop=cropText(c,Date.now().toString(36));const t=thumbOf(ch.pic,ch.crop);await upload(t,tile.thumb);pics.set(t,tile.turl)}
  const keep=filesOf(ch);
  if(S.sheet===sh){collect();sh.pend=null;sh.busy=false;Object.assign(sh.v,ch);renderSheet();saveSheet()}
  else if(item(sh.id))patch(sh.id,ch);else{dropPics(keep);return}
  dropPics(filesOf(old).filter(p=>p!==ch.pic&&p!==thumbOf(ch.pic,ch.crop)))
 }catch(e){if(S.sheet===sh){collect();sh.pend=null;sh.busy=false;renderSheet()}
  toast(c.add?"Couldn't save the picture. Check your connection and try again.":"Couldn't save the crop. Check your connection and try again.")}}
// A picture was chosen (camera, photo library, file or paste) for the wish open in the sheet: crop it for the list first
async function pickedPic(file){const sh=S.sheet;if(!sh||sh.kind!=="item"||sh.type!=="wishes"||!file||sh.busy||sh.crop)return;
 try{const pic=await makePic(file);if(S.sheet===sh&&!sh.crop&&!sh.busy)await openCrop(sh,pic.url,pic)}catch(e){toast(e.message||"That picture couldn't be read.")}}

/* ---------- rows ---------- */
function checkBtn(it){const done=!!it.done,w=it.type==="wishes";
 return'<button class="check p-'+esc(it.prio||"normal")+(done?" on":"")+'" data-act="toggle" data-id="'+it.id+'" aria-label="'+(done?(w?"Mark not bought":"Mark not done"):(w?"Mark bought":"Mark done"))+'"><span class="ring">'+(done?I.check:"")+'</span></button>'}
// o.src: say what it is (Plan, Wish) for mixed lists. o.star: show the Focus star. o.inPlan: a step inside its plan. o.price: Wishes tab layout.
function row(it,o={}){
 const done=!!it.done,t=it.type,sub=[];
 if(o.src&&t!=="tasks")sub.push(SRC[t]);
 if(t==="tasks"&&!o.inPlan){const pl=planOfTask(it);sub.push(pl?esc(pl.title):catOf(it))}
 if(t==="plans"){const s=stepsOf(it.id);if(s.length)sub.push(s.filter(x=>x.done).length+" of "+s.length+" steps")}
 if(t==="wishes"&&o.src&&it.price)sub.push("KD "+kd(it.price));
 if(o.hero&&it.due)sub.push("Next");
 if(t==="wishes"&&o.price&&it.due&&!done){const n=daysTo(it.due);sub.push(fmt(it.due)+" · "+(n<0?'<span class="late">'+(-n)+"d late</span>":n===0?"today":n+"d"))}
 // To-do rows carry the star on the right, so their date goes on the second line and the title keeps the width
 if(o.star&&it.due&&!done){const[d,late]=dueText(it.due);sub.push(late?'<span class="late">'+d+'</span>':d)}
 if(it.note&&t!=="plans")sub.push("has a note");
 if(done&&it.doneAt)sub.push((t==="wishes"?"bought ":"done ")+fmt(key(new Date(it.doneAt))));
 let right="",below="";
 const big=t==="wishes"&&o.price&&!o.hero; // a Wishes list row: large picture, price under the date
 if(t==="wishes"&&o.price){
  const u=safeUrl(it.link);
  if(u)right+='<a class="ib sm" href="'+esc(u)+'" target="_blank" rel="noopener" aria-label="Open link">'+I.link+'</a>';
  if(big)below=it.price?'<span class="price">KD '+kd(it.price)+'</span>':done?"":'<span class="addprice">Add price</span>';
  else right+=it.price?'<span class="price">KD '+kd(it.price)+'</span>':done?"":'<button class="addprice" data-act="open" data-id="'+it.id+'">Add price</button>'}
 else if(it.due&&!done&&!o.star){const[d,late]=dueText(it.due);right='<span class="due'+(late?" late":"")+'">'+d+'</span>'}
 if(o.star&&t==="tasks"&&!done)right+='<button class="star'+(it.star?" on":"")+'" data-act="star" data-id="'+it.id+'" aria-pressed="'+!!it.star+'" aria-label="'+(it.star?"Remove from Focus":"Add to Focus")+'">'+I.star+'</button>';
 return'<div class="row'+(big?" wish":"")+(done?" done":"")+(S.sheet&&S.sheet.id===it.id?" sel":"")+'" data-row="'+it.id+'"><div class="row-in">'+checkBtn(it)+
  (big?'<button class="thumb'+(it.pic?"":done?" none":" add")+'" data-act="open" data-id="'+it.id+'" aria-label="'+(it.pic||done?"Open ":"Add a picture to ")+esc(it.title)+'">'+(it.pic?picTag(thumbOf(it.pic,it.crop),"thumb-img",it.pic):done?I.photo:I.camera+'<span>Add</span>')+'</button>':"")+
  '<button class="row-main" data-act="open" data-id="'+it.id+'"><span class="row-title">'+esc(it.title)+'</span>'+(sub.length?'<span class="row-sub">'+sub.join(" · ")+'</span>':"")+below+'</button>'+right+'</div></div>'}
const group=(L,o)=>'<div class="group">'+L.map(x=>row(x,o)).join("")+'</div>';
const secH=(title,right,cls)=>'<div class="sec-h"><h2'+(cls?' class="'+cls+'"':"")+'>'+title+'</h2>'+(right!=null?'<span class="count">'+right+'</span>':"")+'</div>';
const empty=t=>'<div class="empty">'+t+'</div>';
// A row that opens or closes a list (Done this week, Completed, Bought)
function foldRow(k,icon,label,sub,n){const on=!!S["show_"+k];
 return'<button class="fold" data-act="fold" data-k="'+k+'" aria-expanded="'+on+'"><span class="fold-i">'+icon+'</span><span class="fold-t">'+label+(sub?'<span class="row-sub">'+sub+'</span>':"")+'</span><span class="count">'+n+'</span>'+(on?I.up:I.down)+'</button>'}

/* ---------- page pieces ---------- */
function head(title,sub,o={}){
 return'<header class="head">'+(o.back?'<button class="ib" data-act="back" aria-label="Back">'+I.back+'</button>':'<span class="mark">'+MARK+'</span>')+
  '<div class="head-t"><h1>'+title+'</h1>'+(sub?'<div class="head-s">'+sub+'</div>':"")+'</div>'+
  (o.plain?"":'<button class="ib" data-act="search" aria-label="Search">'+I.search+'</button><button class="ib" data-act="settings" aria-label="Settings">'+I.gear+(S.sync&&S.sync!=="synced"?'<i class="sdot s-'+S.sync+'"></i>':"")+'</button>')+'</header>'}
const addBar=(type,label)=>'<button class="addbar" data-act="addOpen" data-type="'+type+'"><span class="addbar-i">'+I.plus+'</span><span>'+label+'</span></button>';

/* ---------- Today ---------- */
function vToday(){
 const open=S.items.filter(x=>SRC[x.type]&&!x.done);
 const starred=x=>x.type==="tasks"&&x.star;
 const focus=open.filter(starred).sort(byPrioAge);
 const dated=open.filter(x=>x.due&&!starred(x)).sort(byDue);
 const over=dated.filter(x=>daysTo(x.due)<0),tod=dated.filter(x=>daysTo(x.due)===0),week=dated.filter(x=>{const n=daysTo(x.due);return n>=1&&n<=7});
 const nToday=open.filter(x=>x.due&&daysTo(x.due)===0).length,nLate=open.filter(x=>x.due&&daysTo(x.due)<0).length;
 let sub=new Date().toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"});
 if(nToday)sub+=" · "+nToday+" due today";if(nLate)sub+=' · <span class="late">'+nLate+" overdue</span>";
 let h=head("Today",sub)+addBar("tasks","Add a task");
 if(over.length)h+='<section class="sec">'+secH("Overdue",over.length,"late")+group(over,{src:true})+'</section>';
 h+='<section class="sec">'+secH('<span class="focus-h">'+I.star+'Focus</span>',focus.length+" of "+NEXT_LIMIT)+
  (focus.length?group(focus,{}):empty("Star up to five tasks in To-do and they wait for you here."))+'</section>';
 if(tod.length)h+='<section class="sec">'+secH("Due today",tod.length)+group(tod,{src:true})+'</section>';
 if(week.length)h+='<section class="sec">'+secH("This week",week.length)+group(week,{src:true})+'</section>';
 const all=openDated().length;
 if(all)h+='<button class="fold" data-act="panel" data-panel="timeline"><span class="fold-t">Full timeline</span><span class="count">'+all+'</span>'+I.right+'</button>';
 else if(!focus.length)h+=empty("Nothing has a date yet. Add a due or target date and it shows up here in order.");
 return h}

// Everything open with a date, grouped. Opens from Today.
const TL_GROUPS=[["Overdue",x=>daysTo(x.due)<0],["Today",x=>daysTo(x.due)===0],["Tomorrow",x=>daysTo(x.due)===1],["Next 7 days",x=>{const n=daysTo(x.due);return n>=2&&n<=7}],["Next 30 days",x=>{const n=daysTo(x.due);return n>7&&n<=30}],["Later",x=>daysTo(x.due)>30]];
function vTimeline(){
 const all=openDated(),soon=all.filter(x=>daysTo(x.due)<=7).length;
 let h=head("Timeline",soon+" in the next 7 days",{back:true});
 if(!all.length)h+=empty("Nothing dated yet. Add a due or target date to tasks, plans or wishes and they appear here in order.");
 TL_GROUPS.forEach(([g,f])=>{const L=all.filter(f);if(L.length)h+='<section class="sec">'+secH(g,L.length,g==="Overdue"?"late":"")+group(L,{src:true})+'</section>'});
 const n=S.items.filter(x=>SRC[x.type]&&!x.done&&!x.due).length;
 if(n)h+='<p class="hint">'+n+' open items have no date, so they don\'t show here. Open one and tap a date to add it.</p>';
 return h}

/* ---------- To-do ---------- */
function vTasks(){
 const t=of("tasks"),openAll=t.filter(x=>!x.done),inF=x=>S.filter==="all"||catOf(x)===S.filter;
 const open=openAll.filter(inF).sort(SORTS[S.sort][1]);
 const focus=open.filter(x=>x.star).sort(byPrioAge),rest=open.filter(x=>!x.star);
 const high=openAll.filter(x=>x.prio==="high").length,ws=weekStart();
 const doneW=t.filter(x=>x.done&&(x.doneAt||0)>=ws&&inF(x)).sort((a,b)=>b.doneAt-a.doneAt),doneAll=t.filter(x=>x.done).length;
 let h=head("To-do",openAll.length+" open"+(high?" · "+high+" high":""))+addBar("tasks","Add a task");
 h+='<div class="filters"><div class="chips" role="group" aria-label="Category">'+[["all","All",openAll.length],...CATS.map(c=>[c,c,openAll.filter(x=>catOf(x)===c).length])].map(([k,l,n])=>
  '<button class="chip" data-act="filter" data-f="'+k+'" aria-pressed="'+(S.filter===k)+'">'+l+' <span>'+n+'</span></button>').join("")+'</div></div>';
 const sortSel='<label class="sort"><span class="sr">Sort by</span><select id="sort" data-change="sort">'+Object.keys(SORTS).map(k=>'<option value="'+k+'"'+(S.sort===k?" selected":"")+'>'+SORTS[k][0]+'</option>').join("")+'</select></label>';
 if(focusCount()<NEXT_LIMIT)S.nextFull=false;
 h+='<section class="sec">'+secH('<span class="focus-h">'+I.star+'Focus</span>',focusCount()+" of "+NEXT_LIMIT)+
  (S.nextFull?'<div class="notice" role="status">Focus is full. Finish or unstar one first.</div>':"")+
  (focus.length?group(focus,{star:true}):empty(focusCount()?"No Focus tasks in "+S.filter+".":"Tap the star on any task to line up your next five."))+'</section>';
 h+='<section class="sec"><div class="sec-h"><h2>Open <span class="count">'+rest.length+'</span></h2>'+sortSel+'</div>'+(rest.length?group(rest,{star:true}):empty(openAll.length?"Nothing else open"+(S.filter==="all"?".":" in "+S.filter+"."):"No open tasks."))+'</section>';
 h+='<section class="sec">'+foldRow("done",I.done,"Done this week","",doneW.length);
 if(S.show_done)h+=(doneW.length?group(doneW,{}):empty("Ticked tasks land here until Saturday night."))+
  (doneAll?'<button class="fold" data-act="panel" data-panel="done"><span class="fold-t">All completed</span><span class="count">'+doneAll+'</span>'+I.right+'</button>':"");
 return h+'</section>'}
function vDone(){
 const L=of("tasks").filter(x=>x.done).sort((a,b)=>(b.doneAt||0)-(a.doneAt||0));
 return head("Completed",L.length+" tasks",{back:true})+(L.length?group(L.slice(0,300),{})+(L.length>300?'<p class="hint">Showing the latest 300. Search finds the rest.</p>':""):empty("Nothing completed yet."))}

/* ---------- Plans ---------- */
function planCard(p){
 const s=stepsOf(p.id),nd=s.filter(x=>x.done).length,open=S.openPlan===p.id,next=s.find(x=>!x.done);
 let d="No date";if(p.due){const n=daysTo(p.due);d=fmt(p.due)+" · "+(n<0?'<span class="late">'+(-n)+"d late</span>":n===0?"today":n+"d")}
 const line=s.length?nd+" of "+s.length+" steps"+(next&&!open?" · next: "+esc(next.title):""):"No steps yet"+(p.note?" · has notes":"");
 let h='<div class="plan'+(open?" open":"")+(S.sheet&&S.sheet.id===p.id?" sel":"")+'"><button class="plan-h" data-act="planToggle" data-id="'+p.id+'" aria-expanded="'+open+'">'+
  '<span class="plan-top"><span class="plan-n"><i class="pdot p-'+esc(p.prio||"normal")+'"></i>'+esc(p.title)+'</span><span class="plan-d">'+d+'</span></span>'+
  (s.length?'<span class="bar"><i style="width:'+Math.round(nd/s.length*100)+'%"></i></span>':"")+
  '<span class="plan-s"><span>'+line+'</span>'+(open?I.up:I.down)+'</span></button>';
 if(open){h+='<div class="plan-b">'+(p.note?'<p class="plan-note">'+esc(p.note)+'</p>':"")+
  s.map(x=>row(x,{inPlan:true})).join("")+
  '<button class="step-add" data-act="addOpen" data-type="tasks" data-plan="'+p.id+'">'+I.plus+'<span>Add step</span></button>'+
  '<div class="plan-a"><button class="btn ghost" data-act="open" data-id="'+p.id+'">Edit plan</button><button class="btn ghost" data-act="toggle" data-id="'+p.id+'">Mark completed</button></div></div>'}
 return h+'</div>'}
function vPlans(){
 const p=of("plans"),open=p.filter(x=>!x.done).sort(byDue),done=p.filter(x=>x.done).sort((a,b)=>(b.doneAt||0)-(a.doneAt||0));
 const nx=open.filter(x=>x.due&&daysTo(x.due)>=0)[0];
 let h=head("Plans",open.length+" active"+(nx?" · next target in "+daysTo(nx.due)+" days":""))+addBar("plans","Add a plan");
 h+=open.length?'<div class="plans">'+open.map(planCard).join("")+'</div>':empty("Bigger things with a target date: a trip, a purchase, a project. Break each one into steps.");
 if(done.length){h+='<section class="sec">'+foldRow("plansDone",I.done,"Completed","",done.length);if(S.show_plansDone)h+=group(done,{});h+='</section>'}
 return h}

/* ---------- Wishes ---------- */
function vWishes(){
 const w=of("wishes"),open=w.filter(x=>!x.done),got=w.filter(x=>x.done).sort((a,b)=>(b.doneAt||0)-(a.doneAt||0));
 const sum=L=>L.reduce((s,x)=>s+(parseFloat(x.price)||0),0);
 const dated=open.filter(x=>x.due).sort(byDue),some=open.filter(x=>!x.due).sort(byPrio);
 const noPrice=open.filter(x=>!parseFloat(x.price)).length,yr=new Date().getFullYear();
 const soon=dated.filter(x=>daysTo(x.due)<=30),gotY=got.filter(x=>x.doneAt&&new Date(x.doneAt).getFullYear()===yr);
 let h=head("Wishes",open.length+" items"+(noPrice?" · "+noPrice+" without a price":""))+addBar("wishes","Add a wish");
 // The next wish (earliest target date; with no dates, the top priority) leads the page with its picture
 const hero=dated[0]||some[0];
 if(hero){(hero.due?dated:some).shift();
  h+='<div class="group hero"><button class="hero-pic'+(hero.pic?" has":"")+'" data-act="open" data-id="'+hero.id+'" aria-label="Open '+esc(hero.title)+'"'+(hero.pic?' style="aspect-ratio:'+boxShape(picShape.get(hero.pic))+'"':"")+'>'+
   (hero.pic?picTag(hero.pic,"hero-img"):'<span class="hero-none">'+I.camera+'<span>Add a picture</span></span>')+'</button>'+row(hero,{price:true,hero:true})+'</div>'}
 if(open.length)h+='<div class="tiles"><div class="tile"><span>Total priced</span><b>KD '+kd(sum(open))+'</b></div><div class="tile"><span>Due in 30 days</span><b>KD '+kd(sum(soon))+'</b></div></div>';
 else h+=empty("Nothing on the list yet.");
 if(dated.length)h+='<section class="sec">'+secH("With a target date",dated.length)+group(dated,{price:true})+'</section>';
 if(some.length)h+='<section class="sec">'+secH("Someday",some.length)+group(some,{price:true})+'</section>';
 if(got.length){h+='<section class="sec">'+foldRow("bought",I.bag,"Bought","KD "+kd(sum(gotY))+" this year",got.length);if(S.show_bought)h+=group(got,{price:true});h+='</section>'}
 return h}

/* ---------- search, import ---------- */
function vSearch(){
 const q=S.q.trim().toLowerCase();
 let h=head("Search","",{back:true,plain:true})+'<div class="searchbox">'+I.search+'<input type="search" id="q-search" placeholder="Tasks, plans and wishes" autocomplete="off" enterkeyhint="search" value="'+esc(S.q)+'"></div>';
 if(!q)return h+'<p class="hint">Searches titles and notes, including completed items.</p>';
 const L=S.items.filter(x=>SRC[x.type]&&((x.title||"")+" "+(x.note||"")).toLowerCase().includes(q)).sort((a,b)=>(!!a.done-!!b.done)||byPrio(a,b));
 return h+(L.length?'<section class="sec">'+secH("Results",L.length)+group(L.slice(0,200),{src:true})+'</section>':empty("Nothing matches."))}
function vImport(){
 return head("Import","Bring data in",{back:true,plain:true})+
 '<section class="card"><p class="hint">Paste either a Daily Compass backup (from "Export backup") or the old task list: a JSON array of {text, area, priority, done, pinned, created}. Imported items are added to what you already have.</p>'+
 '<div class="field"><label for="imp-json">JSON</label><textarea id="imp-json" rows="8" placeholder="[ … ] or { &quot;items&quot;: [ … ] }"></textarea></div>'+
 (S.importMsg?'<div class="notice">'+esc(S.importMsg)+'</div>':"")+
 '<div class="actions"><button class="btn ghost" data-act="back">Cancel</button><button class="btn" data-act="importRun">Import</button></div></section>'}
// Supabase can't be reached at start: nothing is kept on this device, so there is nothing to show.
function vOffline(){
 return BRAND+'<header class="head"><div class="head-t"><div class="head-s">Daily Compass</div><h1>Can’t reach your data</h1></div></header>'+
 '<section class="card"><p class="muted" style="margin:0">Check your connection and try again. Nothing is kept on this device.</p>'+
 '<div class="actions"><button class="btn" data-act="reload">Try again</button></div></section>'}

/* ---------- render ---------- */
const $=id=>document.getElementById(id);
function render(){
 if(!S.started)return; // still on the sign-in screen
 const app=$("app");
 const keep={};app.querySelectorAll("input[id],textarea[id]").forEach(el=>keep[el.id]=el.value);
 const act=document.activeElement&&app.contains(document.activeElement)&&document.activeElement.id;
 let caret=null;try{if(act)caret=[document.activeElement.selectionStart,document.activeElement.selectionEnd]}catch(e){}
 document.body.classList.toggle("bare",S.mode==="offline");
 if(S.mode==="offline"){app.innerHTML=vOffline();$("tabs").innerHTML="";return}
 let h="";
 if(S.sync==="offline")h+='<div class="notice">Offline. Keep the app open: changes not sent yet go to Supabase when you\'re back online.</div>';
 if(S.sync==="error")h+='<button class="notice notice-btn" data-act="retry">Couldn\'t sync just now. Tap to try again.</button>';
 if(S.err)h+='<div class="notice">'+esc(S.err)+'</div>';
 if(!S.loaded)h+='<div class="boot">'+BRAND+'<p class="muted">Loading your board…</p></div>'; // same markup as the first paint in index.html
 else h+=(({timeline:vTimeline,done:vDone,search:vSearch,import:vImport})[S.panel]||({today:vToday,tasks:vTasks,plans:vPlans,wishes:vWishes})[S.tab])();
 app.innerHTML=h;
 if(!S.fresh)for(const id in keep){const el=$(id);if(el)el.value=keep[id]}
 S.fresh=false;
 if(act){const el=$(act);if(el){el.focus();try{if(caret&&caret[0]!=null)el.setSelectionRange(caret[0],caret[1])}catch(e){}}} // keep the cursor where it was (search box)
 $("tabs").innerHTML=BRAND+TABS.map(([k,l,d])=>'<button class="tab" data-act="tab" data-tab="'+k+'"'+(S.tab===k?' aria-current="page"':"")+'>'+svg(d)+l+'</button>').join("");
 showPics();
 // The item open in the sheet was deleted on another device: close the sheet.
 if(S.sheet&&S.sheet.id&&!item(S.sheet.id)){S.sheet=null;renderSheet()}
 else if(S.loaded&&!S.sheetDrawn)renderSheet();
}

/* ---------- the sheet: add, edit, settings ---------- */
// One sheet for everything. On a phone it slides up from the bottom; on a wide screen it is the right-hand pane.
// Editing saves as you type (no Save button); adding saves on Add.
const seg=(name,opts,val,label)=>'<div class="seg" role="group" aria-label="'+label+'">'+opts.map(([k,l])=>'<button type="button" data-act="seg" data-name="'+name+'" data-val="'+k+'" aria-pressed="'+(val===k)+'">'+l+'</button>').join("")+'</div>';
function sheetItem(sh){
 const v=sh.v,t=sh.type,edit=sh.mode==="edit",it=edit?item(sh.id):null,done=!!(it&&it.done);
 const d0=today(),d1=key(addDays(new Date(),1)),d7=key(addDays(new Date(),7));
 let h='<div class="sheet-h"><h2>'+(edit?({tasks:"Task",plans:"Plan",wishes:"Wish"})[t]:"New "+NOUN[t])+'</h2><button class="ib" data-act="sheetClose" aria-label="Close">'+I.x+'</button></div><div class="sheet-b">';
 if(t==="wishes"){const has=sh.pend||v.pic;
  // Paste button: reads a picture copied from a website or another app (the phone asks to allow the paste)
  const paste=navigator.clipboard&&navigator.clipboard.read?'<button type="button" class="btn ghost sm" data-act="picPaste">Paste</button>':"";
  h+='<div class="picbox">'+(has?(sh.pend?'<img class="pic" src="'+sh.pend.url+'" alt="">':picTag(v.pic,"pic"))+
    '<div class="pic-a">'+(sh.busy?'<span class="hint" role="status">Saving picture…</span>':'<button type="button" class="btn soft sm" data-act="picCrop">'+I.crop+'Crop</button><label class="btn ghost sm" for="f-pic">Replace</label>'+paste+'<button type="button" class="btn ghost sm" data-act="picRemove">Remove</button>')+'</div><p class="hint">Crop changes the list picture only. The full picture is kept.</p>'
   :'<label class="pic-add" for="f-pic">'+I.camera+'<span>Add a picture</span></label>'+(paste?'<div class="pic-a">'+paste.replace(">Paste<",">Paste a copied picture<")+'</div>':""))+
   '<input type="file" class="sr" id="f-pic" accept="image/*" data-change="pic"'+(sh.busy?" disabled":"")+'></div>'}
 h+='<div class="field"><label for="f-title">Title</label><input type="text" id="f-title" autocomplete="off" enterkeyhint="'+(edit?"done":"send")+'" placeholder="'+({tasks:"What needs doing?",plans:"e.g. Classic Porsche import",wishes:"e.g. Outdoor jacket"})[t]+'" value="'+esc(v.title)+'"></div>';
 if(t==="tasks"){
  const plans=of("plans").filter(p=>!p.done||p.id===v.planId).sort(byDue);
  h+='<div class="field"><label>Category</label>'+seg("cat",CATS.map(c=>[c,c]),v.cat,"Category")+'</div>';
  if(plans.length)h+='<div class="field"><label for="f-plan">Step of plan</label><select id="f-plan" data-change="sheet"><option value="">None</option>'+plans.map(p=>'<option value="'+p.id+'"'+(v.planId===p.id?" selected":"")+'>'+esc(p.title)+'</option>').join("")+'</select></div>'}
 h+='<div class="field"><label>Priority</label>'+seg("prio",PRIO,v.prio,"Priority")+'</div>';
 h+='<div class="field"><label for="f-due">'+(t==="tasks"?"Due":"Target date")+'</label><div class="dates">'+
  [[d0,"Today"],[d1,"Tomorrow"],[d7,"Next week"]].map(([k,l])=>'<button type="button" class="chip" data-act="date" data-d="'+k+'" aria-pressed="'+(v.due===k)+'">'+l+'</button>').join("")+
  '<input type="date" id="f-due" data-change="sheet" value="'+esc(v.due||"")+'">'+(v.due?'<button type="button" class="linkbtn" data-act="date" data-d="">Clear</button>':"")+'</div></div>';
 if(t==="wishes")h+='<div class="frow"><div class="field"><label for="f-price">Price (KD)</label><input type="number" inputmode="decimal" step="0.001" id="f-price" value="'+esc(v.price??"")+'"></div><div class="field"><label for="f-link">Link</label><input type="url" id="f-link" placeholder="https://" value="'+esc(v.link||"")+'"></div></div>';
 h+='<div class="field"><label for="f-note">'+(t==="plans"?"Notes":"Details")+'</label><textarea id="f-note" class="grow">'+esc(v.note||"")+'</textarea></div>';
 if(t==="tasks"&&!done)h+='<button type="button" class="chip focus-chip" data-act="sheetStar" aria-pressed="'+!!v.star+'">'+I.star+(v.star?"In Focus":"Add to Focus")+'</button>'+(sh.full?'<div class="notice" role="status">Focus is full. Finish or unstar one first.</div>':"");
 h+='</div><div class="sheet-f">';
 if(edit)h+='<button class="btn danger" data-act="sheetDel">Delete</button><span class="grow1"></span><button class="btn ghost" data-act="sheetToggle">'+(done?"Reopen":t==="wishes"?"Mark bought":"Mark done")+'</button><button class="btn" data-act="sheetClose">Done</button>';
 else h+='<span class="grow1"></span><button class="btn ghost" data-act="sheetClose">Cancel</button><button class="btn" data-act="sheetAdd">Add</button>';
 return h+'</div>'}
const SYNC_LABEL={synced:"Synced",syncing:"Syncing…",offline:"Offline",error:"Sync error"};
function sheetSettings(){
 const st=S.sync||"syncing";
 return'<div class="sheet-h"><h2>Settings</h2><button class="ib" data-act="sheetClose" aria-label="Close">'+I.x+'</button></div><div class="sheet-b">'+
  '<div class="set"><span class="set-l"><span class="sync-dot s-'+st+'"></span>'+SYNC_LABEL[st]+'</span><button class="linkbtn" data-act="retry">Sync now</button></div>'+
  '<div class="field"><label>Appearance</label>'+seg("theme",[["auto","Auto"],["light","Light"],["dark","Dark"]],S.theme,"Appearance")+'</div>'+
  '<div class="menu"><button data-act="export">Export backup'+I.right+'</button><button data-act="import">Import'+I.right+'</button><button data-act="devices">Devices'+I.right+'</button><button class="danger" data-act="signout">Sign out this device'+I.right+'</button></div>'+
  '<p class="hint">Compass '+VERSION+'</p></div>'}
function renderSheet(){
 const el=$("sheet");if(!el)return;S.sheetDrawn=true;
 const sh=S.sheet;
 document.body.classList.toggle("sheet-open",!!sh);
 if(!sh){el.className="sheet-wrap";el.innerHTML='<div class="pane-empty">'+MARK+'<p>Select a task, plan or wish to see it here.</p></div>';return}
 const a=document.activeElement,fid=a&&el.contains(a)&&a.id;let caret=null;try{if(fid)caret=[a.selectionStart,a.selectionEnd]}catch(e){}
 el.className="sheet-wrap on";
 el.innerHTML='<div class="scrim" data-act="'+(sh.crop?"cropCancel":"sheetClose")+'"></div><div class="sheet" role="dialog" aria-modal="'+!isWide()+'" aria-label="'+(sh.kind==="settings"?"Settings":"Item")+'">'+(sh.kind==="settings"?sheetSettings():sh.crop?sheetCrop(sh):sheetItem(sh))+'</div>';
 el.querySelectorAll("textarea.grow").forEach(grow);showPics();drawCrop();
 if(fid){const f=$(fid);if(f&&!f.disabled){f.focus();try{if(caret&&caret[0]!=null)f.setSelectionRange(caret[0],caret[1])}catch(e){}}}} // redrawing the sheet keeps the cursor
// Read the sheet's boxes into its working copy
function collect(){const sh=S.sheet;if(!sh||sh.kind!=="item")return;
 const g=id=>{const e=$(id);return e?e.value:null};
 const set=(k,id,trim)=>{const x=g(id);if(x!=null)sh.v[k]=trim?x.trim():x};
 set("title","f-title");set("due","f-due");set("price","f-price",true);set("link","f-link",true);set("note","f-note");
 const p=g("f-plan");if(p!=null)sh.v.planId=p||null}
// Save an edit. Only the boxes changed in this sheet are written, so a change made to the same item on another
// device meanwhile (say its priority) is not overwritten by what this sheet showed when it opened.
function saveSheet(){const sh=S.sheet;clearTimeout(S.saveT);S.saveT=null;if(!sh||sh.kind!=="item"||sh.mode!=="edit")return;
 const it=item(sh.id);if(!it)return;collect();const v=sh.v,o=sh.o,t=sh.type,ch={};
 const same=(a,b)=>(a??"")===(b??"")||(!a&&!b);
 if(!same(v.title,o.title))ch.title=v.title.trim()||it.title;
 for(const k of["note","prio","due"])if(!same(v[k],o[k]))ch[k]=v[k]||"";
 if(t==="tasks"){if(!same(v.cat,o.cat))ch.cat=v.cat;if(!same(v.star,o.star))ch.star=!!v.star&&!it.done;
  if(!same(v.planId,o.planId))ch.planId=v.planId&&item(v.planId)?v.planId:null}
 if(t==="wishes")for(const k of["price","link","pic","crop"])if(!same(v[k],o[k]))ch[k]=v[k];
 sh.o={...v};
 if(Object.keys(ch).some(k=>!same(ch[k],it[k])))patch(sh.id,ch)}
const saveSoon=()=>{clearTimeout(S.saveT);S.saveT=setTimeout(saveSheet,700)};
function flushSheet(){if(S.saveT)saveSheet()}
function openSheet(sh){flushSheet();S.sheet=sh;S.fresh=false;renderSheet();render()}
function closeSheet(){if(!S.sheet)return;saveSheet();S.sheet=null;renderSheet();render()}
const blankV=(type,o={})=>({title:"",cat:o.cat||"Personal",planId:o.planId||null,prio:"normal",due:"",price:"",link:"",note:"",star:false,pic:"",crop:""});
const itemV=it=>({title:it.title||"",cat:catOf(it),planId:it.planId||null,prio:PRANK[it.prio]?it.prio:"normal",due:it.due||"",price:it.price??"",link:it.link||"",note:it.note||"",star:!!it.star,pic:it.pic||"",crop:it.crop||""});
// Details box grows with the text instead of scrolling inside it
function grow(el){el.style.height="auto";el.style.height=Math.max(el.scrollHeight+2,88)+"px"}

/* ---------- toast with Undo ---------- */
// `expire` runs once the Undo can no longer be used (time up, or another toast took its place): the moment to
// really remove what was only set aside, such as a deleted wish's picture.
function endToast(){clearTimeout(S.toastT);S.undo=null;const f=S.expire;S.expire=null;const el=$("toast");if(el)el.innerHTML="";if(f)f()}
function toast(msg,undo,expire){endToast();S.undo=undo||null;S.expire=expire||null;
 const el=$("toast");if(!el)return;
 el.innerHTML='<div class="toast" role="status"><span>'+esc(msg)+'</span>'+(undo?'<button data-act="undo">Undo</button>':"")+'</div>';
 S.toastT=setTimeout(endToast,undo?5000:2500)}
const restore=prev=>()=>prev.forEach(p=>put("items",p.id,bare(p)));
// Tick or untick. Ticking the last open step of a plan completes the plan too.
function toggleDone(id){const it=item(id);if(!it)return;const prev=[{...it}];
 if(it.done){patch(id,{done:false,doneAt:null});toast((it.type==="wishes"?"Back on the list":"Reopened"),restore(prev));return}
 patch(id,{done:true,doneAt:Date.now(),star:false});
 let msg=it.type==="wishes"?"Marked bought":it.type==="plans"?"Plan completed":"Done";
 const pl=it.type==="tasks"&&planOfTask(it);
 if(pl&&!pl.done&&stepsOf(pl.id).every(x=>x.done)){prev.push({...pl});patch(pl.id,{done:true,doneAt:Date.now()});msg="Last step done. Plan completed"}
 toast(msg,restore(prev))}
function setStar(id,on){
 if(on&&focusCount()>=NEXT_LIMIT)return false;
 patch(id,{star:on});return true}

/* ---------- actions ---------- */
const val=id=>{const el=$(id);return el?el.value.trim():""};
function go(tab){flushSheet();S.fresh=true;S.tab=tab;S.panel=null;ls.set("dc-tab",tab);if(!isWide())S.sheet=null;renderSheet();render();window.scrollTo(0,0)}
async function act(a,d){
 S.err="";
 switch(a){
 case"tab":go(d.tab);break;
 case"panel":S.fresh=true;S.panel=d.panel;render();window.scrollTo(0,0);break;
 case"back":S.fresh=true;S.panel=null;S.q="";S.importMsg="";render();window.scrollTo(0,0);break;
 case"search":S.fresh=true;S.panel="search";render();window.scrollTo(0,0);{const el=$("q-search");if(el)el.focus()}break;
 case"filter":S.filter=d.f;ls.set("dc-filter",d.f);render();break;
 case"fold":S["show_"+d.k]=!S["show_"+d.k];render();break;
 case"planToggle":S.openPlan=S.openPlan===d.id?null:d.id;render();break;
 case"open":{const it=item(d.id);if(!it||!SRC[it.type])return;
  if(S.sheet&&S.sheet.id===it.id&&isWide()){closeSheet();return}
  openSheet({kind:"item",mode:"edit",type:it.type,id:it.id,v:itemV(it),o:itemV(it)});break}
 case"addOpen":{const pl=d.plan&&item(d.plan);
  openSheet({kind:"item",mode:"add",type:d.type,v:blankV(d.type,{cat:S.filter!=="all"?S.filter:S.addCat,planId:pl?pl.id:null})});
  const el=$("f-title");if(el)el.focus();break}
 case"settings":openSheet({kind:"settings"});break;
 case"sheetClose":closeSheet();break;
 case"seg":{if(d.name==="theme"){S.theme=d.val;ls.set("dc-theme",d.val==="auto"?null:d.val);applyTheme();renderSheet();return}
  const sh=S.sheet;if(!sh||sh.kind!=="item")return;collect();sh.v[d.name]=d.val;if(d.name==="cat")S.addCat=d.val;renderSheet();saveSheet();break}
 case"date":{const sh=S.sheet;if(!sh||sh.kind!=="item")return;collect();sh.v.due=sh.v.due===d.d?"":d.d;renderSheet();saveSheet();break}
 case"sheetStar":{const sh=S.sheet;if(!sh||sh.kind!=="item")return;collect();
  if(!sh.v.star&&focusCount()>=NEXT_LIMIT){sh.full=true;renderSheet();return}
  sh.full=false;sh.v.star=!sh.v.star;renderSheet();saveSheet();break}
 case"picPaste":{const sh=S.sheet;if(!sh||sh.kind!=="item"||sh.type!=="wishes"||sh.busy)return;
  try{const items=await navigator.clipboard.read();
   for(const it of items){const ty=it.types.find(x=>/^image\//.test(x));
    if(ty){const b=await it.getType(ty);pickedPic(new File([b],"pasted",{type:ty}));return}}
   toast("There is no picture on the clipboard. Copy the picture itself, then tap Paste.")
  }catch(e){toast("Couldn't read the clipboard. Copy the picture again, then tap Paste.")}break}
 case"picRemove":{const sh=S.sheet;if(!sh||sh.kind!=="item"||sh.busy)return;collect();
  if(sh.mode==="add"){sh.pend=null;renderSheet();return}
  saveSheet();const it=item(sh.id),id=sh.id,old={pic:sh.v.pic,crop:sh.v.crop};if(!it||!old.pic)return;
  sh.v.pic=sh.v.crop="";renderSheet();saveSheet();
  toast("Picture removed",()=>{if(!item(id))return;patch(id,old);if(S.sheet&&S.sheet.id===id){collect();Object.assign(S.sheet.v,old);Object.assign(S.sheet.o,old);renderSheet()}},()=>{const x=item(id);if(!x||x.pic!==old.pic)dropPics(filesOf(old))});break}
 case"picCrop":{const sh=S.sheet;if(!sh||sh.kind!=="item"||sh.busy||sh.crop)return;
  if(sh.pend){await openCrop(sh,sh.pend.url,null,sh.pend.crop);break}
  const p=sh.v.pic;if(!p)return;if(!pics.has(p))await loadPic(p);
  const u=pics.get(p);if(!u||u==="x"){pics.delete(p);toast("Couldn't load the picture. Check your connection and try again.");return}
  try{await openCrop(sh,u,null,sh.v.crop)}catch(e){toast(e.message)}break}
 case"cropCancel":{const sh=S.sheet;if(!sh||!sh.crop||sh.busy)return;sh.crop=null;renderSheet();break}
 case"cropFill":case"cropWhole":{const c=S.sheet&&S.sheet.crop;if(!c)return;c.z=a==="cropFill"?1:minZoom(c);c.cx=c.cy=.5;fixCrop(c);drawCrop();break}
 case"cropUse":await useCrop();break
 case"sheetAdd":{const sh=S.sheet;if(!sh||sh.mode!=="add")return;collect();const v=sh.v,t=sh.type,title=v.title.trim();
  if(!title){const el=$("f-title");if(el)el.focus();return}
  const n={type:t,title,createdAt:Date.now(),done:false,prio:v.prio,due:v.due||"",note:v.note||""};
  if(t==="tasks"){n.cat=v.cat;n.star=!!v.star;if(v.planId&&item(v.planId))n.planId=v.planId;S.addCat=v.cat}
  if(t==="wishes"){n.price=v.price;n.link=v.link}
  if(n.planId)S.openPlan=n.planId;
  const id=uid(),pend=t==="wishes"?sh.pend:null;
  S.sheet=null;renderSheet();await put("items",id,n);toast("Added");
  if(pend){try{const path=await uploadPic(id,pend);if(item(id))patch(id,{pic:path,crop:pend.crop});else dropPics(filesOf({pic:path,crop:pend.crop}))}
   catch(e){toast("Added, but the picture couldn't be saved. Open the wish and add it again.")}}
  break}
 case"sheetToggle":{const sh=S.sheet;if(!sh||!sh.id)return;saveSheet();const id=sh.id;S.sheet=null;renderSheet();toggleDone(id);break}
 case"sheetDel":{const sh=S.sheet;if(!sh||!sh.id)return;clearTimeout(S.saveT);S.saveT=null;const it=item(sh.id);S.sheet=null;renderSheet();if(!it){render();return}
  const prev=[{...it}];await del("items",it.id);toast("Deleted",restore(prev),it.pic?()=>dropPics(filesOf(it)):null);break}
 case"toggle":{if(S.sheet&&S.sheet.id===d.id){saveSheet();S.sheet=null;renderSheet()}toggleDone(d.id);break}
 case"star":{const it=item(d.id);if(!it)return;
  if(!setStar(d.id,!it.star)){S.nextFull=true;render();clearTimeout(S.nextTimer);S.nextTimer=setTimeout(()=>{S.nextFull=false;render()},4000);return}
  S.nextFull=false;if(S.sheet&&S.sheet.id===d.id){S.sheet.v.star=S.sheet.o.star=!it.star;renderSheet()}break}
 case"undo":{const u=S.undo;S.expire=null;endToast();if(u)u();break}
 case"retry":sync();break;
 case"import":S.sheet=null;renderSheet();S.fresh=true;S.panel="import";S.importMsg="";render();window.scrollTo(0,0);break;
 case"importRun":{try{const docs=importToDocs(val("imp-json"),S,uid);
   if(!docs.length)throw new Error("Nothing to import was found in that text.");
   putMany(docs);S.fresh=true;S.panel=null;S.err="";render();toast("Imported "+docs.length+" items");
  }catch(e){S.importMsg=e.message;render()}break}
 case"export":{const blob=new Blob([backupJSON(S)],{type:"application/json"}),a=document.createElement("a");
  a.href=URL.createObjectURL(blob);a.download="daily-compass-backup-"+today()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);break}
 case"devices":closeSheet();window.MeshariAuth.openDevices();break;
 case"reload":location.reload();break;
 case"signout":{flushSheet();const n=outbox.length;
  if(!confirm(n?n+" change(s) haven't reached Supabase yet and will be lost. Sign out this device anyway?":"Sign out this device? You'll need your email and password here next time."))return;
  outbox=[];await window.MeshariAuth.signOut();break}
 }
}
let swallow=0; // a swipe just ended: ignore the click that follows it
document.addEventListener("click",e=>{const b=e.target.closest("[data-act]");if(!b||b.disabled)return;e.preventDefault();if(Date.now()<swallow)return;act(b.dataset.act,b.dataset)});
document.addEventListener("change",e=>{const k=e.target.dataset&&e.target.dataset.change;
 if(k==="sort"){S.sort=e.target.value;ls.set("dc-sort",S.sort);render()}
 else if(k==="sheet"){collect();if(e.target.id==="f-due")renderSheet();saveSheet()}
 else if(k==="pic"){const f=e.target.files&&e.target.files[0];e.target.value="";pickedPic(f)}});
// Pasting a picture while a wish is open adds it
document.addEventListener("paste",e=>{const sh=S.sheet;if(!sh||sh.kind!=="item"||sh.type!=="wishes")return;
 const f=[...(e.clipboardData&&e.clipboardData.files||[])].find(x=>/^image\//.test(x.type));if(f){e.preventDefault();pickedPic(f)}});
document.addEventListener("input",e=>{const el=e.target;
 if(el.id==="crop-zoom"){const c=S.sheet&&S.sheet.crop,f=document.querySelector(".crop-frame");if(c&&f)moveCrop(c,f.offsetWidth,0,0,zoomOf(c,+el.value)/c.z);return}
 if(el.matches("textarea.grow"))grow(el);
 if(el.id==="q-search"){S.q=el.value;render();return}
 if(S.sheet&&S.sheet.kind==="item"&&el.closest("#sheet")){collect();if(S.sheet.mode==="edit")saveSoon()}});
document.addEventListener("keydown",e=>{
 if(e.target.id==="crop-stage"&&/^Arrow/.test(e.key)){const c=S.sheet&&S.sheet.crop,k=e.key;e.preventDefault();
  if(c)moveCrop(c,e.target.querySelector(".crop-frame").offsetWidth,k==="ArrowLeft"?-10:k==="ArrowRight"?10:0,k==="ArrowUp"?-10:k==="ArrowDown"?10:0);return}
 if(e.key==="Escape"){if(S.sheet&&S.sheet.crop)act("cropCancel",{});else if(S.sheet)closeSheet();else if(S.panel)act("back",{});return}
 if(e.key!=="Enter"||e.shiftKey||e.isComposing)return;
 if(e.target.id==="f-title"){e.preventDefault();if(S.sheet&&S.sheet.mode==="add")act("sheetAdd",{});else{saveSheet();e.target.blur()}}});
// Crop: one finger (or the mouse) moves the picture, two fingers zoom, the mouse wheel zooms
{const pts=new Map(),stage=e=>e.target.closest&&e.target.closest("#crop-stage");
 const mid=st=>{const r=st.getBoundingClientRect(),p=[...pts.values()],n=p.length;
  return{x:p.reduce((s,q)=>s+q.x,0)/n-r.left-r.width/2,y:p.reduce((s,q)=>s+q.y,0)/n-r.top-r.height/2,d:n>1?Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y):0}};
 document.addEventListener("pointerdown",e=>{const st=stage(e);if(!st){pts.clear();return}
  if(e.isPrimary)pts.clear();if(pts.size>1)return;try{st.setPointerCapture(e.pointerId)}catch(x){}pts.set(e.pointerId,{x:e.clientX,y:e.clientY})});
 document.addEventListener("pointermove",e=>{if(!pts.has(e.pointerId))return;const st=$("crop-stage"),c=S.sheet&&S.sheet.crop;if(!st||!c){pts.clear();return}
  const a=mid(st);pts.set(e.pointerId,{x:e.clientX,y:e.clientY});const b=mid(st);
  moveCrop(c,st.querySelector(".crop-frame").offsetWidth,b.x-a.x,b.y-a.y,a.d&&b.d?b.d/a.d:1,a.x,a.y)});
 for(const n of["pointerup","pointercancel"])document.addEventListener(n,e=>pts.delete(e.pointerId));
 document.addEventListener("wheel",e=>{const st=stage(e),c=S.sheet&&S.sheet.crop;if(!st||!c)return;e.preventDefault();
  const r=st.getBoundingClientRect();moveCrop(c,st.querySelector(".crop-frame").offsetWidth,0,0,Math.exp(-e.deltaY/400),e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2)},{passive:false});
 window.addEventListener("resize",()=>{const f=document.querySelector(".crop-frame");if(f&&f.offsetWidth!==frameSize())renderSheet();else drawCrop()})}
// Swipe a row: right ticks it, left moves its date to tomorrow. Both can be undone.
{let sw=null;const TH=88;
 document.addEventListener("touchstart",e=>{const r=e.target.closest("[data-row]");sw=null;
  if(!r||e.touches.length!==1||e.target.closest("a,input,select,textarea"))return;
  const t=e.touches[0];sw={r,x:t.clientX,y:t.clientY,dx:0,on:false}},{passive:true});
 document.addEventListener("touchmove",e=>{if(!sw)return;const t=e.touches[0],dx=t.clientX-sw.x,dy=t.clientY-sw.y;
  if(!sw.on){if(Math.abs(dy)>10&&Math.abs(dy)>Math.abs(dx)){sw=null;return}if(Math.abs(dx)<12||Math.abs(dx)<Math.abs(dy)*1.5)return;sw.on=true;sw.r.classList.add("swiping")}
  const it=item(sw.r.dataset.row);sw.dx=!it||(dx<0&&it.done)?0:Math.max(-140,Math.min(140,dx));
  sw.r.style.setProperty("--dx",sw.dx+"px");sw.r.dataset.sw=sw.dx>0?(Math.abs(sw.dx)>=TH?"r1":"r"):sw.dx<0?(Math.abs(sw.dx)>=TH?"l1":"l"):""},{passive:true});
 const end=()=>{if(!sw)return;const{r,dx,on}=sw;sw=null;if(!on)return;
  r.classList.remove("swiping");r.style.removeProperty("--dx");delete r.dataset.sw;swallow=Date.now()+400;
  const id=r.dataset.row,it=item(id);if(!it)return;
  if(dx>=TH){if(S.sheet&&S.sheet.id===id){saveSheet();S.sheet=null;renderSheet()}toggleDone(id)}
  else if(dx<=-TH&&!it.done){const prev=[{...it}];patch(id,{due:key(addDays(new Date(),1))});toast("Moved to tomorrow",restore(prev))}};
 document.addEventListener("touchend",end);document.addEventListener("touchcancel",end)}
// Keep the sheet above the on-screen keyboard (iPhone): size it to the visible part of the screen.
function fitViewport(){const v=window.visualViewport;if(!v)return;const r=document.documentElement.style;r.setProperty("--vvh",v.height+"px");r.setProperty("--vvt",v.offsetTop+"px")}
if(window.visualViewport){window.visualViewport.addEventListener("resize",fitViewport);window.visualViewport.addEventListener("scroll",fitViewport);fitViewport()}
wideMQ.addEventListener("change",()=>{if(S.started){renderSheet();render()}});
// roll over at midnight if the page stays open
let day=today();setInterval(()=>{if(today()!==day){day=today();render()}},60000);
function mount(){for(const id of["sheet","toast"])if(!$(id)){const el=document.createElement("div");el.id=id;document.body.appendChild(el)}}
export function startApp(opts){sb=opts.supabase;userId=opts.userId;S.started=true;mount();document.body.classList.add("signed-in");render();init()}
export function showOffline(){S.started=true;S.mode="offline";render()}
