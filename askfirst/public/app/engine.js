/* AskFirst film engine: a 9 s, 1080x1920, 30 fps vertical film drawn from a brand, as a pure function of time.
   AFEngine.create(canvas) -> {setBrand(brand), load3d(), seek(t, style), reading(t, domain)}
   brand = {name, headline, description, colors[], logo, image, lines[3], domain?, hook?}; hook replaces the name as the big opening text; logo/image = data URL, canvas or null.
   Text from a site is only ever painted on the canvas, never parsed. */
(function(){
"use strict";
const W=1080,H=1920,DUR=9,FPS=30;
if(!CanvasRenderingContext2D.prototype.roundRect)CanvasRenderingContext2D.prototype.roundRect=function(x,y,w,h,r){this.moveTo(x+r,y);this.arcTo(x+w,y,x+w,y+h,r);this.arcTo(x+w,y+h,x,y+h,r);this.arcTo(x,y+h,x,y,r);this.arcTo(x,y,x+w,y,r);this.closePath()};
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),mix=(a,b,u)=>a+(b-a)*u,P=(t,a,b)=>clamp((t-a)/(b-a));
const eo=u=>u>=1?1:1-Math.pow(2,-10*u), ei=u=>u*u*u, eio=u=>u<.5?4*u*u*u:1-Math.pow(-2*u+2,3)/2;
const spring=(x,f=18,d=8)=>x<=0?0:1-Math.exp(-d*x)*Math.cos(f*x);
const rng=s=>()=>{s=(s*16807)%2147483647;return(s-1)/2147483646};
const mk=(w,h)=>{const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c};
const FONT=(px,w=900)=>`${w} ${px}px -apple-system,"SF Pro Display","Helvetica Neue","Segoe UI",Roboto,"Noto Sans",sans-serif`;
const TAU=Math.PI*2;

/* ---------- colour ---------- */
const hex2rgb=h=>{let s=String(h||'').trim().replace('#','');if(s.length===3)s=s.replace(/./g,'$&$&');return/^[0-9a-f]{6}$/i.test(s)?[0,2,4].map(i=>parseInt(s.slice(i,i+2),16)):null};
const hex=c=>'#'+c.map(v=>Math.round(clamp(v,0,255)).toString(16).padStart(2,'0')).join('');
const blend=(a,b,u)=>{const x=hex2rgb(a),y=hex2rgb(b);return hex(x.map((v,i)=>mix(v,y[i],u)))};
const rgba=(h,a)=>`rgba(${hex2rgb(h).join(',')},${a})`;
const lum=h=>{const c=hex2rgb(h).map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*c[0]+.7152*c[1]+.0722*c[2]};
const contrast=(a,b)=>{const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
const sat=h=>{const c=hex2rgb(h),M=Math.max(...c),m=Math.min(...c);return M?(M-m)/M:0};
function readable(fg,bg,ratio){const to=lum(bg)<.2?'#ffffff':'#000000';let c=fg;for(let i=1;i<=20&&contrast(c,bg)<ratio;i++)c=blend(fg,to,i/20);return c}
function palette(colors){
  const list=(colors||[]).filter(c=>hex2rgb(c)).map(c=>hex(hex2rgb(c)));
  const A=list[0]||'#ff2d55';
  const deep=blend(A,'#08070b',lum(A)>.5&&sat(A)>.15?.93:sat(A)<.15?.9:.86), paper=blend(A,'#ffffff',.93);
  let B=list.find(c=>{const x=hex2rgb(c),y=hex2rgb(A);return Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2])>110&&sat(c)>.3&&lum(c)>.04&&lum(c)<.8});
  if(!B)B=blend(A,lum(A)>.3?'#000000':'#ffffff',.42); /* no second colour: a tint of the first */
  const onA=contrast('#ffffff',A)>=2.9?'#ffffff':readable(deep,A,4.5);
  /* highlight behind a key line: their colour, unless it would vanish into the background */
  const mark=contrast(A,deep)>=1.8?A:blend(A,'#ffffff',.9), markPaper=contrast(A,paper)>=1.6?A:deep;
  const chip=contrast(deep,A)>=1.5?deep:'#ffffff';
  return{chip,chipInk:chip===deep?'#ffffff':'#111114',A,B,deep,paper,onA,mark,markInk:mark===A?onA:readable(deep,mark,4.5),markPaper,markPaperInk:markPaper===A?onA:'#ffffff',pop:readable(sat(A)>.2?A:B,deep,4.5),popPaper:readable(A,paper,3.2),
    lite:blend(A,'#ffffff',.3),dark:blend(A,'#000000',.35),glowA:lum(A)<.04?blend(A,'#ffffff',.35):A};
}

/* ---------- images ---------- */
function load(src){
  if(!src)return Promise.resolve(null);
  if(src instanceof HTMLCanvasElement)return Promise.resolve(src);
  if(!/^(data:image\/|blob:)/i.test(src))return Promise.resolve(null);
  return new Promise(res=>{const i=new Image();let done=false;const end=v=>{if(!done){done=true;res(v)}};
    i.onload=()=>{const w=i.naturalWidth||512,h=i.naturalHeight||512;if(w<2||h<2)return end(null);
      const k=Math.min(1,2000/Math.max(w,h)),up=/^data:image\/svg/i.test(src)?Math.max(1,800/Math.max(w,h)):k;
      const c=mk(w*up,h*up);try{c.getContext('2d').drawImage(i,0,0,c.width,c.height);end(c)}catch(e){end(null)}};
    i.onerror=()=>end(null);setTimeout(()=>end(null),5000);i.src=src});
}
/* trim empty edges, then learn whether the logo is transparent and how light its ink is */
function studyLogo(img){
  if(!img)return null;
  const k=Math.min(1,400/Math.max(img.width,img.height)),s=mk(img.width*k,img.height*k),c=s.getContext('2d',{willReadFrequently:true});
  c.drawImage(img,0,0,s.width,s.height);const d=c.getImageData(0,0,s.width,s.height).data;
  let x0=1e9,y0=1e9,x1=-1,y1=-1,n=0,clear=0,L=0,light=0;
  for(let y=0;y<s.height;y++)for(let x=0;x<s.width;x++){const i=(y*s.width+x)*4,a=d[i+3];if(a<40){clear++;continue}
    x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);const l=(.2126*d[i]+.7152*d[i+1]+.0722*d[i+2])/255;L+=l;n++;if(l>.78)light++}
  if(!n)return null;
  const opaque=clear<s.width*s.height*.04;
  const out=mk(x1-x0+1,y1-y0+1);out.getContext('2d').drawImage(s,x0,y0,out.width,out.height,0,0,out.width,out.height);
  return{c:out,opaque,L:L/n,light:light/n};
}

/* the brand colours in the logo's own pixels: the biggest clusters of saturated pixels.
   null = no logo could be opened; [] = the logo is black, white or grey. */
