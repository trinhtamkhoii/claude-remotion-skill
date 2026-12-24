/* "One feature": it climbs out of their app as a character and shows what it does with loose pieces.
   The pieces follow the words: messages, dates, documents, charts, search; anything else is tidied into a grid.
   0..c1 it climbs out (hook) · c1..c2 the pieces fly about, it winds up (line1) · c2 one snap and they are in order (line2) · cta · it climbs back in. */
(function(){
"use strict";
const K=window.AFTemplates.kit,{CX,DUR,TAU,clamp,mix,P,io,out,inn,back,wob,bump,kf,rng,blink,blend,rgba,rr,oval,lg}=K;
const FLOOR=1500,SY=975,SW=780,SH=550,BIG=1.18; /* the app window: centre, width, height */
const KINDS=[['chat',/messag|chat|inbox|e-?mail|repl|support|dm\b/i],['date',/calendar|schedul|book|meeting|appointment|shift|plan\b/i],
  ['chart',/chart|analytic|dashboard|metric|report|track|insight|revenue/i],['find',/search|find|discover|lookup|answer/i],['doc',/document|doc\b|docs\b|invoice|contract|form|note|write|content|proposal|quote/i]];

/* where the pieces end up, per kind: [x,y,w,h] around (0,0) */
const ORDER={
  chat:i=>[(i%2?70:-70),-300+i*86,420,70],
  date:i=>[-258+(i%4)*172,-190+Math.floor(i/4)*172,150,150],
  chart:i=>{const col=i%4,row=Math.floor(i/4),tall=[2,3,1,3][col];return row<tall?[-258+col*172,190-row*118,140,104]:null},
  find:i=>i===5?[0,-20,300,300]:[-276+(i%4)*184,-230+Math.floor(i/4)*200,160,170],
  doc:i=>i<1?[0,-25,430,480]:[0,-170+(i-1)*36,i%4===0?220:350,18],
  grid:i=>[-216+(i%3)*216,-236+Math.floor(i/3)*170,190,148]
};

function make(B,[c1,c2,c3]){
  const th=K.theme(B),T=th.T,B2=th.B2,set=K.backdrop(th,FLOOR-30),cta=K.pages(B.lines[2])[0]||B.name;
  const about=[B.story.feature,B.lines[0],B.lines[1],B.hook,B.story.mess].join(' '),kind=(KINDS.find(k=>k[1].test(about))||['grid'])[0];
  const name=K.label(B.story.feature);
  /* its name gets a moment of its own after it lands, when it does not fit beside the other words */
  const said=K.script([[B.hook||B.lines[0],-1,c1+.3],[B.hook?B.lines[0]:'',name?c1+1.2:c1+.4,c2+.55],[B.lines[1],c2+.65,c3+.55]]);
  const r=rng(77),n=kind==='chat'?7:kind==='date'?12:kind==='chart'?12:kind==='find'?12:kind==='doc'?12:9;
  const bits=Array.from({length:n},(_,i)=>({i,to:ORDER[kind](i),x:((i*.618)%1-.5)*720,y:-260+((i*.377+.13)%1)*520,a:(r()-.5)*1.9,ph:r()*TAU,col:[T.base,B2.base,'#ffd166','#7ee0c3'][i%4]})).filter(b=>b.to);

  /* the app window: their screenshot, else a plain interface with their logo */
  const art=document.createElement('canvas');art.width=SW;art.height=SH;{const g=art.getContext('2d');
    g.fillStyle='#fbfaff';g.fillRect(0,0,SW,SH);
    if(B.image){const s=Math.max(SW/B.image.width,(SH-64)/B.image.height);g.imageSmoothingQuality='high';g.drawImage(B.image,(SW-B.image.width*s)/2,64,B.image.width*s,B.image.height*s)}
    else{g.fillStyle=blend(B.pal.A,'#ffffff',.88);g.fillRect(0,64,190,SH);for(let i=0;i<5;i++){g.fillStyle=blend(B.pal.A,'#ffffff',i?.7:.25);rr(g,30,110+i*74,130,26,13);g.fill()}
      K.logoTile(g,B,300,180,130,{shadow:false});g.fillStyle='#dedbe8';rr(g,390,148,300,26,13);g.fill();rr(g,390,194,200,22,11);g.fill();
      for(let i=0;i<3;i++){g.fillStyle='#efedf6';rr(g,232+i*170,290,150,200,24);g.fill();g.fillStyle=i===1?B2.base:T.base;rr(g,254+i*170,314,60,60,18);g.fill();g.fillStyle='#d5d2e2';rr(g,254+i*170,400,104,18,9);g.fill();rr(g,254+i*170,434,76,18,9);g.fill()}}
    g.fillStyle='#e9e6f2';g.fillRect(0,0,SW,64);['#ff5f57','#febc2e','#28c840'].forEach((c,i)=>oval(g,40+i*38,32,11,11,c))}

  function screen(c,dim,glow){
    c.save();c.translate(CX,SY);
    c.fillStyle=rgba('#0c061c',.28);rr(c,-SW/2+6,-SH/2+28,SW,SH,34);c.fill();
    c.save();rr(c,-SW/2,-SH/2,SW,SH,34);c.clip();c.drawImage(art,-SW/2,-SH/2);if(dim>0){c.fillStyle=rgba(th.bg[1],.78*dim);c.fillRect(-SW/2,-SH/2,SW,SH)}c.restore();
    c.strokeStyle=glow>0?blend(T.lt,'#ffffff',glow*.6):'#cfcbdd';c.lineWidth=12+glow*14;rr(c,-SW/2,-SH/2,SW,SH,34);c.stroke();c.restore();
  }

  function piece(c,b,w,h,done){
    const rad=Math.min(w,h)*.22,face=kind==='doc'&&b.i>0?blend(T.base,'#ffffff',.3):'#ffffff';
    if(kind==='doc'&&b.i>0){ /* a torn scrap that becomes one line of the page */
      if(done<.5){c.fillStyle='rgba(12,6,28,.22)';rr(c,-w/2+4,-h/2+12,w,h,16);c.fill();c.fillStyle='#fff';rr(c,-w/2,-h/2,w,h,16);c.fill();c.fillStyle=b.col;rr(c,-w*.34,-h*.2,w*.68,h*.14,6);c.fill();c.fillStyle='#d3cfe1';rr(c,-w*.34,h*.1,w*.44,h*.14,6);c.fill()}
      else{c.fillStyle=b.i%4===1?b.col:'#c9c5d8';rr(c,-w/2,-h/2,w,h,h/2);c.fill()}return}
    c.fillStyle='rgba(12,6,28,.22)';rr(c,-w/2+4,-h/2+14,w,h,rad);c.fill();
    c.fillStyle=kind==='chart'?b.col:face;rr(c,-w/2,-h/2,w,h,rad);c.fill();c.strokeStyle=rgba('#2a2145',.18);c.lineWidth=4;c.stroke();
    if(kind==='chat'){const left=b.i%2===0;oval(c,(left?-1:1)*(w/2-38),0,22,22,b.col);c.fillStyle='#d3cfe1';rr(c,left?-w/2+78:-w/2+26,-13,w-130,11,5);c.fill();rr(c,left?-w/2+78:-w/2+26,9,(w-130)*.6,11,5);c.fill()}
    else if(kind==='date'){c.save();rr(c,-w/2,-h/2,w,h,rad);c.clip();c.fillStyle=b.col;c.fillRect(-w/2,-h/2,w,h*.27);c.restore();for(const s of[-1,1])oval(c,s*w*.22,-h/2+4,7,14,'#3a3154');c.fillStyle='#d3cfe1';rr(c,-w*.3,h*.02,w*.6,h*.09,6);c.fill();rr(c,-w*.3,h*.2,w*.4,h*.09,6);c.fill()}
    else if(kind==='chart'){c.fillStyle='rgba(255,255,255,.35)';rr(c,-w/2+14,-h/2+12,w-28,h*.22,10);c.fill()}
    else if(kind==='doc'){if(done>.5){K.logoTile(c,B,-w/2+72,-h/2+74,82,{shadow:false})}else{c.fillStyle='#d3cfe1';for(let i=0;i<3;i++){rr(c,-w*.34,-h*.2+i*h*.18,w*(i===2?.4:.68),h*.06,6);c.fill()}}}
    else{c.fillStyle=b.col;rr(c,-w*.34,-h*.32,w*.3,h*.3,12);c.fill();c.fillStyle='#d3cfe1';rr(c,-w*.34,h*.08,w*.68,h*.09,6);c.fill();rr(c,-w*.34,h*.24,w*.44,h*.09,6);c.fill()}
  }

  /* the character */
  function hero(c,h){
    const sxq=1/Math.sqrt(h.sy);
    c.save();c.translate(h.x,h.y);c.scale(h.k*BIG,h.k*BIG);
    for(const s of[-1,1]){const lift=s>0?h.leg:0;K.limb(c,s*78,-100,s*96,-60-lift*60,s*92+lift*30,-20-lift*90,40,T);oval(c,s*108+lift*34,-14-lift*92,56,27,T.line);oval(c,s*108+lift*34,-20-lift*92,48,21,T.base)}
    c.rotate(h.rot);c.scale(sxq,h.sy);
    const hs=h.hands.map(([x,y,g],i)=>{const s=i?1:-1;K.limb(c,s*150,-220,s*Math.max(215,Math.abs(x)*.75),(y-220)/2+44,x,y,40,T);return[x,y,g,s]});
    c.save();c.translate(0,-240);K.slab(c,350,320,108,T,26);
    c.save();c.translate(0,-58);K.eyes(c,{gap:136,r:52,lx:h.lx,ly:h.ly,open:h.open,happy:h.happy,lid:T.base,line:T.face,iris:'#3a2a78'});K.brows(c,{gap:136,y:-74,w:66,tilt:h.tilt,up:h.up,col:T.face,th:18});c.restore();
    if(h.happy>.5)for(const s of[-1,1])oval(c,s*138,8,30,17,rgba('#ff7aa8',.55));
    c.save();c.translate(0,26);K.mouth(c,{w:76,curve:h.curve,open:h.mo,col:T.face});c.restore();
    if(h.name)K.tag(c,name,0,142,310,1,0,2,'#ffffff',K.INK);else K.logoTile(c,B,0,104,92,{shadow:false});c.restore();
    for(const[x,y,g,s]of hs)K.hand(c,x,y,42,T,{flip:-s,grip:g,a:-Math.PI/2+s*.55});
    c.restore();
  }

  /* the climb, as a function of time around 0: the first beat, and with t-9 the way back to it */
  const hop=c1-.85;
  function climb(t){
    const bob=Math.sin(t*5),k=io(P(t,hop,hop+.55));
    const h={x:CX+160,y:SY+SH/2+66+bob*8,k:.78,sy:1+bob*.04,rot:-.1+bob*.02,leg:1,lx:-.3,ly:.5,open:blink(t,.75),happy:0,tilt:0,up:14,curve:.7,mo:bump(t,.3,.2)*.6,
      hands:[[-200,-70,1],[235,-330+Math.sin(t*9)*40,0]]};
    K.feel(B,h);
    const crouch=bump(t,hop-.06,.11);h.sy-=crouch*.24;h.y+=crouch*26;
    if(k>0){h.x=mix(h.x,CX,k);h.y=mix(h.y,FLOOR,k)-Math.sin(k*Math.PI)*210;h.k=mix(.78,1,k);h.rot=mix(h.rot,0,k)+Math.sin(k*Math.PI)*.16;h.leg=1-k;h.sy+=Math.sin(k*Math.PI)*.2;h.lx=0;h.ly=mix(.5,0,k);
      h.hands=[[mix(-200,-250,k),mix(-70,-200,k),1-k],[mix(235,250,k),mix(-330,-200,k),0]]}
    const u=t-hop-.55;
    if(u>0){h.sy+=-bump(u,.02,.07)*.34+wob(u-.08,3,6)*.14;const tada=back(P(u,.1,.4));h.hands=[[mix(-250,-290,tada),mix(-200,-330,tada),0],[mix(250,290,tada),mix(-200,-330,tada),0]];h.curve=1;h.happy=u>.28?1:0;h.mo=.7*tada}
    return h;
  }

  function pose(t){
    if(t<c1)return climb(t);
    const h=climb(c1),mid=io(P(t,c1,c1+.35));Object.assign(h,{x:CX,y:FLOOR,k:1,rot:0,leg:0});
    const eye=kf(t,[[c1,[0,0]],[c1+.3,[-.9,-.8]],[c1+.8,[.9,-.9]],[c1+1.3,[-.7,-1]],[c2-.55,[0,0]],[c2,[0,-.9]],[c2+.5,[.3,-1]],[c3,[0,0]]]);
    Object.assign(h,{lx:eye[0],ly:eye[1],happy:0,curve:mix(1,.2,mid),mo:0,up:mix(14,0,mid),open:blink(t,c1+1.1,c2-.3,c3-.2),sy:1+Math.sin(t*4)*.012});
    h.hands=[[mix(-290,-215,mid),mix(-330,-110,mid),0],[mix(290,215,mid),mix(-330,-110,mid),0]];
    const wind=io(P(t,c2-.6,c2-.28)),snap=out(P(t,c2,c2+.14));
    if(wind>0){h.sy-=wind*.2*(1-snap);h.tilt=1.1*wind*(1-snap);h.curve=mix(h.curve,-.1,wind);h.hands=[[mix(-215,-40,wind),mix(-110,-170,wind),wind],[mix(215,40,wind),mix(-110,-170,wind),wind]]}
    if(snap>0){h.sy+=snap*.18*(1-P(t,c2+.15,c2+.4))+wob(t-c2-.3,3,6)*.08;h.hands=[[mix(-40,-300,snap),mix(-170,-390,snap),0],[mix(40,300,snap),mix(-170,-390,snap),0]];h.curve=1;h.mo=.8*(1-P(t,c2+.5,c2+.8));h.up=24;h.happy=t>c2+.3&&t<c2+1.2?1:0}
    /* settle, then present the button above */
    const show=io(P(t,c3,c3+.35));
    if(show>0){h.hands=[[mix(h.hands[0][0],-220,show),mix(h.hands[0][1],-100,show),0],[mix(h.hands[1][0],230,show),mix(h.hands[1][1],-420+Math.sin(t*10)*24,show),0]];Object.assign(h,{happy:t>c3+1&&t<c3+1.6?1:0,curve:1,mo:bump(t,c3+.6,.2)*.7,lx:kf(t,[[c3,0],[c3+.3,.3],[c3+.9,0]]),ly:kf(t,[[c3,0],[c3+.3,-1],[c3+.9,0]])})}
    /* and back into the app: exactly the first frame */
    const back0=io(P(t,DUR-.8,DUR-.12));
    if(t>DUR-1.05){const crouch=bump(t,DUR-.82,.11);h.sy-=crouch*.24;
      if(back0>0){const to=climb(t-DUR);for(const key of['x','y','k','sy','rot','leg','lx','ly','open','curve','mo','up','tilt'])h[key]=mix(h[key],to[key],back0);
        h.y-=Math.sin(back0*Math.PI)*190;h.happy=0;h.hands=h.hands.map((v,i)=>v.map((q,j)=>mix(q,to.hands[i][j],back0)))}}
    return h;
  }

  function draw(c,t){
    const h=pose(t),stage=io(P(t,c1-.15,c1+.25))*(1-io(P(t,DUR-1,DUR-.55))),shake=wob(t-c2-.05,9,8)*20+wob(t-c1+.3,8,10)*14;
    set(c);c.save();c.translate(0,shake);
    screen(c,stage,bump(t,.1,.35)+bump(t,DUR-.1,.35)+bump(t,c1-.7,.2));
    K.shadow(c,h.x,FLOOR+4,210*h.k*(1-clamp((FLOOR-h.y)/700,0,.6)),h.y>SY+SH/2+100?1:.3);
    /* the pieces burst out of the window, fly about, then fall into order at the snap and go home at the end */
    bits.forEach(b=>{
      const born=out(P(t,c1+.05+b.i*.03,c1+.45+b.i*.03)),go=back(P(t,c2+.02+b.i*.018,c2+.34+b.i*.018)),home=io(P(t,DUR-1.1+b.i*.012,DUR-.62+b.i*.012));
      if(born<=0||home>=1)return;
      const[tx,ty,tw,th2]=b.to,wobx=Math.sin(t*3.1+b.ph)*44,woby=Math.cos(t*2.6+b.ph*2)*40;
      let x=mix(0,b.x+wobx,born),y=mix(0,b.y+woby,born),a=b.a+Math.sin(t*2+b.ph)*.5,w=kind==='chart'?140:kind==='doc'?(b.i?150:230):170,hh=kind==='chart'?104:kind==='doc'?(b.i?104:270):kind==='chat'?70:140;
      if(kind==='chat')w=300;
      x=mix(x,tx,go);y=mix(y,ty,go);a=mix(a,0,go);w=mix(w,tw,go);hh=mix(hh,th2,go);
      if(kind==='find'){const lit=b.i===5?io(P(t,c2+.75,c2+1.1)):0,fade=b.i===5?0:io(P(t,c2+.75,c2+1.1));w*=1+wob(t-c2-1.1,3,6)*.1*lit;c.globalAlpha=1-fade*.62}
      else c.globalAlpha=1;
      const shrink=1-home;c.save();c.translate(CX+mix(x,0,home),SY+mix(y,0,home));c.rotate(a);c.scale(born*shrink,born*shrink);piece(c,b,w,hh,go);c.restore();c.globalAlpha=1;
    });
    /* the name replaces the logo on its belly while the words on screen leave room */
    if(name){const now=t>=DUR-.45?said[0]:said.find(x=>t>=x[1]&&t<x[2]),card=t>=c3+.6&&t<DUR-.55?K.words(cta)+K.words(B.name)+1:0;
      h.name=(t<c2||t>=c3+.55)&&(now?K.words(now[0]):card)+K.words(name)<=7}
    hero(c,h);
    K.pow(c,CX,SY+SH/2-20,t-.02,th.ink,90);K.pow(c,h.x,FLOOR-60,t-hop-.56,th.ink,190);K.pow(c,CX,SY,t-c2-.08,th.ink,330);
    K.burst(c,CX,SY-60,t-c2-.22,[th.ink,T.base,B2.base],8,34);
    c.restore();
    said.forEach(([x,from,to])=>K.caption(c,th,x,t,from,to,{y:370}));
    K.endcard(c,B,th,cta,t,c3+.6,DUR-.55);
    if(said[0])K.caption(c,th,said[0][0],t,DUR-.45,DUR+1,{y:370});
  }
  return{draw,cues:[[.04,'pop',1],[.35,'squeak',.6],[hop-.08,'creak',.7],[hop,'whoosh',.9],[hop+.56,'knock',1],[hop+.8,'chime',.7],[c1+.06,'whoosh',1],
    ...bits.slice(0,7).map((b,i)=>[c1+.2+i*.07,'pop',.45]),[c2-.55,'creak',.8],[c2,'click',1.2],...bits.slice(0,8).map((b,i)=>[c2+.2+i*.05,'tick',.8]),[c2+.62,'chime',1],
    ...(kind==='find'?[[c2+1.1,'pop',1]]:[]),[c3+.6,'rise',.8],[c3+1.35,'click',.8],[DUR-.8,'whoosh',.9],[DUR-.14,'pop',.8]]};
}
window.AFTemplates.add('story-feature',{label:'One feature, alive',make});
})();
