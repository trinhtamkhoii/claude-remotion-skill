/* Story templates: shared parts. Load after engine.js, before the three template files.
   AFTemplates.create(canvas,id) -> {setBrand(brand), seek(t), duration, cues, brand, dispose()}
   It also wraps AFEngine.create: a brand with brand.template = id is drawn by that template, so film.js needs no change for the picture.
   Every frame is a pure function of time; frame 9.0 s equals frame 0 (seamless loop). No images or fonts are fetched.
   All drawing code and sounds were written for this project. */
(function(){
"use strict";
const E=window.AFEngine,W=1080,H=1920,DUR=9,TAU=Math.PI*2,CX=520; /* CX: centre of the safe area (right 130 px stays clear) */
const list={};

/* ---------- time ---------- */
const{clamp,mix,P,rng,blend,lum,rgba,fit,setType,logoTile,rr,inkOn,lin}=E.kit,{contrast}=E;
const lg=(c,x0,y0,x1,y1,...s)=>lin(c,x0,y0,x1,y1,s.map((v,i)=>[i/(s.length-1),v]));
const io=u=>u<.5?4*u*u*u:1-Math.pow(-2*u+2,3)/2,out=u=>1-Math.pow(1-u,3),inn=u=>u*u*u;
const back=u=>u<=0?0:u>=1?1:1+2.9*Math.pow(u-1,3)+1.9*Math.pow(u-1,2);
const wob=(d,f=3,k=6)=>d<=0?0:Math.exp(-k*d)*Math.sin(d*f*TAU); /* a kick that dies out */
const bump=(t,at,w)=>Math.exp(-Math.pow((t-at)/w,2));
/* keyframes [[t,value,ease?]]; value is a number or an array */
function kf(t,k){if(t<=k[0][0])return k[0][1];for(let i=1;i<k.length;i++)if(t<=k[i][0]){const[a,v]=k[i-1],[b,w,e]=k[i],p=(e||io)((t-a)/((b-a)||1));
  return Array.isArray(v)?v.map((q,j)=>mix(q,w[j],p)):mix(v,w,p)}return k[k.length-1][1]}
const blink=(t,...at)=>1-at.reduce((m,a)=>Math.max(m,bump(t,a,.055)),0);

/* ---------- colour ---------- */
const INK='#17121f';
/* a character's body colours from one brand colour, still shaded when it is white or black */
function tones(c){const l=lum(c);return{base:c,
  lt:blend(c,'#ffffff',l<.05?.3:.34),dk:l>.7?blend(c,'#5b567a',.3):blend(c,'#0b0616',.34),
  line:l>.7?blend(c,'#3b3556',.55):blend(c,'#0b0616',l<.05?.6:.55),ink:inkOn(c),face:l<.06?'#cfcbe0':blend(c,'#0b0616',l>.7?.75:.65)}} /* face: brows, mouth, eye rims; stays visible on black */
/* the set: dark behind a colour that glows on dark, warm and light behind a dark colour */
function theme(B){
  const A=B.pal.A,dark=contrast(A,'#1b1730')>=3;
  const bg=dark?[blend('#2b2552',A,.12),blend('#120f24',A,.07),blend('#3a3266',A,.14)]:[blend('#fff6ea',A,.05),blend('#f3e2d6',A,.09),blend('#e2cdc4',A,.14)];
  const ink=dark?'#ffffff':INK;
  const mark=contrast(A,bg[0])>=1.8?A:ink;
  return{dark,bg,ink,mark,markInk:inkOn(mark),A,T:tones(A),B2:tones(contrast(B.pal.B,bg[2])>=1.5?B.pal.B:(dark?'#ffd166':'#3b6cf6'))};
}

/* ---------- text ---------- */
const seg=typeof Intl!=='undefined'&&Intl.Segmenter?new Intl.Segmenter():null;
const wseg=seg?new Intl.Segmenter(undefined,{granularity:'word'}):null;
const graphemes=s=>seg?Array.from(seg.segment(s),x=>x.segment):Array.from(s);
const CJK=/[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\u0e00-\u0e7f]/;
/* [{t, sp}]: words; scripts without spaces are cut by dictionary word, punctuation stays with its word */
function tokens(s){
  const o=[];
  for(const w of String(s||'').split(/\s+/).filter(Boolean)){
    if(!CJK.test(w)){o.push({t:w,sp:true});continue}
    const parts=wseg?Array.from(wseg.segment(w),x=>x.segment):graphemes(w);let first=true;
    for(const p of parts){if(!first&&/^[\p{P}\u3041-\u309f]+$/u.test(p)) /* Japanese: kana endings belong to the word before */o[o.length-1].t+=p;else{o.push({t:p,sp:first});first=false}}
  }return o;
}
const words=s=>tokens(s).filter(x=>/[\p{L}\p{N}]/u.test(x.t)).length;
const join=a=>a.map((x,i)=>(i&&x.sp?' ':'')+x.t).join('');
/* words a card must not end on: its sense runs into the next one */
const JOINING=/^(a|an|the|and|or|but|nor|so|to|of|in|on|at|for|with|without|from|by|as|than|that|which|who|when|while|if|because|your|our|my|their|its|no|not|is|are|be|into|about|over|after|before|every|another|any)$/i;
const joins=x=>JOINING.test(x.t.replace(/[^\p{L}]/gu,''))&&!/[.,;:!?]$/.test(x.t);
/* a whole line stays on one card (a customer's own line may run to 10 words); only longer text is split, never after a joining word */
function pages(s,max=10){const k=tokens(s),o=[];let i=0;
  while(k.length-i>max){const left=k.length-i;let e=i+Math.ceil(left/Math.ceil(left/max));while(e>i+2&&joins(k[e-1]))e--;o.push(join(k.slice(i,e)));i=e}
  if(i<k.length)o.push(join(k.slice(i)));return o}
/* one short centred line or two */
function text(c,f,x,y,col){setType(c,f.size,f.weight,f.lines.join(''));c.fillStyle=col;c.textAlign='center';c.textBaseline='middle';f.lines.forEach((l,i)=>c.fillText(l,x,y+(i-(f.lines.length-1)/2)*f.lh))}
/* the one line of words: lines pop up one by one, the last sits on the brand colour. t0..t1 = on screen */
function caption(c,th,txt,t,t0,t1,{y=350,max=124}={}){
  if(!txt||t<t0||t>t1)return;
  let f=fit(txt,{w:790,h:330,max,min:46,lines:3,lh:1.14});
  const weak=g=>g.lines.length>1&&tokens(g.lines[g.lines.length-1]).every(joins); /* never highlight only a joining word */
  for(let w=750;f.lines.length>1&&w>=470;w-=40){const g=fit(txt,{w,h:330,max,min:46,lines:3,lh:1.14});if(g.lines.length!==f.lines.length||g.size<f.size*.94){if(weak(f)){if(!weak(g))f=g;else continue}break}f=g} /* even lines: no lonely last word */
  const gone=inn(P(t,t1-.14,t1));
  setType(c,f.size,900,txt);c.textAlign='center';c.textBaseline='middle';
  f.lines.forEach((l,i)=>{const u=t-t0-i*.09,k=back(P(u,0,.3));if(u<0)return;
    const ly=y+(i-(f.lines.length-1)/2)*f.lh,hi=i===f.lines.length-1,m=c.measureText(l).width;
    c.save();c.translate(CX,ly-gone*40);c.scale(.6+.4*k,.6+.4*k);c.globalAlpha=clamp(u*12)*(1-gone);
    const mw=(m+56)*Math.max(.12,out(P(u,.06,.34))),marker=()=>rr(c,-(m+56)/2,-f.size*.62,mw,f.size*1.24,f.size*.26);
    if(hi){c.rotate(-.018);c.fillStyle=th.mark;marker();c.fill()}
    if(!hi){c.lineJoin='round';c.lineWidth=f.size*.14;c.strokeStyle=th.bg[0];c.strokeText(l,0,0)}
    c.fillStyle=th.ink;c.fillText(l,0,f.size*.03);
    if(hi){marker();c.clip();c.fillStyle=th.markInk;c.fillText(l,0,f.size*.03)} /* dark ink only over the marker */
    c.restore()});
}

/* ---------- shapes ---------- */
const oval=(c,x,y,rx,ry,col)=>{c.fillStyle=col;c.beginPath();c.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),0,0,TAU);c.fill()};
let shadowArt=null;
/* soft contact shadow (a sprite: canvas blur is too slow on phones) */
function shadow(c,x,y,rx,a=1){
  if(!shadowArt){shadowArt=document.createElement('canvas');shadowArt.width=shadowArt.height=128;const g=shadowArt.getContext('2d'),q=g.createRadialGradient(64,64,0,64,64,64);
    q.addColorStop(0,'rgba(12,6,28,.55)');q.addColorStop(.55,'rgba(12,6,28,.3)');q.addColorStop(1,'rgba(12,6,28,0)');g.fillStyle=q;g.fillRect(0,0,128,128)}
  if(a<=0||rx<=0)return;c.save();c.globalAlpha*=clamp(a);c.drawImage(shadowArt,x-rx,y-rx*.2,rx*2,rx*.4);c.restore();
}
/* a glossy rounded block, centred: thickness under it, light from the top left */
function slab(c,w,h,r,T,depth=26){
  c.fillStyle=T.line;rr(c,-w/2,-h/2+depth,w,h,r);c.fill();
  c.fillStyle=lg(c,-w*.25,-h/2,w*.2,h/2,T.lt,T.base,T.dk);rr(c,-w/2,-h/2,w,h,r);c.fill();
  c.lineWidth=5;c.strokeStyle=rgba(T.line,.5);c.stroke();
  c.save();c.clip();c.fillStyle=lg(c,0,-h/2,0,-h*.08,'rgba(255,255,255,.42)','rgba(255,255,255,0)');rr(c,-w/2+w*.06,-h/2+h*.05,w*.88,h*.36,r*.7);c.fill();c.restore();
  oval(c,-w/2+r*.62,-h/2+r*.45,Math.min(r*.22,26),Math.min(r*.12,14),'rgba(255,255,255,.75)');
}
/* a rubber arm or leg through a bend point */
function limb(c,x0,y0,mx,my,x1,y1,wide,T){
  c.lineCap='round';c.lineJoin='round';
  const path=(dx=0,dy=0)=>{c.beginPath();c.moveTo(x0+dx,y0+dy);c.quadraticCurveTo(mx+dx,my+dy,x1+dx,y1+dy);c.stroke()};
  c.strokeStyle=T.line;c.lineWidth=wide+10;path();c.strokeStyle=T.base;c.lineWidth=wide;path();c.strokeStyle=rgba(T.lt,.8);c.lineWidth=wide*.28;path(-wide*.18,-wide*.16);
}
/* mitten hand; grip 0 open .. 1 closed; a = which way the fingers point */
function hand(c,x,y,r,T,{a=-Math.PI/2,grip=0,flip=1}={}){
  c.save();c.translate(x,y);c.rotate(a+Math.PI/2);c.scale(flip,1);
  const ball=(bx,by,rx,ry,rot=0)=>{c.fillStyle=T.line;c.beginPath();c.ellipse(bx,by,rx+5,ry+5,rot,0,TAU);c.fill();c.fillStyle=T.base;c.beginPath();c.ellipse(bx,by,rx,ry,rot,0,TAU);c.fill()};
  ball(r*.85,-r*.05+grip*r*.3,r*.34,r*.56,.8-grip*.5);
  const len=1-grip*.55;[-.56,0,.56].forEach(i=>ball(i*r,-r*(.55+.3*len)+Math.abs(i)*r*.2,r*.3,r*(.3+.28*len)));
  ball(0,0,r*.95,r*.88);oval(c,-r*.32,-r*.36,r*.3,r*.18,rgba('#ffffff',.55));
  c.restore();
}
/* two eyes at (0,0), gap apart. look -1..1, open 0..1, happy 0..1 (closed arcs), lid = colour of the eyelids */
function eyes(c,{gap=170,r=62,lx=0,ly=0,open=1,happy=0,pupil=1,iris='#5a3df0',lid,line=INK,wet=0}={}){
  for(const s of [-1,1]){
    const x=s*gap/2;c.save();c.translate(x,0);
    if(open<.18&&happy<=.6){c.strokeStyle=line;c.lineWidth=r*.22;c.lineCap='round';c.beginPath();c.arc(0,-r*.3,r*.68,Math.PI*.2,Math.PI*.8);c.stroke();c.restore();continue}
    if(happy>.6){c.strokeStyle=line;c.lineWidth=r*.26;c.lineCap='round';c.beginPath();c.arc(0,r*.28,r*.66,Math.PI*1.14,Math.PI*1.86);c.stroke();c.restore();continue}
    oval(c,0,0,r+6,r*1.08+6,line);oval(c,0,0,r,r*1.08,'#ffffff');
    c.save();c.beginPath();c.ellipse(0,0,r,r*1.08,0,0,TAU);c.clip();
    const px=clamp(lx,-1,1)*r*.34,py=clamp(ly,-1,1)*r*.36,ir=r*.6*pupil;
    oval(c,px,py,ir,ir,iris);oval(c,px,py,ir*.66,ir*.66,'#120b22');
    oval(c,px-ir*.34,py-ir*.38,ir*.3,ir*.3,'#ffffff');oval(c,px+ir*.36,py+ir*.34,ir*.13,ir*.13,'#ffffff');
    if(wet>0)oval(c,px-ir*.1,py+ir*.55,ir*.55,ir*.18,rgba('#ffffff',.7*wet));
    const shut=1-clamp(open);
    if(shut>.01){const y=-r*1.2+shut*r*2.35;c.fillStyle=lid;c.fillRect(-r*1.2,-r*1.4,r*2.4,y+r*1.4);c.strokeStyle=line;c.lineWidth=8;c.beginPath();c.moveTo(-r*1.2,y-10);c.quadraticCurveTo(0,y+14,r*1.2,y-10);c.stroke()}
    if(happy>.01){c.fillStyle=lid;c.beginPath();c.ellipse(0,r*(2.2-happy*1.25),r*1.3,r*1.1,0,0,TAU);c.fill()}
    c.restore();c.restore();
  }
}
/* brows above the eyes: tilt>0 angry, tilt<0 worried; up raises them */
function brows(c,{gap=170,y=-100,w=84,tilt=0,up=0,col=INK,th=20}={}){
  c.strokeStyle=col;c.lineWidth=th;c.lineCap='round';
  for(const s of [-1,1]){const x=s*gap/2;c.beginPath();c.moveTo(x+s*w/2,y-up-tilt*26);c.quadraticCurveTo(x,y-up-14,x-s*w/2,y-up+tilt*26);c.stroke()}
}
/* mouth at (0,0). curve -1 frown .. 1 smile; open 0..1; grit shows teeth */
function mouth(c,{w=110,curve=.6,open=0,grit=0,col=INK}={}){
  c.lineCap='round';c.lineJoin='round';
  if(grit>.5){c.fillStyle='#ffffff';c.strokeStyle=col;c.lineWidth=9;rr(c,-w*.42,-20,w*.84,42,18);c.fill();c.stroke();c.lineWidth=4;c.beginPath();c.moveTo(-w*.4,1);c.lineTo(w*.4,1);
    for(let i=-1;i<=1;i++){c.moveTo(i*w*.2,-18);c.lineTo(i*w*.2,20)}c.stroke();return}
  if(open>.05){const h=open*w*.62,ww=w*(curve<0?.5:.9);c.beginPath();c.moveTo(-ww/2,0);c.quadraticCurveTo(0,-curve*16-(curve<0?h*.7:0),ww/2,0);c.quadraticCurveTo(0,h*1.7,-ww/2,0);c.closePath();c.fillStyle='#3a0d24';c.fill();
    c.save();c.clip();oval(c,0,h*.85,ww*.3,h*.38,'#ff6b8b');c.restore();c.strokeStyle=col;c.lineWidth=8;c.stroke();return}
  c.strokeStyle=col;c.lineWidth=13;c.beginPath();c.moveTo(-w/2,-curve*14);c.quadraticCurveTo(0,curve*38,w/2,-curve*14);c.stroke();
}
/* end sign-off under the action: the logo and the name, always (two lines if needed, else the address). The address goes under a short name while words allow */
function signoff(c,B,th,t,t0,y,used){
  const k=back(P(t,t0,t0+.35));if(k<=0)return;
  const dom=B.domain&&B.domain.toLowerCase()!==B.name.toLowerCase()?B.domain:'',cut=f=>!f||f.lines.join('').includes('…');
  const size=(s,max,min,lines,weight)=>s?fit(s,{w:640,h:150,max,min,lines,weight,lh:1.08}):null;
  let n=size(B.name,70,46,1,800);if(cut(n))n=size(B.name,56,30,2,800);
  if(cut(n))n=size(B.domain,48,22,2,800)||n;
  let d=n&&n.lines.length===1&&dom&&used+words(B.name)+1<=7?size(dom,40,26,1,600):null;if(cut(d))d=null;
  const wide=f=>{if(!f)return 0;setType(c,f.size,f.weight,f.lines.join(''));return Math.max(...f.lines.map(l=>c.measureText(l).width))},tw=Math.max(wide(n),wide(d)),tot=120+(tw?28+tw:0);
  c.save();c.translate(CX,y+(1-k)*120);c.globalAlpha=clamp(k*2);
  logoTile(c,B,-tot/2+60,0,120,{shadow:false});
  if(n){const x=-tot/2+148+tw/2;text(c,n,x,d?-24:0,th.ink);if(d)text(c,d,x,36,rgba(th.ink,.72))}
  c.restore();
}
/* lines said one after the other: each [text, from, to] split into pages of seven words */
const script=list=>list.flatMap(([s,from,to])=>{const p=pages(s);return p.map((x,i)=>[x,from+i*(to-from)/p.length,from+(i+1)*(to-from)/p.length-.02])});
/* the call to action as a pressable button, with their name under it */
function endcard(c,B,th,cta,t,t0,t1){
  if(t<t0||t>t1)return;const f=fit(cta,{w:700,h:190,max:100,min:40,lines:2,lh:1.06}),h=f.h+96,u=t-t0,k=back(P(u,0,.35))*(1-inn(P(t,t1-.14,t1)));
  if(k<=.01)return;
  c.save();c.translate(CX,360);const press=1-bump(u,.75,.07)*.08;c.scale(k*press,k*press);
  slab(c,800,h,h*.42,th.T,18);text(c,f,0,2,th.T.ink);c.restore();
  signoff(c,B,th,t,t0+.2,360+h/2+110,words(cta));
}
/* the set, painted once per size */
function backdrop(th,floor){
  let art=null;
  return c=>{
    const cv=c.canvas;
    if(!art||art.width!==cv.width){art=document.createElement('canvas');art.width=cv.width;art.height=cv.height;const g=art.getContext('2d');g.scale(cv.width/W,cv.width/W);
      g.fillStyle=lg(g,0,0,0,floor,th.bg[0],th.bg[2]);g.fillRect(0,0,W,floor);
      const q=g.createRadialGradient(CX,floor-330,40,CX,floor-330,720);q.addColorStop(0,rgba(th.A,th.dark?.34:.2));q.addColorStop(1,rgba(th.A,0));g.fillStyle=q;g.fillRect(0,0,W,H);
      const r=rng(5);for(let i=0;i<9;i++){const w=90+r()*170,x=r()*W,y=620+r()*(floor-800);g.fillStyle=rgba(i%3?th.ink:th.A,.045);rr(g,x-w/2,y,w,w*(.4+r()*.5),30);g.fill()}
      g.fillStyle=lg(g,0,floor,0,H,th.bg[2],th.bg[1],th.bg[1]);g.fillRect(0,floor,W,H-floor);
      g.fillStyle=rgba('#ffffff',th.dark?.09:.5);g.fillRect(0,floor,W,6)}
    c.save();c.setTransform(1,0,0,1,0,0);c.drawImage(art,0,0);c.restore();
  };
}
function burst(c,x,y,age,cols,seed=3,n=46){
  if(age<=0||age>1.5)return;const r=rng(seed),q=(1-Math.exp(-4*age))/4;
  for(let i=0;i<n;i++){const a=r()*TAU,v=900+r()*1700;c.save();c.translate(x+Math.cos(a)*v*q,y+Math.sin(a)*v*q*.8+600*age*age);c.rotate(age*9*(r()-.5)+i);c.globalAlpha=1-P(age,.8,1.4);
    c.fillStyle=cols[i%cols.length];c.fillRect(-14,-7,28,15*Math.abs(Math.cos(age*10+i)));c.restore()}
}
/* short action lines around a point */
function pow(c,x,y,age,col,r=120){if(age<=0||age>.35)return;const u=age/.35;c.strokeStyle=col;c.lineWidth=16*(1-u);c.lineCap='round';
  for(let i=0;i<10;i++){const a=i/10*TAU+.3,r0=r+out(u)*110,r1=r0+70*(1-u);c.beginPath();c.moveTo(x+Math.cos(a)*r0,y+Math.sin(a)*r0);c.lineTo(x+Math.cos(a)*r1,y+Math.sin(a)*r1);c.stroke()}}