async function logoColors(src){
  const img=await load(src);if(!img)return null;
  const k=Math.min(1,120/Math.max(img.width,img.height)),s=mk(img.width*k,img.height*k),c=s.getContext('2d',{willReadFrequently:true});
  c.drawImage(img,0,0,s.width,s.height);const d=c.getImageData(0,0,s.width,s.height).data,bins=new Map();let opaque=0;
  for(let i=0;i<d.length;i+=4){if(d[i+3]<160)continue;opaque++;const r=d[i],g=d[i+1],b=d[i+2],M=Math.max(r,g,b),m=Math.min(r,g,b);
    if(M<55||m>215||(M-m)/M<.35||M-m<45)continue;
    const key=(r>>4)<<8|(g>>4)<<4|b>>4,q=bins.get(key)||[0,0,0,0];q[0]++;q[1]+=r;q[2]+=g;q[3]+=b;bins.set(key,q)}
  const groups=[];
  for(const [n,r,g,b] of [...bins.values()].sort((x,y)=>y[0]-x[0])){const rgb=[r/n,g/n,b/n];
    const near=groups.find(q=>Math.hypot(q.rgb[0]-rgb[0],q.rgb[1]-rgb[1],q.rgb[2]-rgb[2])<80);if(near)near.n+=n;else groups.push({rgb,n})}
  groups.sort((x,y)=>y.n-x.n);
  if(!groups.length||groups[0].n<opaque*.05)return[];
  return groups.filter((q,i)=>!i||q.n>groups[0].n*.2).slice(0,3).map(q=>hex(q.rgb));
}

/* ---------- text ---------- */
const seg=typeof Intl!=='undefined'&&Intl.Segmenter?new Intl.Segmenter():null;
const graphemes=s=>seg?Array.from(seg.segment(s),x=>x.segment):Array.from(s);
const isRTL=s=>/[\u0590-\u08ff\ufb1d-\ufefc]/.test(s);
const noTrack=s=>/[^\u0000-\u024f\u2000-\u206f]/.test(s);
const CJK=/[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\u0e00-\u0e7f]/;
const wordSeg=typeof Intl!=='undefined'&&Intl.Segmenter?new Intl.Segmenter(undefined,{granularity:'word'}):null;
function cjkParts(v){const raw=wordSeg?Array.from(wordSeg.segment(v),x=>x.segment):graphemes(v),out=[];
  for(const s of raw){ /* punctuation and lone particles never start a line */
    if(out.length&&/^([\p{P}]|[のをにはがでとへもや]|ます|した)+$/u.test(s))out[out.length-1]+=s;else out.push(s)}return out}
const meas=mk(8,8).getContext('2d'),cache=new Map();
function setType(c,size,weight,txt){c.font=FONT(size,weight);const t=noTrack(txt)?0:-size*(weight>=800?.042:.015);c.letterSpacing=t+'px';c.direction=isRTL(txt)?'rtl':'ltr'}
function width(txt,size,weight){setType(meas,size,weight,txt);return meas.measureText(txt).width}
/* biggest size at which txt fits maxW x maxLines x maxH; words stay whole until the minimum size */
function fit(txt,{w,h=1e9,max,min=44,lines=4,weight=900,lh=1.02}){
  txt=String(txt||'').replace(/\s+/g,' ').trim();
  const key=[txt,w,h,max,min,lines,weight,lh].join('|');if(cache.has(key))return cache.get(key);
  /* break points: words; CJK by dictionary word; very long CamelCase names at their capitals */
  const words=txt.split(' ').flatMap(v=>(CJK.test(v)?cjkParts(v):v.length>14?v.replace(/(\p{Ll})(\p{Lu})/gu,'$1\u0001$2').split('\u0001'):[v]).map((g,i)=>({t:g,sp:i===0})));
  const wrap=(size,breakWords)=>{const out=[];let line='';
    for(const {t,sp} of words){const tryL=line?line+(sp?' ':'')+t:t;
      if(width(tryL,size,weight)<=w){line=tryL;continue}
      if(line){out.push(line);line=''}
      if(width(t,size,weight)<=w){line=t;continue}
      if(!breakWords)return null;
      for(const g of graphemes(t)){if(width(line+g,size,weight)>w&&line){out.push(line);line=''}line+=g}}
    if(line)out.push(line);return out};
  let size=max,got=null;
  for(;size>=min;size-=Math.max(2,size*.04)){const l=wrap(size,false);if(l&&l.length<=lines&&l.length*size*lh<=h){got=l;break}}
  if(!got){size=min;got=wrap(size,true);if(got.length>lines){got=got.slice(0,lines);let last=got[lines-1];while(last&&width(last+'…',size,weight)>w)last=graphemes(last).slice(0,-1).join('');got[lines-1]=last+'…'}}
  const r={lines:got,size,lh:size*lh,h:got.length*size*lh,weight};
  if(cache.size>600)cache.clear();cache.set(key,r);return r;
}

