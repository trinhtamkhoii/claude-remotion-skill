/* Shared by both pages: reading a link into a brand, the API, the six styles. Plain JS, no build step. */
(function(){
"use strict";
const E=window.AFEngine;
const STYLES=[
  {id:'2d',label:'2D motion'},{id:'3d',label:'3D motion'},{id:'cartoon',label:'3D cartoon',ai:true},
  {id:'clay',label:'Clay',ai:true},{id:'anime',label:'Anime',ai:true},{id:'real',label:'Realistic',ai:true}];
const styleOf=id=>STYLES.find(s=>s.id===id)||STYLES[0];
const GOALS={ad:'Ad',organic:'Organic post'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* the styles as radio chips */
const chips=(name,checked)=>STYLES.map(s=>`<label class="chip"><input type="radio" name="${name}" value="${s.id}"${s.id===checked?' checked':''}><span><b>${s.label}</b>${s.ai?'<small>AI-generated</small>':'<small>Motion design</small>'}</span></label>`).join('');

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

window.AFC={STYLES,styleOf,GOALS,esc,chips,api,readLink,brandFrom,normalise,host,hostOf,short,demo};
})();