/* story.mess / story.feature: a short name shown on the pile or the character. Missing, over four words or too long = not shown */
const label=s=>{s=String(s||'').replace(/\s+/g,' ').trim();return s&&words(s)>0&&words(s)<=4&&graphemes(s).length<=28?s:''};
/* a name tag, popping in from t0 to t1 */
function tag(c,txt,x,y,w,t,t0,t1,bg,fg){
  const k=back(P(t,t0,t0+.25))*(1-inn(P(t,t1-.12,t1)));if(!txt||k<=.01||t>t1)return;
  const f=fit(txt,{w:w-40,h:104,max:52,min:26,lines:2,lh:1.08}),h=f.h+34;
  c.save();c.translate(x,y);c.rotate(-.035);c.scale(k,k);c.fillStyle='rgba(12,6,28,.3)';rr(c,-w/2+4,-h/2+10,w,h,22);c.fill();c.fillStyle=bg;rr(c,-w/2,-h/2,w,h,22);c.fill();c.lineWidth=5;c.strokeStyle='rgba(23,18,31,.35)';c.stroke();text(c,f,0,2,fg);c.restore();
}
/* story.mood: how the character feels at the start; laid over the first beat's face */
const MOODS={worried:{tilt:-1,curve:-.6},stubborn:{tilt:1,curve:-.5},tired:{tilt:-.4,curve:-.35,open:.55},hopeful:{tilt:-.35,curve:.45,up:14},smug:{tilt:.45,curve:.65,open:.7}};
const feel=(B,face)=>{const m=MOODS[B.story.mood];if(m)for(const k in m)face[k]=k==='open'?face.open*m.open:m[k];return face};

