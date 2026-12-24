/* Shared by both pages: reading a link into a brand, the API, the six styles. Plain JS, no build step. */
(function(){
"use strict";
const E=window.AFEngine;
const STYLES=[
  {id:'2d',label:'2D motion'},{id:'3d',label:'3D motion'},{id:'cartoon',label:'3D cartoon',ai:true},
  {id:'clay',label:'Clay',ai:true},{id:'anime',label:'Anime',ai:true},{id:'real',label:'Realistic',ai:true}];
/* 5 s 3D stories that open the 9 s film, drawn in the browser by scenes.js in the customer's own brand */
const OPENINGS=[
  {id:'button',name:'The lonely app icon',line:'Your app icon begs to be opened',hook:'You never open me',tags:'3d char'},
  {id:'drop',name:'The big drop',line:'Your logo flattens the old way',hook:'The old way had it coming',tags:'3d'},
  {id:'marbles',name:'Falls into place',line:'Marbles land as your logo',hook:'Wait for it',tags:'3d calm'},
  {id:'domino',name:'Domino effect',line:'One tiny push, then your page',hook:'Wait for the last one',tags:'3d calm'},
  {id:'wheel',name:'Stuck loading',line:'Trapped until you show up',hook:'Still doing it by hand?',tags:'3d char'},
  {id:'wall',name:'The flip wall',line:'2,000 tiles become your app',hook:'Don’t blink',tags:'3d calm'}];
/* 9 s character stories, drawn in 2D by templates/. `on` switches one on for the home gallery, the picker and /create.
   A story replaces the opening.
   `retired`: videos saved with it still draw; new ones are never offered it. */
const STORIES=[
  {id:'story-button',file:'button',on:true,retired:true},
  {id:'story-mess',file:'mess',on:true,tags:'2d char',name:'Pain first',line:'Buried in busywork until you arrive',hook:'Still doing it by hand?'},
  {id:'story-feature',file:'feature',on:true,tags:'2d char',name:'One feature',line:'Your feature, acted out',hook:'Watch this'}];
const TEMPLATES=STORIES.filter(s=>s.on&&!s.retired).map(s=>s.id);
const templateOf=story=>story&&STORIES.some(s=>s.on&&s.id===story.template)?story.template:null;
const scripts={};
const addScript=name=>scripts[name]=scripts[name]||new Promise((res,rej)=>{const el=document.createElement('script');el.src=`/app/templates/${name}.js`;el.onload=res;el.onerror=()=>{delete scripts[name];el.remove();rej(new Error('template '+name))};document.head.append(el)});
const loadTemplate=async id=>{try{await addScript('core');await addScript(STORIES.find(s=>s.id===id).file);return true}catch(e){console.warn(e);return false}};
/* the brand the engine is given for one story: its words, and its template when that one is on */
async function storyBrand(base,script,story){
  const b={...base,lines:[script.line1||base.lines[0],script.line2||base.lines[1],script.cta||base.lines[2]]},t=templateOf(story);
  return t&&await loadTemplate(t)?{...b,template:t,hook:script.hook,story}:b;
}
/* `hook` stands in until the script is written; it claims nothing about the product */
const openingOf=id=>OPENINGS.find(o=>o.id===id)||null;
/* a picker value is a style ("2d") or an opening ("open:button", which plays before the 3D film) */
const lookOf=value=>{const o=String(value).startsWith('open:')&&openingOf(String(value).slice(5));return o?{style:'3d',opening:o.id}:{style:styleOf(value).id,opening:''}};
const labelOf=x=>(openingOf(x&&x.opening)||{}).name||styleOf(x&&x.style).label;
const hookFor=(id,b)=>/[^\u0000-\u024f\u2000-\u206f]/.test(b.name)?b.name:([...OPENINGS,...STORIES].find(o=>o.id===id)||{}).hook||'';
/* a live opening on a small canvas; brand is a promise */
function openTile(canvas,id,brand,hook){let h=null,dead=false;Promise.all([brand,window.AFFilm.loadScenes()]).then(([b])=>{if(!dead)h=window.AFScenes.tile(canvas,id,b,hook||hookFor(id,b))}).catch(e=>console.warn('opening preview',e));return{dispose(){dead=true;if(h)h.dispose()}}}
const styleOf=id=>STYLES.find(s=>s.id===id)||STYLES[0];
const GOALS={ad:'Ad',organic:'Organic post'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* every call returns JSON or throws {message, code, status, data} */
async function api(path,{method='GET',body,timeout=70000}={}){
  let r;
  try{r=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout?AbortSignal.timeout(timeout):undefined})}
  catch(e){throw Object.assign(new Error('No connection. Check your internet and try again.'),{code:'network',status:0})}
  const j=await r.json().catch(()=>null);
  if(!r.ok||!j)throw Object.assign(new Error((j&&typeof j.error==='string'&&j.error)||'Something went wrong on our side. Please try again.'),{code:(j&&j.code)||'server',status:r.status,data:j});
  return j;
}
const short=(s,n)=>{s=String(s||'').replace(/\s+/g,' ').trim();const a=Array.from(s);if(a.length<=n)return s;const cut=a.slice(0,n).join('');const i=cut.lastIndexOf(' ');return(i>n*.5?cut.slice(0,i):cut).replace(/[\s,;:\-–—|]+$/,'')+'…'};
/* lines people can read in one glance: a complete short phrase from their words, or a plain safe line */
const WEAK=/(?:^|\s)(a|an|the|and|or|but|of|to|for|with|your|our|by|from|that|which|is|are|as|than|their|every|&)$/i;
const FRAGMENT=/^(and|or|but|so|which|that|without|because|all|plus|including)\b/i;
const capital=s=>s.charAt(0).toLocaleUpperCase()+s.slice(1);
function complete(s){
  s=s.trim().replace(/[.。,;:\-–—|\s]+$/,'');
  if(!s||/…|\.\.\./.test(s)||WEAK.test(s))return null;
  const cjk=/[\u3040-\u30ff\u3400-\u9fff]/.test(s),words=s.split(/\s+/).length;
  if(cjk?Array.from(s).length>18:words>7||words<2||Array.from(s).length>60)return null;
  return s;
}
function phrases(text,name){
  text=String(text||'').replace(/\s+/g,' ').trim();if(!text)return[];
  const sentences=text.match(/(?:[^.!?。！？]|[.!?](?=[^\s]))+[.!?。！？]?/g)||[];
  if(sentences.length&&text.length>140&&!/[.!?。！？]$/.test(text))sentences.pop(); /* cut off by the reader */
  const who=[name,name.split(/[\s.]/)[0]].map(n=>n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
  const about=new RegExp('^(?:'+who+')(?:\\.\\w+)?\\s+(?:is|are)\\s+(?:(?:a|an|the)\\s+)?','i');
  const out=[],add=s=>{const v=complete(s);if(v&&v.toLowerCase()!==name.toLowerCase()&&!out.includes(v))out.push(v)};
  for(const whole of sentences){
    for(const part of whole.trim().split(/\s+[|–—·•\-]\s+|[;:]\s+/)){
      if(FRAGMENT.test(part)||/^\p{Ll}/u.test(part)&&part!==whole.trim())continue;
      const bare=part.replace(about,'');
      for(const v of bare!==part?[capital(bare)]:[part]){
        add(v);add(capital(v.replace(/^(?:the|a|an)\s+/i,'')));
        const rel=v.match(/^(.+?)\s+(?:that|which)\s/);if(rel&&rel[1].split(' ').length>=3)add(capital(rel[1].replace(/^(?:the|a|an)\s+/i,'')));
        const two=v.match(/^(.+?),?\s+and\s+(?:the|it|we|you)\s/);if(two&&two[1].split(' ').length>=4)add(two[1]);
        /* a comma ends a thought only when no list or half sentence follows */
        const head=v.match(/^([^,]+),\s/);
        if(head&&!/,\s+(?:and|or)\s/.test(v)&&!/^(where|when|if|while|because|with|join|from|for|whether|as)\b/i.test(head[1])&&!/(ed|ly|ful|ive)$/i.test(head[1])&&head[1].split(' ').length>=3)add(head[1]);
      }
    }
  }
  return out;
}
function linesFrom(d){
  const name=String(d.name||d.domain);
  const h=phrases(d.headline,name),desc=phrases(d.description,name);
  /* don't drop English words into another script */
  const other=/[^\u0000-\u024f\u2000-\u206f]/.test(name+d.headline+d.description);
  const same=(a,b)=>{a=a.toLowerCase();b=b.toLowerCase();return a.includes(b)||b.includes(a)};
  const one=h[0]||desc[0]||(other?name:'Meet '+name);
  const two=[...desc,...h].find(v=>!same(v,one))||(other?d.domain:'See it in action');
  return[one,two,short(other?name:'Try '+name,48)];
}
/* what the reader sent -> the brand the engine draws */
async function brandFrom(d,domain,found){
  const name=short(d.name||(found?domain:domain.split('.')[0].replace(/^./,c=>c.toUpperCase())),60);
  const b={name,domain:d.domain||domain,headline:d.headline||'',description:d.description||'',logo:d.logo||null,image:d.image||null};
  const css=(Array.isArray(d.colors)?d.colors:[]).filter(c=>/^#[0-9a-f]{6}$/i.test(c));
  const mine=await E.logoColors(b.logo);
  /* the logo decides; a logo without colour means black and white; no logo, the page's strongest colour */
  b.colors=mine===null?[css[0]||'#ff2d55']:mine.length?mine:['#111114'];
  b.lines=linesFrom(b);return b;
}
function normalise(v){
  v=v.trim();if(!v||/\s/.test(v))return null;
  try{const u=new URL(/^[a-z][a-z0-9+.\-]*:\/\//i.test(v)?v:'https://'+v);
    if(!/^https?:$/.test(u.protocol)||!/\.[^.]{2,}$/.test(u.hostname)||u.username)return null;return u}catch(e){return null}
}
const host=u=>{let h=u.hostname.replace(/^www\./,'');if(h.includes('xn--')){const raw=u.input.replace(/^[a-z]+:\/\//i,'').split(/[\/?#]/)[0].replace(/^www\./,'');if(raw)h=raw}return h};

/* one read per link per visit; kept in storage so a refresh does not lose the logo and colours */
const reads=new Map();
async function readLink(href){
  if(reads.has(href))return reads.get(href);
  const key='af_read:'+href;
  try{const c=JSON.parse(localStorage.getItem(key)||'null');if(c&&c.domain){reads.set(href,c);return c}}catch(e){}
  const d=await api('/api/read?url='+encodeURIComponent(href),{timeout:20000});
  reads.set(href,d);
  try{localStorage.setItem(key,JSON.stringify(d))}
  catch(e){try{Object.keys(localStorage).filter(k=>k.startsWith('af_read:')).forEach(k=>localStorage.removeItem(k));localStorage.setItem(key,JSON.stringify(d))}catch(e2){}}
  return d;
}
const hostOf=href=>{try{return new URL(href).hostname.replace(/^www\./,'')}catch(e){return String(href)}};

/* the demo brand is invented and labelled as such */
function demoLogo(){const c=document.createElement('canvas');c.width=c.height=400;const g=c.getContext('2d');
  g.strokeStyle='#6c4cff';g.lineWidth=46;g.lineCap='round';[110,200,290].forEach((y,i)=>{g.strokeStyle=i===1?'#ff7a59':'#6c4cff';g.beginPath();g.moveTo(60,y);g.bezierCurveTo(130,y-70,190,y-70,205,y);g.bezierCurveTo(220,y+60,280,y+60,340,y);g.stroke()});return c}
const demo=()=>({name:'Tidepad',domain:'tidepad.example',headline:'Notes that sort themselves',description:'Drop anything in. Find it when you need it.',colors:['#6c4cff','#ff7a59'],logo:demoLogo(),image:null,
  lines:['Notes that sort themselves','Drop anything in. Find it when you need it.','Try Tidepad today']});

/* Instagram and Facebook open links in their own browser, which usually cannot save a file */
const inApp=/Instagram|FBAN|FBAV/.test(navigator.userAgent);
const outNote=(url,more='')=>`<div class="outnote" role="note"><p>To save your video, open this page in your browser: tap ••• then Open in external browser.${more}</p><button type="button" class="btn light copylink" data-url="${esc(url)}">Copy link</button></div>`;
document.addEventListener('click',async e=>{const b=e.target.closest('.copylink');if(!b)return;
  try{await navigator.clipboard.writeText(b.dataset.url);b.textContent='Link copied'}
  catch(x){const i=document.createElement('input');i.readOnly=true;i.value=b.dataset.url;i.setAttribute('aria-label','Link to copy');b.replaceWith(i);i.select()}});
window.AFC={inApp,outNote,STYLES,styleOf,OPENINGS,openingOf,lookOf,labelOf,hookFor,openTile,STORIES,TEMPLATES,templateOf,storyBrand,GOALS,esc,api,readLink,brandFrom,normalise,host,hostOf,short,demo};
})();