/* ---------- drawing ---------- */
function rr(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,Math.max(0,Math.min(r,w/2,h/2)))}
function glow(c,x,y,r,col,a=1){const q=c.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,rgba(col,a));q.addColorStop(1,rgba(col,0));c.fillStyle=q;c.fillRect(x-r,y-r,r*2,r*2)}
function lin(c,x0,y0,x1,y1,stops){const l=c.createLinearGradient(x0,y0,x1,y1);stops.forEach(s=>l.addColorStop(s[0],s[1]));return l}
/* one line of kinetic type: drops in on a spring with a trail */
function slam(c,txt,x,y,size,col,t,t0,{align='center',dir=1,weight=900,shadow=.22,mark=null,markInk=null,max=960}={}){
  if(t<t0)return;const u=t-t0,k=spring(u,19,12);
  c.save();setType(c,size,weight,txt);c.textAlign=align;c.textBaseline='middle';
  const m=c.measureText(txt).width,f=Math.min(1,max/m);
  c.translate(x,y+(1-k)*130*dir);const s=f*(1+.16*(1-eo(P(u,0,.3))));c.scale(s,s*(1+.12*(1-clamp(k,0,1.12))));
  c.fillStyle=col;
  if(u<.13){c.globalAlpha=.16;for(let i=1;i<5;i++)c.fillText(txt,0,-i*34*dir*(1-u/.13));c.globalAlpha=1}
  if(shadow){c.shadowColor=`rgba(0,0,0,${shadow})`;c.shadowBlur=26;c.shadowOffsetY=12}
  c.fillText(txt,0,0);
  if(mark){const q=eo(P(u,.14,.5));if(q>0){const x0=align==='center'?-m/2:align==='right'?-m:0;c.shadowColor='transparent';c.rotate(-.014);c.fillStyle=mark;rr(c,x0-22,-size*.57,(m+44)*q,size*1.14,size*.16);c.fill();
    c.clip();c.rotate(.014);c.fillStyle=markInk;c.fillText(txt,0,0)}}
  c.restore();
}
function block(c,f,x,y,col,t,t0,o={}){ /* y = top of the block */
  f.lines.forEach((l,i)=>{const last=o.markLast&&i===f.lines.length-1&&f.lines.length>1;
    slam(c,l,x,y+f.lh*(i+.5),f.size,col,t,t0+i*Math.min(o.step??.13,.7/f.lines.length),{...o,weight:f.weight,mark:last?o.markLast:null,markInk:o.markText})});
}
/* the logo on a tile that always contrasts with it; a letter tile when there is none */
function logoTile(c,B,x,y,s,{shadow=true,ring=null}={}){
  const p=B.pal,l=B.logo,r=s*.24;c.save();c.translate(x,y);
  if(shadow){c.shadowColor='rgba(0,0,0,.35)';c.shadowBlur=s*.22;c.shadowOffsetY=s*.09}
  const tileBg=!l?(B.tileInvert?'#ffffff':p.A):l.opaque?'#ffffff':(l.L>.62||l.light>.6)?p.deep:'#ffffff';
  c.fillStyle=tileBg;rr(c,-s/2,-s/2,s,s,r);c.fill();c.shadowColor='transparent';
  if(!l){const ch=(graphemes(B.name.replace(/^[^\p{L}\p{N}]+/u,''))[0]||'•').toLocaleUpperCase();
    c.fillStyle=B.tileInvert?readable(p.A,'#ffffff',3):p.onA;c.font=FONT(s*.62,900);c.letterSpacing='0px';c.direction='ltr';c.textAlign='center';c.textBaseline='alphabetic';
    const m=c.measureText(ch);c.fillText(ch,0,(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2)}
  else{const im=l.c,square=im.width/im.height>.82&&im.width/im.height<1.22;
    if(l.opaque&&square){rr(c,-s/2,-s/2,s,s,r);c.clip();c.drawImage(im,-s/2,-s/2,s,s)}
    else{const k=Math.min(s*(square?.72:.84)/im.width,s*.72/im.height);c.imageSmoothingQuality='high';c.drawImage(im,-im.width*k/2,-im.height*k/2,im.width*k,im.height*k)}}
  c.lineWidth=Math.max(2,s*.012);c.strokeStyle=ring||(lum(tileBg)>.5?'rgba(0,0,0,.08)':'rgba(255,255,255,.22)');rr(c,-s/2,-s/2,s,s,r);c.stroke();
  c.restore();
}
function cursor(c,x,y,k){c.save();c.translate(x,y);c.scale(k,k);c.shadowColor='rgba(0,0,0,.4)';c.shadowBlur=18;c.shadowOffsetY=8;c.beginPath();
  [[0,0],[0,37],[9,29],[15,43],[23,40],[17,26],[29,26]].forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.fillStyle='#fff';c.fill();c.shadowColor='transparent';c.lineWidth=2.4;c.lineJoin='round';c.strokeStyle='#111';c.stroke();c.restore()}
function pill(c,txt,x,y,maxW,size,bg,fg){
  const f=fit(txt,{w:maxW-90,max:size,min:30,lines:1,weight:800});const line=f.lines[0]||'';
  const w=width(line,f.size,800)+100,h=f.size*2.05;
  c.save();c.shadowColor='rgba(0,0,0,.3)';c.shadowBlur=30;c.shadowOffsetY=14;c.fillStyle=bg;rr(c,x-w/2,y-h/2,w,h,h/2);c.fill();c.shadowColor='transparent';
  setType(c,f.size,800,line);c.fillStyle=fg;c.textAlign='center';c.textBaseline='middle';c.fillText(line,x,y+f.size*.04);c.restore();return{w,h};
}
function confetti(c,B,x,y,age,seed,n=80){if(age<=0||age>2)return;const r=rng(seed),cols=['#ffffff',B.pal.B,B.pal.lite,B.pal.deep];
  for(let i=0;i<n;i++){const a=r()*TAU,v=500+r()*1300,q=(1-Math.exp(-3*age))/3,px=x+Math.cos(a)*v*q*1.3,py=y+Math.sin(a)*v*q+520*age*age;
    c.save();c.translate(px,py);c.rotate(age*7*(r()-.5)+i);c.globalAlpha=1-P(age,1.1,1.9);c.fillStyle=cols[i%4];c.fillRect(-13,-7,26,14*Math.abs(Math.cos(age*9+i)));c.restore()}}

/* ---------- their page, as a card: browser bar + their image (or a page built from their words) ---------- */
function pageCard(B){
  const CW=1200,BAR=92,img=B.image,p=B.pal;
  let ar=img?img.width/img.height:.92;const IH=Math.round(CW/clamp(ar,.8,2.2));
  const k=mk(CW,BAR+IH),c=k.getContext('2d');
  c.fillStyle='#f3f2f5';c.fillRect(0,0,CW,BAR);
  ['#ff5f57','#febc2e','#28c840'].forEach((col,i)=>{c.fillStyle=col;c.beginPath();c.arc(48+i*42,BAR/2,13,0,TAU);c.fill()});
  c.fillStyle='#fff';rr(c,210,18,CW-420,BAR-36,28);c.fill();
  const dom=fit(B.domain||B.name,{w:CW-480,max:32,min:24,lines:1,weight:600});
  setType(c,dom.size,600,dom.lines[0]||'');c.fillStyle='#55525c';c.textAlign='center';c.textBaseline='middle';c.fillText(dom.lines[0]||'',CW/2,BAR/2+1);
  c.save();c.translate(0,BAR);c.beginPath();c.rect(0,0,CW,IH);c.clip();c.imageSmoothingQuality='high';
  if(img){
    if(ar>2.2){ /* very wide: keep all of it, over a soft copy of itself */
      const s=IH/img.height;c.filter='blur(40px) saturate(1.3)';c.drawImage(img,(CW-img.width*s)/2,0,img.width*s,IH);c.filter='none';c.fillStyle=rgba(p.deep,.45);c.fillRect(0,0,CW,IH);
      const h=CW/ar;c.fillStyle='#fff';c.fillRect(0,(IH-h)/2,CW,h);c.drawImage(img,0,(IH-h)/2,CW,h)}
    else{c.fillStyle='#fff';c.fillRect(0,0,CW,IH);const s=Math.max(CW/img.width,IH/img.height);c.drawImage(img,(CW-img.width*s)/2,0,img.width*s,img.height*s)}
  }else{
    const dark=lum(p.A)>.55, bg=dark?p.deep:'#ffffff', ink=dark?'#ffffff':'#15131a';
    c.fillStyle=bg;c.fillRect(0,0,CW,IH);glow(c,CW*.92,IH*.08,CW*.7,p.A,.26);glow(c,0,IH,CW*.6,p.B,.2);
    logoTile(c,B,128,112,104,{shadow:false});
    const nm=fit(B.name,{w:520,max:52,min:34,lines:1,weight:800});setType(c,nm.size,800,nm.lines[0]);c.fillStyle=ink;c.textAlign='left';c.textBaseline='middle';c.fillText(nm.lines[0],205,114);
    c.fillStyle=rgba(ink,.14);for(let i=0;i<3;i++){rr(c,790+i*124,104,86,18,9);c.fill()}
    const h=fit(B.lines[0]||B.name,{w:CW-180,h:IH*.42,max:112,min:54,lines:3,weight:900,lh:1.06});
    h.lines.forEach((l,i)=>{setType(c,h.size,900,l);c.fillStyle=ink;c.textAlign='center';c.textBaseline='middle';c.fillText(l,CW/2,235+h.lh*(i+.5))});
    let y=235+h.h+36;c.fillStyle=rgba(ink,.16);rr(c,270,y,660,22,11);c.fill();rr(c,360,y+44,480,22,11);c.fill();y+=110;
    c.fillStyle=p.A;rr(c,CW/2-190,y,380,100,50);c.fill();c.fillStyle=p.onA;rr(c,CW/2-92,y+41,184,18,9);c.fill();y+=150;
    for(let i=0;i<3;i++){const x=90+i*350,hh=Math.max(150,IH-y-40);c.fillStyle=rgba(ink,.05);rr(c,x,y,320,hh,30);c.fill();
      c.fillStyle=i===1?p.B:p.A;rr(c,x+34,y+34,70,70,20);c.fill();c.fillStyle=rgba(ink,.18);rr(c,x+34,y+136,230,20,10);c.fill();rr(c,x+34,y+176,170,20,10);c.fill()}
  }
  c.restore();
  return{c:k,pan:img&&ar<.8?img:null,BAR,IH};
}
/* very tall pictures scroll like a page */
function drawCard(c,B,x,y,w,t){
  const k=B.card,h=w*k.c.height/k.c.width;c.drawImage(k.c,x,y,w,h);
  if(k.pan){const top=y+h*k.BAR/k.c.height,ih=h-(top-y),s=w/k.pan.width,over=Math.max(0,k.pan.height*s-ih),off=Math.min(over,over*.9*eio(P(t,4.7,6.8)));
    c.save();c.beginPath();c.rect(x,top,w,ih);c.clip();c.drawImage(k.pan,x,top-off,w,k.pan.height*s);c.restore()}
}

/* ================= 2D ================= */
function cornerName(c,B,col,t,t0){const k=spring(t-t0,16,11);if(t<t0)return;
  const f=fit(B.name,{w:640,max:54,min:34,lines:1,weight:800}),line=f.lines[0]||'',tw=width(line,f.size,800),tot=96+22+tw,x=540-tot/2,y=mix(60,206,k);
  logoTile(c,B,x+48,y,96);c.save();setType(c,f.size,800,line);c.fillStyle=col;c.textAlign='left';c.textBaseline='middle';c.fillText(line,x+118,y+2);c.restore()}
function s2dHook(c,B,t){
  const p=B.pal,k=B.card,ar=k.c.height/k.c.width;
  c.fillStyle=p.A;c.fillRect(0,0,W,H);
  glow(c,200+Math.sin(t*2)*120,300,900,blend(p.A,'#ffffff',.45),.5);glow(c,900,1700,900,blend(p.A,'#000000',.55),.55);
  /* light rushing past */
  const r=rng(23);c.save();c.translate(540,1120);c.lineCap='round';
  for(let i=0;i<70;i++){const a=r()*TAU,u=(r()+t*(.55+r()*.5))%1,d=300+u*u*1500,len=40+u*260;c.strokeStyle=rgba(p.onA,.3*u);c.lineWidth=3+u*9;
    c.beginPath();c.moveTo(Math.cos(a)*d,Math.sin(a)*d);c.lineTo(Math.cos(a)*(d+len),Math.sin(a)*(d+len));c.stroke()}
  c.restore();
  const cw=Math.min(1060,1060/Math.max(1,ar*1.2)),h=cw*ar,come=eo(P(t,-.12,.75)),name=B.hook?1:eio(P(t,.08,.55)); /* a hook is on screen from frame 0: nothing may cross it */
  const mid=mix(1010,1150+Math.max(0,h-800)*.2,name),grow=.9+.1*come+.07*t;
  for(const [side,depth,x,a] of [[-1,2,-150,.35],[-1,1,110,.6],[1,1,-120,.6],[1,2,130,.35]]){
    const fade=side<0?(B.hook?0:1-name):1;if(fade<=.01)continue;
    const s=(1-.2*depth)*(1+.16*t),y=mid+side*(h*.5+depth*250)*grow*(1+.1*t);
    c.save();c.globalAlpha=a*fade;c.translate(540+x*(1+t*.5),y);c.rotate(-.09+side*.02);c.scale(s,s);rr(c,-cw/2,-h/2,cw,h,34);c.clip();drawCard(c,B,-cw/2,-h/2,cw,t);c.restore()}
  c.save();c.translate(540+mix(30,-10,P(t,0,2)),mid);c.rotate(mix(-.13,-.028,come)+.006*Math.sin(t*4));
  const z=mix(.95,1.04,come)+.035*t;c.scale(z,z);
  c.shadowColor='rgba(5,0,15,.5)';c.shadowBlur=100;c.shadowOffsetY=60;c.fillStyle='#fff';rr(c,-cw/2,-h/2,cw,h,34);c.fill();c.shadowColor='transparent';
  c.save();rr(c,-cw/2,-h/2,cw,h,34);c.clip();drawCard(c,B,-cw/2,-h/2,cw,t);
  const sx=mix(-cw,cw*1.3,P(t,.15,.95));c.fillStyle=lin(c,sx-180,0,sx+180,130,[[0,'rgba(255,255,255,0)'],[.5,'rgba(255,255,255,.45)'],[1,'rgba(255,255,255,0)']]);c.fillRect(-cw/2,-h/2,cw,h);c.restore();
  c.lineWidth=5;c.strokeStyle='rgba(255,255,255,.5)';rr(c,-cw/2,-h/2,cw,h,34);c.stroke();
  if(t>.5){const q=spring(t-.5,18,8);c.translate(cw/2-90,-h/2+6);c.scale(q,q);c.rotate(.15);logoTile(c,B,0,0,200)}
  c.restore();
  const f=fit(B.hook||B.name,{w:950,h:B.hook?520:400,max:B.hook?210:250,min:72,lines:3,weight:900,lh:B.hook?1.06:1});
  f.lines.forEach((l,i)=>slam(c,l,540,Math.max(170,420-f.h/2)+f.lh*(i+.5),f.size,p.onA,t,(B.hook?-.6:.2)+i*.09,{dir:-1,shadow:.3,max:960}));
  if(B.domain&&t>1){const q=spring(t-1,16,9);c.save();c.translate(540,1650+(1-q)*300);pill(c,B.domain,0,0,860,48,p.chip,p.chipInk);c.restore()}
}
function s2dLine(c,B,t){
  const p=B.pal;c.fillStyle=p.deep;c.fillRect(0,0,W,H);
  glow(c,930+Math.cos(t*1.6)*90,430,820,p.glowA,.5);glow(c,100,1620+Math.sin(t*1.9)*90,860,p.B,.4);
  c.fillStyle='rgba(255,255,255,.1)';const o=(t*60)%90;for(let y=-90;y<H+90;y+=90)for(let x=45;x<W;x+=90){c.beginPath();c.arc(x,y+o,4,0,TAU);c.fill()}
  const u=t-2;cornerName(c,B,'#ffffff',t,1.78);
  const f=fit(B.lines[0],{w:920,h:780,max:220,min:64,lines:7,weight:900,lh:1.1});
  const z=1+.035*u/2.5;c.save();c.translate(540,780);c.scale(z,z);c.translate(-540,-780);
  const top=780-f.h/2;
  block(c,f,540,top,'#ffffff',t,1.66,{step:.13,markLast:p.mark,markText:p.markInk,shadow:.3});
  if(f.lines.length===1){const q=eo(P(t,2.3,2.75));c.fillStyle=p.A;rr(c,540-260*q,top+f.h+50,520*q,30,15);c.fill()}
  c.restore();
  /* their screen rides up from below */
  const k=B.card,cw=940,h=cw*k.c.height/k.c.width,up=spring(t-1.62,11,8);
  c.save();c.translate(540,1330+Math.min(h,900)/2+(1-up)*260-34*u);c.rotate(-.05+.012*u);
  c.shadowColor=rgba(p.glowA,.6);c.shadowBlur=90;c.fillStyle='#fff';rr(c,-cw/2,-h/2,cw,h,34);c.fill();c.shadowColor='transparent';
  c.translate(0,0);rr(c,-cw/2,-h/2,cw,h,34);c.clip();drawCard(c,B,-cw/2,-h/2,cw,t);c.restore();
}
function s2dShow(c,B,t){
  const p=B.pal;c.fillStyle=p.paper;c.fillRect(0,0,W,H);
  glow(c,120,500,760,p.glowA,.18);
  c.save();c.translate(540,1420);c.rotate(-.17);c.fillStyle=p.A;c.fillRect(-900,-mix(0,300,eo(P(t,4.2,4.9))),1800,1300);c.restore();
  const f=fit(B.lines[1],{w:920,h:430,max:136,min:52,lines:4,weight:900,lh:1.08});
  const ch=B.card.c.height/B.card.c.width, cw=Math.min(980,820/ch), h=cw*ch;
  const groupH=f.h+90+h+190, top=Math.max(190,920-groupH/2);
  block(c,f,540,top,p.deep,t,4.05,{step:.12,markLast:p.markPaper,markText:p.markPaperInk,shadow:0});
  const k=spring(t-4,11,8),press=Math.exp(-Math.pow((t-6.05)/.08,2)),cy=top+f.h+90+h/2;
  c.save();c.translate(540,mix(cy+520,cy,clamp(k,0,1.2)));c.rotate(mix(-.3,-.022,clamp(k,0,1.15))+.008*Math.sin(t*2.4));const z=(1+.04*P(t,5,6.8))*(1-.035*press);c.scale(z,z);
  c.shadowColor='rgba(10,0,20,.42)';c.shadowBlur=90;c.shadowOffsetY=50;c.fillStyle='#fff';rr(c,-cw/2,-h/2,cw,h,34);c.fill();c.shadowColor='transparent';
  rr(c,-cw/2,-h/2,cw,h,34);c.clip();drawCard(c,B,-cw/2,-h/2,cw,t);
  const sx=mix(-cw,cw*1.3,P(t,5.05,5.75));c.fillStyle=lin(c,sx-160,0,sx+160,120,[[0,'rgba(255,255,255,0)'],[.5,'rgba(255,255,255,.4)'],[1,'rgba(255,255,255,0)']]);c.fillRect(-cw/2,-h/2,cw,h);
  c.restore();
  if(t>4.7){const n=spring(t-4.7,16,8);c.save();c.translate(540,Math.min(1600,top+f.h+90+h+125)+(1-n)*260);pill(c,B.name,0,0,860,54,p.chip,p.chipInk);c.restore()}
  const q=spring(t-5.15,18,8);if(t>5.15){c.save();c.translate(540+cw/2-60,cy-h/2+4);c.scale(q,q);c.rotate(.16);logoTile(c,B,0,0,170);c.restore()}
  const px=540+cw*.16,py=cy+h*.2,u=eo(P(t,5.45,6));
  if(t>6.05&&t<6.55){const r=eo(P(t,6.05,6.55));c.strokeStyle=rgba(p.A,1-r);c.lineWidth=22*(1-r)+2;c.beginPath();c.arc(px,py,30+210*r,0,TAU);c.stroke()}
  if(t>5.45)cursor(c,mix(1150,px,u),mix(1800,py,u),3-.35*press);
}
function s2dEnd(c,B,t){
  const p=B.pal;c.fillStyle=p.A;c.fillRect(0,0,W,H);
  glow(c,540,760,1100,blend(p.A,'#ffffff',.5),.5);glow(c,540,1900,900,blend(p.A,'#000000',.6),.6);
  c.save();c.translate(540,640);c.rotate(t*.22);c.fillStyle=rgba(p.onA,.07);for(let i=0;i<14;i++){c.rotate(TAU/14);c.beginPath();c.moveTo(0,0);c.lineTo(-150,-1700);c.lineTo(150,-1700);c.fill()}c.restore();
  const f=fit(B.lines[2],{w:920,h:520,max:176,min:58,lines:4,weight:900,lh:1.04});
  const nf=fit(B.name,{w:860,max:64,min:36,lines:1,weight:800});
  const tot=300+120+f.h+(B.domain?200:0),top=Math.max(230,920-tot/2);
  const k=spring(t-6.5,15,7);c.save();c.translate(540,top+150);c.scale(k,k);c.rotate((1-k)*.4);logoTile(c,B,0,0,300);c.restore();
  slam(c,nf.lines[0],540,top+362,nf.size,p.onA,t,6.6,{weight:800,shadow:.18});
  block(c,f,540,top+430,p.onA,t,6.66,{step:.14,shadow:.25});
  if(B.domain)confetti(c,B,540,Math.min(1560,top+430+f.h+140),t-8.3,77);
  if(B.domain&&t>7.2){const q=spring(t-7.2,16,8),by=Math.min(1560,top+430+f.h+140),tap=Math.exp(-Math.pow((t-8.3)/.08,2));
    c.save();c.translate(540,by);const s=q*(1-.07*tap+.018*Math.sin(t*TAU*2));c.scale(s,s);const d=pill(c,B.domain,0,0,900,58,p.chip,p.chipInk);c.restore();
    const u=eo(P(t,7.75,8.25));if(t>8.3&&t<8.8){const r=eo(P(t,8.3,8.8));c.strokeStyle=rgba('#ffffff',1-r);c.lineWidth=20*(1-r)+1;rr(c,540-d.w/2-90*r,by-d.h/2-90*r,d.w+180*r,d.h+180*r,200);c.stroke()}
    if(t>7.75)cursor(c,mix(1160,540+d.w*.28,u),mix(1900,by+6,u),3-.35*tap);}
}
const CUTS=[2,4.5,6.8];
function film2d(c,B,t){
  const p=B.pal;
  const iris=(x,y,r,next)=>{c.save();c.beginPath();c.arc(x,y,r,0,TAU);c.clip();next(c,B,t);c.restore();c.lineWidth=18;c.strokeStyle=rgba(p.lite,.9);c.beginPath();c.arc(x,y,r,0,TAU);c.stroke()};
  if(t<1.68)s2dHook(c,B,t);
  else if(t<2){s2dHook(c,B,t);iris(540,930,eio(P(t,1.68,2))*1250,s2dLine)}
  else if(t<4.08)s2dLine(c,B,t);
  else if(t<4.45){s2dLine(c,B,t);const y=H*(1-eio(P(t,4.08,4.45)));c.save();c.translate(0,y);c.beginPath();c.rect(0,0,W,H);c.clip();s2dShow(c,B,t);c.restore();c.fillStyle=p.A;c.fillRect(0,y-18,W,22)}
  else if(t<6.55)s2dShow(c,B,t);
  else if(t<6.85){s2dShow(c,B,t);iris(700,1300,eio(P(t,6.55,6.85))*1800,s2dEnd)}
  else s2dEnd(c,B,t);
}

/* ================= 3D: their page on a real slab of glass ================= */
let THREE=null;
async function load3d(){if(!THREE)THREE=await import('/app/vendor/three.module.min.js');return THREE}
function rrShape(w,h,r){const s=new THREE.Shape(),x=-w/2,y=-h/2;
  s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.absarc(x+w-r,y+r,r,-Math.PI/2,0);s.lineTo(x+w,y+h-r);s.absarc(x+w-r,y+h-r,r,0,Math.PI/2);
  s.lineTo(x+r,y+h);s.absarc(x+r,y+h-r,r,Math.PI/2,Math.PI);s.lineTo(x,y+r);s.absarc(x+r,y+r,r,Math.PI,Math.PI*1.5);return s}
function face(w,h,r){const g=new THREE.ShapeGeometry(rrShape(w,h,r),12),pos=g.attributes.position,uv=g.attributes.uv;
  for(let i=0;i<pos.count;i++)uv.setXY(i,pos.getX(i)/w+.5,pos.getY(i)/h+.5);return g}
function slabGeo(w,h,r,d){const b=Math.min(.09,d/3),g=new THREE.ExtrudeGeometry(rrShape(w-2*b,h-2*b,r),{depth:d-2*b,bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:6,curveSegments:16});g.translate(0,0,-(d-2*b)/2);return g}
function tex(c){const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t}
function make3d(B){
  const p=B.pal,gl=document.createElement('canvas');
  const R=new THREE.WebGLRenderer({canvas:gl,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
  R.setPixelRatio(1);R.toneMapping=THREE.ACESFilmicToneMapping;R.toneMappingExposure=1.05;
  const S=new THREE.Scene(),cam=new THREE.PerspectiveCamera(35,9/16,.1,200),bin=[R];
  const own=o=>(bin.push(o),o);
  /* environment: soft boxes in their colours, so every edge reflects the brand */
  const env=new THREE.Scene();env.background=new THREE.Color(blend(p.deep,'#000000',.35));
  const panel=(col,k,x,y,z,w,h)=>{const m=new THREE.Mesh(own(new THREE.PlaneGeometry(w,h)),own(new THREE.MeshBasicMaterial({color:new THREE.Color(col).multiplyScalar(k),side:THREE.DoubleSide})));m.position.set(x,y,z);m.lookAt(0,0,0);env.add(m)};
  panel('#ffffff',5,-6,5,5,2,8);panel('#ffffff',2.5,0,9,1,9,3);panel(p.glowA,4,8,1,2,3,10);panel(p.B,3.5,-8,-2,-3,4,8);panel('#ffffff',1.4,4,3,9,1,7);panel(p.glowA,2,0,-8,4,10,3);
  const pm=new THREE.PMREMGenerator(R);const envT=own(pm.fromScene(env,.02));S.environment=envT.texture;pm.dispose();
  /* backdrop */
  const bg=mk(540,960),b=bg.getContext('2d');b.fillStyle=p.deep;b.fillRect(0,0,540,960);
  glow(b,430,230,430,p.glowA,.55);glow(b,40,640,420,p.B,.34);glow(b,300,900,380,p.glowA,.3);
  const back=new THREE.Mesh(own(new THREE.PlaneGeometry(1,1)),own(new THREE.MeshBasicMaterial({map:own(tex(bg)),toneMapped:false,depthWrite:false})));back.renderOrder=-10;
  back.position.z=-60;back.scale.set(.5625*2*60*Math.tan(17.5*Math.PI/180)*1.06,2*60*Math.tan(17.5*Math.PI/180)*1.06,1);cam.add(back);S.add(cam);
  /* light bars behind the glass */
  const bars=[];const rr_=rng(19);
  for(let i=0;i<7;i++){const col=new THREE.Color(i%3===2?'#ffffff':i%2?p.B:p.glowA);const m=new THREE.Mesh(own(new THREE.CapsuleGeometry(.05+rr_()*.07,2+rr_()*4,4,12)),own(new THREE.MeshBasicMaterial({color:col,toneMapped:false})));
    m.position.set(-6+i*2+(rr_()-.5),-1+(rr_()-.5)*6,-7-rr_()*4);m.rotation.z=-.5;S.add(m);bars.push(m)}
  /* the slab */
  const card=B.card,ar=card.c.width/card.c.height;
  let w=4.5,h=w/ar;if(h>4.6){h=4.6;w=h*ar}
  const stage=new THREE.Group();S.add(stage);const slab=new THREE.Group();stage.add(slab);
  const pad=.2,D=.52;
  const glassM=own(new THREE.MeshPhysicalMaterial({color:'#ffffff',metalness:0,roughness:.05,transmission:1,thickness:.9,ior:1.52,clearcoat:1,clearcoatRoughness:.04,envMapIntensity:1.7,attenuationColor:new THREE.Color(p.glowA),attenuationDistance:1.6,specularIntensity:1}));
  const glass=new THREE.Mesh(own(slabGeo(w+pad*2,h+pad*2,.34,D)),glassM);slab.add(glass);
  const cardC=mk(card.c.width,card.c.height),cc=cardC.getContext('2d');cc.drawImage(card.c,0,0);
  const cardT=own(tex(cardC));
  const screen=new THREE.Mesh(own(face(w,h,.17)),own(new THREE.MeshBasicMaterial({map:cardT,toneMapped:false})));screen.position.z=D/2+.006;slab.add(screen);
  /* light running along the front edge */
  const rim=rrShape(w+pad*2-.1,h+pad*2-.1,.3).getSpacedPoints(240).map(v=>new THREE.Vector3(v.x,v.y,D/2+.004));
  const rimM=new THREE.Mesh(own(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim,true),300,.014,8,true)),own(new THREE.MeshBasicMaterial({color:new THREE.Color(p.glowA).lerp(new THREE.Color('#ffffff'),.35),toneMapped:false})));slab.add(rimM);
  const sh=mk(512,128),sc=sh.getContext('2d');sc.fillStyle=lin(sc,0,0,512,0,[[.3,'rgba(255,255,255,0)'],[.47,'rgba(255,255,255,.07)'],[.5,'rgba(255,255,255,.22)'],[.53,'rgba(255,255,255,.07)'],[.7,'rgba(255,255,255,0)']]);sc.fillRect(0,0,512,128);
  const sheenT=own(tex(sh));sheenT.center.set(.5,.5);sheenT.rotation=-.5;
  const sheen=new THREE.Mesh(screen.geometry,own(new THREE.MeshBasicMaterial({map:sheenT,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false})));sheen.position.z=D/2+.012;slab.add(sheen);
  /* floor: shadow and mirror image */
  const floorY=-h/2-pad-.34;
  const fade=mk(4,256),fc=fade.getContext('2d');fc.fillStyle=lin(fc,0,0,0,256,[[0,'#000'],[.55,'#000'],[1,'#fff']]);fc.fillRect(0,0,4,256);
  const fadeT=own(new THREE.CanvasTexture(fade));
  const mirror=new THREE.Mesh(screen.geometry,own(new THREE.MeshBasicMaterial({map:cardT,alphaMap:fadeT,transparent:true,opacity:.42,toneMapped:false,depthWrite:false,side:THREE.DoubleSide})));
  const mir=new THREE.Group();mir.scale.y=-1;mir.position.y=2*floorY;mir.add(mirror);mirror.position.z=D/2;stage.add(mir);
  const so=mk(256,256),s2=so.getContext('2d');glow(s2,128,128,128,'#000000',.85);
  const shadow=new THREE.Mesh(own(new THREE.PlaneGeometry(w*1.7,3.4)),own(new THREE.MeshBasicMaterial({map:own(tex(so)),transparent:true,depthWrite:false})));shadow.rotation.x=-Math.PI/2;shadow.position.y=floorY+.01;stage.add(shadow);
  const ringM=own(new THREE.MeshBasicMaterial({color:new THREE.Color(p.glowA),transparent:true,opacity:.6,toneMapped:false,depthWrite:false}));
  const rings=[0,1].map(i=>{const m=new THREE.Mesh(own(new THREE.TorusGeometry(w*(.62+i*.2),.012+.004*i,8,120)),ringM);m.rotation.x=Math.PI/2;m.position.y=floorY;stage.add(m);return m});
  /* their logo as a thick tile floating in front */
  const echoes=[[-1,-.7,.5],[1,.8,.55]].map(([side,x,a])=>{const m=new THREE.Mesh(screen.geometry,own(new THREE.MeshBasicMaterial({map:cardT,transparent:true,opacity:a,toneMapped:false,depthWrite:false})));
    m.userData={side,x,a};stage.add(m);return m});
  const lc=mk(400,400);logoTile(lc.getContext('2d'),B,200,200,400,{shadow:false});
  const lg=new THREE.Group();
  const body=new THREE.Mesh(own(slabGeo(1.24,1.24,.3,.34)),own(new THREE.MeshPhysicalMaterial({color:p.A,roughness:.22,metalness:.15,clearcoat:1,envMapIntensity:1.2})));lg.add(body);
  const lf=new THREE.Mesh(own(face(1.12,1.12,.27)),own(new THREE.MeshBasicMaterial({map:own(tex(lc)),transparent:true,toneMapped:false})));lf.position.z=.176;lg.add(lf);stage.add(lg);
  /* glass beads and cubes drifting at different depths */
  const bits=[],r=rng(5);
  const gem=own(slabGeo(.36,.36,.1,.3)),ball=own(new THREE.SphereGeometry(.2,32,24));
  const mats=[p.A,p.B,'#ffffff'].map(col=>own(new THREE.MeshPhysicalMaterial({color:col,roughness:.08,metalness:.35,clearcoat:1,envMapIntensity:1.8})));
  for(let i=0;i<22;i++){const m=new THREE.Mesh(i%2?ball:gem,mats[i%3]);const side=i%4<2?-1:1;
    m.userData={x:side*(2.3+r()*2.2),y:-3.5+r()*7.5,z:-3.5+r()*6,s:.3+r()*.9,ph:r()*TAU,sp:.4+r()};if(m.userData.z>1)m.userData.s*=.65;S.add(m);bits.push(m)}
  const key=new THREE.DirectionalLight('#ffffff',1.6);key.position.set(-4,6,8);S.add(key);
  return{R,S,cam,gl,stage,slab,mir,echoes,sheenT,lg,bits,bars,rings,cardT,cc,cardC,w,h,pad,floorY,size:0,bin,
    dispose(){bin.forEach(o=>o!==R&&o.dispose&&o.dispose());R.dispose();R.forceContextLoss()}};
}
/* camera: [time, azimuth°, elevation°, distance, look-at y, look-at x] */
const KEYS=[[0,-27,8,13.8,.2,-.35],[1,-22,7,14.6,1.15,0],[2,-13,5,15.6,1.15,0],[2.25,30,10,15.2,1.1,0],[4.5,14,4,14.6,1.0,0],[4.8,-35,6,13.8,.9,-.15],[6.8,20,1,12.4,.75,.1],[7.3,8,9,17.2,.35,0],[9,-9,5,16.2,.3,0]];
function camAt(t){let i=0;while(i<KEYS.length-2&&t>KEYS[i+1][0])i++;const a=KEYS[i],b=KEYS[i+1];let u=P(t,a[0],b[0]);
  const span=b[0]-a[0];u=span<.6?eio(u):a[0]===4.8?mix(u,eio(u),.25):mix(u,1-Math.pow(1-u,2.2),.75);return a.map((v,j)=>mix(v,b[j],u))}
function render3d(o,B,t){
  const {cam,slab,lg}=o,[,az,el,dist,ly,lx]=camAt(t),a=az*Math.PI/180,e=el*Math.PI/180;
  const d=dist*(o.h<2.6?.94:1),ty=ly+.2+(o.h-3.2)*.12;
  cam.position.set(lx+d*Math.sin(a)*Math.cos(e),ty+d*Math.sin(e),d*Math.cos(a)*Math.cos(e));cam.lookAt(lx,ty,0);
  const k=spring(t+.14,9,5.5);
  slab.rotation.set(Math.sin(t*1.1)*.028,-.3*(1-k)+Math.sin(t*.9)*.07+(t>6.8?.5*(1-spring(t-6.8,9,6)):0),Math.sin(t*.7)*.012);
  slab.position.y=Math.sin(t*1.7)*.05+(t>6.8?-.0:0);
  /* opening: the screen rushes forward; a wide one starts larger */
  const hook=1-P(t,1.7,2.2);slab.position.z=t<2.2?mix(-2.6,1,eo(P(t,-.12,1)))*hook:0;
  slab.scale.setScalar(1+(o.h<3.4?.1:0)*hook);o.mir.position.z=slab.position.z;o.mir.scale.set(slab.scale.x,-1,1);
  for(const m of o.echoes){const u=m.userData,fade=B.hook&&u.side>0?0:(u.side>0?1-P(t,.1,.45):1)*(1-P(t,1.6,2.1));
    m.visible=fade>.01;m.material.opacity=u.a*fade;m.position.set(u.x*(1+t*.4),u.side*(o.h*.5+1.9+t*.25)+.2,-4.5+t*1.7)}
  o.sheenT.offset.x=.95-1.9*((t*.42+.22)%1);
  if(B.card.pan){const c=o.cc,cv=o.cardC,k_=B.card;c.drawImage(k_.c,0,0);drawCard(c,B,0,0,cv.width,t);o.cardT.needsUpdate=true}
  /* logo tile: orbits the top corner, then takes the stage */
  const end=spring(t-6.85,10,6),cx=t<4.5?o.w*.44:-o.w*.44;
  const bx=cx+Math.sin(t*1.9)*.12,by=(t<2?o.h/2+.1:t<4.5?-o.h/2+.05:o.floorY+.75)+Math.cos(t*2.2)*.1;
  lg.position.set(mix(bx,0,clamp(end,0,1.15)),mix(by,-o.h/2-.1,clamp(end,0,1.15)),mix(1.25,1.0,clamp(end)));
  lg.rotation.set(Math.sin(t*1.3)*.12,Math.sin(t*1.6)*.35+(1-spring(t+.1,8,5))*3+(t>6.85?(1-end)*TAU:0),Math.sin(t)*.06);
  const ls=(t<2?spring(t-.45,14,8):t<4.5?1:t<6.8?.72*spring(t-4.6,14,8):1)*(1+.1*clamp(end));lg.scale.setScalar(Math.max(.001,ls));
  for(const m of o.bits){const u=m.userData,burst=t>6.8?1+.25*spring(t-6.8,8,4):1;
    m.position.set(u.x*burst+Math.sin(t*u.sp+u.ph)*.25,u.y+((t*u.sp*.35)%2)*.0+Math.sin(t*u.sp*1.7+u.ph)*.3+t*.07*u.sp,u.z);m.rotation.set(t*u.sp+u.ph,t*u.sp*.7,u.ph);m.scale.setScalar(u.s)}
  o.bars.forEach((m,i)=>{m.position.x=-6+i*2+Math.sin(t*.6+i*1.7)*1.3});
  o.rings.forEach((r,i)=>{const s=1+.06*Math.sin(t*2+i*2)+.35*Math.exp(-3*((t%2.25)))*(i?1:.5);r.scale.setScalar(s)});
  o.R.render(o.S,cam);
}
function film3d(c,o,B,t,px){
  if(o.size!==px){o.size=px;o.R.setSize(px,Math.round(px*16/9),false)}
  render3d(o,B,t);c.drawImage(o.gl,0,0,W,H);
  const p=B.pal;
  c.globalAlpha=.25+.75*P(t,0,.6); /* the shading under the words arrives with them */
  c.fillStyle=lin(c,0,0,0,820,[[0,rgba(p.deep,.93)],[.55,rgba(p.deep,.62)],[1,rgba(p.deep,0)]]);c.fillRect(0,0,W,820);
  c.fillStyle=lin(c,0,1420,0,H,[[0,rgba(p.deep,0)],[1,rgba(p.deep,.85)]]);c.fillRect(0,1420,W,500);
  c.globalAlpha=1;
  const out=(a)=>{c.globalAlpha=1-P(t,a-.14,a)};
  if(t<2){const f=fit(B.hook||B.name,{w:940,h:B.hook?540:470,max:B.hook?200:240,min:70,lines:3,weight:900,lh:B.hook?1.06:1});out(2);
    block(c,f,540,Math.max(190,400-f.h/2),'#ffffff',t,B.hook?-.6:.22,{step:.09,shadow:.45});
    if(B.domain&&t>.95){const q=spring(t-.95,16,9);c.save();c.translate(540,1600+(1-q)*200);pill(c,B.domain,0,0,860,44,'#ffffff',p.deep);c.restore()}}
  else if(t<4.5){const f=fit(B.lines[0],{w:930,h:520,max:160,min:54,lines:4,weight:900,lh:1.1});out(4.5);
    block(c,f,540,Math.max(200,450-f.h/2),'#ffffff',t,1.98,{step:.12,markLast:p.mark,markText:p.markInk,shadow:.45})}
  else if(t<6.8){const f=fit(B.lines[1],{w:930,h:470,max:132,min:50,lines:4,weight:900,lh:1.1});out(6.8);
    block(c,f,540,Math.max(200,430-f.h/2),'#ffffff',t,4.46,{step:.1,markLast:p.mark,markText:p.markInk,shadow:.45})}
  else{const f=fit(B.lines[2],{w:940,h:430,max:150,min:56,lines:4,weight:900,lh:1.06});
    block(c,f,540,Math.max(180,390-f.h/2),'#ffffff',t,6.76,{step:.1,shadow:.5});
    if(B.domain&&t>7.5){const q=spring(t-7.5,16,8);c.save();c.translate(540,1640+(1-q)*260);const s=1+.02*Math.sin(t*TAU*2);c.scale(s,s);pill(c,B.domain,0,0,900,58,p.A,p.onA);c.restore()}
    confetti(c,B,540,1100,t-7.2,31,60)}
  c.globalAlpha=1;
  for(const x of CUTS){const q=Math.abs(t-x-.02);if(q<.14){c.fillStyle=rgba(blend(p.glowA,'#ffffff',.6),.28*Math.pow(1-q/.14,2));c.fillRect(0,0,W,H)}}
}

/* ---------- over the AI opening clip: the hook and who it is, in the film's own type ---------- */
function overlay(c,B,t,hook){
  const p=B.pal;
  c.fillStyle=lin(c,0,0,0,860,[[0,'rgba(8,7,11,.66)'],[.6,'rgba(8,7,11,.34)'],[1,'rgba(8,7,11,0)']]);c.fillRect(0,0,W,860);
  c.fillStyle=lin(c,0,1330,0,H,[[0,'rgba(8,7,11,0)'],[1,'rgba(8,7,11,.62)']]);c.fillRect(0,1330,W,H-1330);
  const f=fit(hook||B.name,{w:920,h:470,max:178,min:70,lines:4,weight:900,lh:1.1});
  block(c,f,540,Math.max(210,450-f.h/2),'#ffffff',t,-.6,{step:.1,markLast:p.mark,markText:p.markInk,shadow:.55});
  const nf=fit(B.name,{w:600,max:56,min:34,lines:1,weight:800}),line=nf.lines[0]||'',tot=104+24+width(line,nf.size,800),x=540-tot/2,y=1530;
  logoTile(c,B,x+52,y,104);c.save();setType(c,nf.size,800,line);c.fillStyle='#fff';c.textAlign='left';c.textBaseline='middle';c.shadowColor='rgba(0,0,0,.6)';c.shadowBlur=18;c.fillText(line,x+128,y+2);c.restore();
}

/* ---------- while we read: their domain assembles itself ---------- */
function reading(c,t,domain){
  const d=String(domain||'your app'),pink='#ff2d55';
  c.fillStyle='#0d0b11';c.fillRect(0,0,W,H);
  glow(c,540+Math.sin(t*1.5)*200,720,850,pink,.42);glow(c,540-Math.sin(t*1.2)*260,1500,760,'#7b3cff',.28);
  c.save();c.translate(540,900);for(let i=0;i<6;i++){const s=((i/6+t*.33)%1),r=240+s*900;c.strokeStyle=rgba('#ffffff',.13*(1-s));c.lineWidth=4;rr(c,-r/2,-r/2,r,r,r*.26);c.stroke()}c.restore();
  const f=fit(d,{w:900,max:170,min:54,lines:3,weight:900,lh:1.12});
  const r=rng(9);const top=900-f.h/2;
  f.lines.forEach((line,li)=>{const gs=graphemes(line),total=width(line,f.size,900);let x=540-total/2,acc='';
    const whole=isRTL(line)||/[\u0900-\u0dff]/.test(line);
    (whole?[line]:gs).forEach((g,i)=>{const w=width(acc+g,f.size,900)-width(acc,f.size,900);acc+=g;
      const k=spring(t-.05-(i+li*6)*.045,13,6.5),ox=(r()-.5)*1300,oy=(r()-.5)*1500,ro=(r()-.5)*4;
      const wave=Math.sin(t*5-i*.45)*12*P(t,1,1.5);
      c.save();c.translate(x+w/2+ox*(1-k),top+f.lh*(li+.5)+oy*(1-k)+wave);c.rotate(ro*(1-k));setType(c,f.size,900,g);c.textAlign='center';c.textBaseline='middle';
      c.globalAlpha=clamp(k*2);c.shadowColor=rgba(pink,.8);c.shadowBlur=34;c.fillStyle='#fff';c.fillText(g,0,0);c.restore();x+=w})});
  const sy=top-90+(f.h+180)*(.5-.5*Math.cos(t*2.6));c.fillStyle=lin(c,0,sy-60,0,sy+60,[[0,rgba(pink,0)],[.5,rgba(pink,.55)],[1,rgba(pink,0)]]);c.fillRect(60,sy-60,960,120);
  c.fillStyle='#fff';c.fillRect(60,sy-2,960,4);
  c.font=FONT(52,700);c.letterSpacing='-1px';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#d9d6e0';c.direction='ltr';
  c.fillText('Reading your page'+'.'.repeat(1+Math.floor(t*3)%3),540,1380);
}

/* ---------- public ---------- */
function create(canvas){
  const g=canvas.getContext('2d',{alpha:false});let B=null,three=null,seq=0;
  const base=()=>{g.setTransform(canvas.width/W,0,0,canvas.width/W,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';g.shadowColor='transparent';g.filter='none';g.imageSmoothingQuality='high'};
  const drop=()=>{if(three){three.dispose();three=null}};
  return{
    async setBrand(b){
      const me=++seq;const [logo,image]=await Promise.all([load(b.logo),load(b.image)]);if(me!==seq)return false;
      const clean=s=>String(s||'').replace(/\s+/g,' ').trim().slice(0,160);
      const name=clean(b.name)||clean(b.domain)||'Your app';
      const lines=[0,1,2].map(i=>clean((b.lines||[])[i]));
      lines[0]=lines[0]||clean(b.headline)||name;lines[1]=lines[1]||clean(b.description)||'See it in action';lines[2]=lines[2]||('Try '+name);
      const n={name,hook:clean(b.hook),domain:clean(b.domain),headline:clean(b.headline),lines,pal:palette(b.colors),logo:studyLogo(logo),image};
      n.tileInvert=true;n.card=pageCard(n);drop();B=n;return true;
    },
    async load3d(){await load3d()},
    get ready3d(){return!!THREE},
    seek(t,style){if(!B)return;t=clamp(t,0,DUR-1/FPS);base();
      if(style==='3d'&&THREE&&!this.failed3d){try{if(!three)three=make3d(B);film3d(g,three,B,t,canvas.width);return}catch(e){console.warn('3D failed, drawing 2D',e);this.failed3d=true;drop();base()}}
      film2d(g,B,t)},
    reading(t,domain){base();reading(g,t,domain)},
    /* draw over whatever is already on the canvas (the clip frame) */
    overlay(t,hook){if(!B)return;base();overlay(g,B,t,hook)},
    dispose(){drop()}
  };
}
window.AFEngine={create,logoColors,palette,contrast,DUR,FPS,W,H,CUTS};
})();