/* ---------- the engine interface ---------- */
const makeEngine=window.AFEngine.create;
function wrap(canvas,fixed){
  const base=makeEngine(canvas);let now=null,id=null,seq=0;
  const api=Object.create(null,Object.getOwnPropertyDescriptors(base));
  return Object.defineProperties(api,{
    setBrand:{value:async b=>{
      const me=++seq,want=fixed||(b&&b.template),T=list[want];
      if(!await base.setBrand(b)||me!==seq)return false;
      if(!T){now=null;id=null;return true}
      const B=base.brand;B.story=b.story||{};B.lines=[0,1,2].map(i=>String((b.lines||[])[i]||'').replace(/\s+/g,' ').trim().slice(0,160)||B.lines[i]);
      const cuts=Array.isArray(b.cuts)&&b.cuts.length===3&&b.cuts[0]>1.5&&b.cuts[0]<2.4&&b.cuts[2]<7?b.cuts:[2,4.4,6.5]; /* story beats land on the music's cuts */
      now=T.make(B,cuts);id=want;return true}},
    seek:{value:(t,style)=>{
      if(!now)return base.seek(t,style);
      const c=canvas.getContext('2d');t=((t%DUR)+DUR)%DUR;
      c.setTransform(canvas.width/W,0,0,canvas.width/W,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';c.shadowColor='transparent';c.filter='none';c.imageSmoothingQuality='high';
      c.save();now.draw(c,t);c.restore()}},
    cues:{get:()=>now?Object.assign(now.cues.slice(),{film:true}):null},
    template:{get:()=>id},
    duration:{get:()=>DUR},DUR:{value:DUR},
    brand:{get:()=>base.brand}
  });
}
window.AFEngine.create=canvas=>wrap(canvas);
window.AFTemplates={
  list,DUR,
  add(id,t){list[id]=t},
  create:(canvas,id)=>wrap(canvas,id),
  kit:{W,H,CX,DUR,TAU,clamp,mix,P,io,out,inn,back,wob,bump,kf,rng,blink,blend,rgba,lum,contrast,inkOn,tones,theme,INK,
    words,pages,script,feel,label,tag,endcard,fit,setType,logoTile,text,caption,rr,oval,lg,shadow,slab,limb,hand,eyes,brows,mouth,signoff,backdrop,burst,pow}
};
})();
