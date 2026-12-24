/* "Pain first": a mess rains down on a person until their app, a character in their colours with their logo, clears it in one move.
   0..c1 it piles up (hook) · c1..c2 buried; the app drops in and winds up (line1) · c2 one sweep into a neat stack (line2) · high five, cta ·
   it takes the stack away and the next mess is already falling: the first frame. */
(function(){
"use strict";
const K=window.AFTemplates.kit,{CX,DUR,TAU,clamp,mix,P,io,out,inn,back,wob,bump,kf,rng,blink,blend,rgba,rr,oval,lg}=K;
const DESK=1420,PX=405,HX=785,SX=190,N=36;

function make(B,[c1,c2,c3]){
  const th=K.theme(B),T=th.T,set=K.backdrop(th,DESK+90),cta=K.pages(B.lines[2])[0]||B.name;
  const mess=K.label(B.story.mess);
  /* the words on the pile get a moment of their own when they do not fit beside the other words */
  const said=K.script([[B.hook||B.lines[0],-1,mess?c1+.1:c1+.55],[B.hook?B.lines[0]:'',mess?c1+1.05:c1+.65,c2+.55],[B.lines[1],c2+.65,c3+.55]]);
  const skin=K.tones('#f4bd93'),hoodie=K.tones(T.base.toLowerCase&&K.contrast(B.pal.A,'#3fb6a8')<1.5?'#7a63d8':'#3fb6a8'),wood=K.tones(th.dark?'#8d6bb0':'#b98a68');
  /* every piece of the mess: where it lands and when. Nothing is in the air before -0.9 s, so the end can hand over to the start */
  const r=rng(31),items=Array.from({length:N},(_,i)=>{
    const late=i/N,x=PX+(r()-.5)*(300+430*(1-late*.6)),hill=Math.exp(-Math.pow((x-PX)/230,2));
    return{kind:i%9===4?'dot':['paper','note','mail','paper','note','cable','mug'][i%7],x,y:DESK-26-late*245*hill-r()*26,a:(r()-.5)*1.3,
      at:i<14?-.9+i*.06:-.02+Math.pow((i-14)/(N-14),.8)*(c1+.15),col:['#ffd84d','#ff8fb1','#8fe0ff','#b7f07a'][i%4],ph:r()*TAU,slot:i}});

  function piece(c,it,neat){
    const k=it.kind;c.lineJoin='round';c.lineCap='round';
    if(neat>.6){c.fillStyle='#d9d6e4';rr(c,-82,-9,164,24,8);c.fill();c.fillStyle=it.slot%3?'#ffffff':it.col;rr(c,-82,-14,164,22,8);c.fill();return}
    if(k==='paper'){c.fillStyle='#cfcbdc';rr(c,-70,-52,140,116,10);c.fill();c.fillStyle='#fff';rr(c,-70,-60,140,116,10);c.fill();c.fillStyle='#b9b4c9';for(let i=0;i<4;i++){rr(c,-52,-40+i*24,i===3?58:104,9,4);c.fill()}}
    else if(k==='note'){c.fillStyle=blend(it.col,'#403050',.25);rr(c,-58,-50,116,116,8);c.fill();c.fillStyle=it.col;rr(c,-58,-58,116,116,8);c.fill();c.strokeStyle='rgba(30,20,50,.35)';c.lineWidth=7;c.beginPath();c.moveTo(-34,-24);c.quadraticCurveTo(0,-36,30,-22);c.moveTo(-32,6);c.quadraticCurveTo(-4,-6,20,6);c.stroke()}
    else if(k==='mail'){c.fillStyle='#e9e2d4';rr(c,-72,-46,144,96,12);c.fill();c.strokeStyle='#8a7d6a';c.lineWidth=6;c.stroke();c.beginPath();c.moveTo(-68,-40);c.lineTo(0,12);c.lineTo(68,-40);c.stroke();oval(c,56,-40,24,24,'#ff3b4e')}
    else if(k==='cable'){c.strokeStyle='#241c33';c.lineWidth=15;c.beginPath();c.moveTo(-90,10);c.bezierCurveTo(-40,-90,10,80,40,0);c.bezierCurveTo(60,-50,0,-40,20,20);c.bezierCurveTo(40,60,80,30,92,-12);c.stroke();c.fillStyle='#d9d6e4';rr(c,80,-30,36,28,7);c.fill()}
    else if(k==='mug'){c.strokeStyle='#e8556a';c.lineWidth=16;c.beginPath();c.arc(40,0,28,-1.3,1.3);c.stroke();c.fillStyle='#ff6b7f';rr(c,-44,-48,88,100,18);c.fill();oval(c,0,-46,42,13,'#c23f55');oval(c,0,-46,32,8,'#4a2417')}
    else{oval(c,0,6,40,40,'#b81f33');oval(c,0,0,40,40,'#ff3b4e');c.fillStyle='#fff';rr(c,-6,-22,12,27,6);c.fill();oval(c,0,17,7,7,'#fff')}
  }
  /* where a piece is at time t (negative t = just before the loop starts) */
  function place(it,t){
    const u=t-it.at;if(u<0)return null;
    const fall=clamp(u/.55),land=u-.55;
    /* flung in from the sides, always under the words */
    const side=it.x<PX?-170:1220;
    let x=mix(side,it.x,out(fall)),y=mix(820+(it.slot%5)*45,it.y,fall*fall)-Math.sin(fall*Math.PI)*60,a=it.a+(1-fall)*(it.ph-3),sx=1+wob(land,3.5,9)*.3,sy=1-wob(land,3.5,9)*.3,neat=0;
    /* the one move: an arc over to the stack, lowest first */
    const go=io(P(t,c2+.02+it.slot*.006,c2+.42+it.slot*.008));
    if(go>0){const tx=SX+(it.slot%2?3:-3),ty=DESK-14-it.slot*11.5;x=mix(x,tx,go);y=mix(y,ty,go)-Math.sin(go*Math.PI)*(250+it.slot*3);a=mix(a,0,go)+Math.sin(go*Math.PI)*(it.slot%2?3:-3);neat=go;sx=mix(sx,1,go);sy=mix(sy,1,go)+wob(t-c2-.42-it.slot*.008,4,9)*.4}
    return{x,y,a,sx,sy,neat};
  }

  function person(c,t){
    const s=t>DUR-1?t-DUR:t; /* the end looks into the start */
    const p={dy:0,lx:0,ly:-.8,open:1,happy:0,tilt:-.9,up:6,curve:-.6,mo:0,arms:0,tipx:0};
    if(s<c1){const dive=io(P(s,c1-.7,c1-.1));p.dy=dive*70+bump(s,.45,.08)*18+bump(s,1.2,.08)*24;
      Object.assign(p,{lx:kf(s,[[0,.4],[.25,.4],[.4,-.7],[.95,-.6],[1.1,.8],[1.6,.1]]),ly:kf(s,[[0,-.9],[.4,-.7],[1.1,-1],[1.6,-.6]]),mo:s>1.4?.35:0,open:blink(s,.78)});K.feel(B,p)}
    else if(s<c2){Object.assign(p,{dy:128,curve:-.8,tilt:-.6,lx:kf(s,[[c1,-.8],[c1+.28,.8],[c1+.55,0],[c1+.7,.1],[c1+.85,1],[c2,1]]),ly:kf(s,[[c1,0],[c1+.7,-.9],[c1+.85,-.35]]),open:blink(s,c1+.62)*kf(s,[[c2-.3,1],[c2-.12,.5]]),up:s>c1+.8?22:0})}
    else{const rise=back(P(s,c2+.55,c2+1.05)),five=io(P(s,c3+.05,c3+.35))*(1-io(P(s,c3+.75,c3+1.05)));
      Object.assign(p,{dy:mix(128,-26,rise),lx:kf(s,[[c2,.9],[c2+.25,-.9],[c2+.8,-1],[c2+1.15,1],[c3+1,.6],[c3+1.3,0]]),ly:kf(s,[[c2,-.3],[c2+.3,-.7],[c2+.8,.1],[c2+1.1,0]]),
        tilt:kf(s,[[c2+.7,-.6],[c2+1.2,0]]),up:kf(s,[[c2,24],[c2+1,30],[c2+1.4,10]]),curve:kf(s,[[c2+.6,-.6],[c2+1.1,1]]),mo:kf(s,[[c2,.6],[c2+.5,0],[c2+1.15,0],[c2+1.35,.8]]),
        happy:s>c3+.32&&s<c3+1.15?1:0,open:blink(s,c2+.62,c2+.82),arms:io(P(s,c2+1.2,c2+1.5))*(1-io(P(s,c3-.2,c3+.05))),tipx:five})}
    if(t>DUR-1){const k=out(P(t,DUR-1,DUR-.55)),a={dy:-26,lx:0,ly:0,open:1,happy:0,tilt:0,up:10,curve:1,mo:.5,arms:0,tipx:0};
      for(const key in a)p[key]=mix(a[key],p[key],k)}
    return p;
  }

  function human(c,p,t){
    const y=DESK-260+p.dy,breathe=Math.sin(t*3.5)*4;
    /* body */
    c.save();c.translate(PX,DESK+10);c.scale(1,1-p.dy*.0009);c.fillStyle=hoodie.line;c.beginPath();c.roundRect(-190,-300,380,320,[170,170,40,40]);c.fill();c.fillStyle=lg(c,-140,-300,120,0,hoodie.lt,hoodie.base,hoodie.dk);c.beginPath();c.roundRect(-180,-292,360,310,[160,160,34,34]);c.fill();c.restore();
    /* head */
    c.save();c.translate(PX+Math.sin(t*2.1)*3,y-70+breathe);c.rotate(p.lx*.05);
    oval(c,0,-28,176,168,'#3a2418');
    for(const s of[-1,1])oval(c,s*156,14,30,38,skin.dk);
    oval(c,0,8,160,156,skin.line);const g=c.createRadialGradient(-50,-50,20,0,0,185);g.addColorStop(0,skin.lt);g.addColorStop(.7,skin.base);g.addColorStop(1,skin.dk);oval(c,0,4,154,150,g);
    c.fillStyle='#3a2418';c.beginPath();c.moveTo(-158,-10);c.bezierCurveTo(-170,-190,120,-240,160,-40);c.bezierCurveTo(100,-60,80,-100,60,-112);c.bezierCurveTo(10,-66,-90,-78,-158,-10);c.fill();oval(c,40,-168,46,34,'#3a2418');
    c.save();c.translate(0,-2);K.eyes(c,{gap:118,r:40,lx:p.lx,ly:p.ly,open:p.open,happy:p.happy,lid:skin.base,line:'#3a2418',iris:'#5b3a24'});K.brows(c,{gap:118,y:-62,w:66,tilt:p.tilt,up:p.up*.6,col:'#3a2418',th:16});c.restore();
    oval(c,0,44,17,13,skin.dk);
    c.save();c.translate(0,88);K.mouth(c,{w:70,curve:p.curve,open:p.mo,col:'#5a2a1c'});c.restore();
    for(const s of[-1,1])oval(c,s*105,52,26,15,rgba('#ff6f7d',.3));
    c.restore();
    if(t>c1-.8&&t<c2){const d=(t*1.3)%1;c.fillStyle=rgba('#8fd8ff',1-d);const sx=PX+168,sy=y-160+d*90;c.beginPath();c.moveTo(sx,sy-28);c.quadraticCurveTo(sx+24,sy+10,sx,sy+16);c.quadraticCurveTo(sx-24,sy+10,sx,sy-28);c.fill()}
  }
  function arms(c,p){
    for(const s of[-1,1]){
      let hx=PX+s*150,hy=DESK-30;
      hx=mix(hx,PX+s*260,p.arms);hy=mix(hy,DESK-520,p.arms);
      if(s>0){hx=mix(hx,638,p.tipx);hy=mix(hy,DESK-330,p.tipx)}
      const up=Math.max(p.arms,s>0?p.tipx:0);
      K.limb(c,PX+s*150,DESK-170+p.dy*.5,PX+s*(245+up*30),DESK-60-up*170,hx,hy,56,hoodie);
      K.hand(c,hx,hy,42,skin,{flip:-s,a:mix(Math.PI/2,-Math.PI/2+s*.3,up),grip:mix(.4,0,up)});
    }
  }

  /* the app: their colour, their logo */
  function hero(c,t){
    const inAt=c1+.32,land=c1+.72,leave=DUR-.95;
    if(t<inAt||t>DUR-.42)return;
    let x=HX,y=DESK,sy=1,rot=0,lx=-1,ly=.3,happy=0,curve=.6,mo=0,tilt=0;
    const hands=[[-200,-130,0],[200,-130,0]];
    if(t<land){const u=P(t,inAt,land);y=mix(-200,DESK,u*u);sy=1+u*.25}
    else{sy=1-bump(t,land+.02,.07)*.38+wob(t-land-.08,3,6)*.14}
    /* wind up, hold still, then the sweep */
    const wind=io(P(t,c2-.55,c2-.22)),swing=out(P(t,c2,c2+.2)),rest=io(P(t,c2+.55,c2+.85));
    if(wind>0){rot=mix(0,.3,wind);sy*=1-wind*.14;tilt=1.2*wind;curve=mix(.6,-.1,wind);
      hands[0]=[mix(-200,120,wind),mix(-130,-60,wind),wind];hands[1]=[mix(200,270,wind),mix(-130,-190,wind),wind]}
    if(swing>0){rot=mix(.3,-.24,swing)*(1-rest);sy=mix(.86,1.14,swing)*(1-rest)+rest+wob(t-c2-.2,3,6)*.07;mo=1-rest;curve=1;tilt=1.2*(1-swing);
      hands[0]=[mix(120,-330,swing),mix(-60,-240,swing)+Math.sin(swing*Math.PI)*-90,0];hands[1]=[mix(270,-120,swing),mix(-190,-300,swing),0];
      for(const i of[0,1]){hands[i]=[mix(hands[i][0],i?200:-200,rest),mix(hands[i][1],-130,rest),0]}}
    if(t>c2+.85){lx=kf(t,[[c2+.85,-1],[c2+1.2,-.2],[c2+1.6,-1]]);ly=0;happy=bump(t,c2+1.3,.2)>.5?1:0}
    const five=io(P(t,c3+.05,c3+.35))*(1-io(P(t,c3+.75,c3+1.05)));
    if(five>0){hands[0]=[mix(hands[0][0],638-HX+34,five),mix(hands[0][1],-336,five),0];rot=-.12*five;lx=-1;ly=-.4;happy=t>c3+.32?1:0;mo=.7*five}
    /* take the stack and jump out of frame */
    const reach=io(P(t,leave,leave+.22)),jump=inn(P(t,leave+.25,DUR-.42));
    if(reach>0){const crouch=bump(t,leave+.22,.09);sy*=1-crouch*.28;mo=0;happy=0;curve=1;lx=-1;ly=.4;hands[0]=[mix(hands[0][0],SX-HX+90,reach),mix(hands[0][1],-190,reach),1];y-=Math.sin(Math.min(1,jump*1.6)*Math.PI)*150;sy+=jump*.12;x-=jump*1250}
    K.shadow(c,x,DESK+6,170*(1-jump));
    c.save();c.translate(x,y);
    for(const s of[-1,1]){K.limb(c,s*70,-90,s*88,-55,s*84,-18,34,T);oval(c,s*98,-12,50,24,T.line);oval(c,s*98,-18,42,19,T.base)}
    const sxq=1/Math.sqrt(sy);c.rotate(rot);c.scale(sxq,sy);
    const hs=hands.map(([hx,hy,g],i)=>{const s=i?1:-1;K.limb(c,s*135,-215,s*Math.max(190,Math.abs(hx)*.7),(hy-215)/2+40,hx,hy,36,T);return[hx,hy,g,s]});
    c.save();c.translate(0,-228);K.slab(c,330,310,104,T,24);
    c.save();c.translate(0,-62);K.eyes(c,{gap:122,r:45,lx,ly,happy,lid:T.base,line:T.face,open:blink(t,c2+1.05,c3+1.5),iris:'#3a2a78'});K.brows(c,{gap:122,y:-66,w:60,tilt,col:T.face,th:17});c.restore();
    c.save();c.translate(0,8);K.mouth(c,{w:66,curve,open:mo,col:T.face});c.restore();
    K.logoTile(c,B,0,88,108,{shadow:false});c.restore();
    for(const[hx,hy,g,s]of hs)K.hand(c,hx,hy,38,T,{flip:-s,grip:g,a:-Math.PI/2+s*.5});
    c.restore();
  }

  function draw(c,t){
    const landShake=wob(t-c1-.72,8,9)*22+wob(t-c2-.04,9,8)*18+wob(t-c3-.34,9,10)*10;
    const s=t>DUR-1?t-DUR:t,p=person(c,t);
    set(c);c.save();c.translate(CX,DESK+landShake);c.scale(1.14,1.14);c.translate(-CX,-DESK);
    human(c,p,t);
    /* desk */
    c.fillStyle=wood.line;rr(c,20,DESK+12,1040,104,30);c.fill();c.fillStyle=lg(c,0,DESK-4,0,DESK+90,wood.lt,wood.base,wood.dk);rr(c,20,DESK-6,1040,96,28);c.fill();
    const lift=t>DUR-.7?0:inn(P(t,DUR-.7,DUR-.42));
    const put=(it,pos,dx=0,dy=0)=>{c.save();c.translate(pos.x+dx,pos.y+dy);c.rotate(pos.a);c.scale(pos.sx,pos.sy);piece(c,it,pos.neat);c.restore()};
    /* the new mess (negative time) and, until it is carried off, the stack */
    if(t>DUR-1){const jump=inn(P(t,DUR-.7,DUR-.42));if(t<DUR-.42)for(const it of items){const q=place(it,t-.001);if(q)put(it,q,-jump*1250,-Math.sin(Math.min(1,jump*1.6)*Math.PI)*150)}
      for(const it of items){const q=place(it,s);if(q)put(it,q)}}
    else for(const it of items){const q=place(it,t);if(q)put(it,q)}
    arms(c,p);
    hero(c,t);
    /* what is piling up, stuck on the pile whenever that keeps seven words or fewer on screen */
    if(mess){const now=said.find(x=>t>=x[1]&&t<x[2]),fits=!now||K.words(now[0])+K.words(mess)<=7;
      if(t>DUR-.45){if(K.words(said[0][0])+K.words(mess)<=7)K.tag(c,mess,PX,DESK+4,390,t,DUR-.4,DUR+1,'#ffd84d',K.INK)}
      else if(fits&&t<c2+.02){const from=K.words(said[0]?said[0][0]:'')+K.words(mess)<=7?-1:c1+.12;K.tag(c,mess,PX,DESK+4,390,t,from,c2+.02,'#ffd84d',K.INK)}}
    K.pow(c,HX,DESK-20,t-c1-.72,th.ink,150);K.pow(c,PX+40,DESK-200,t-c2-.03,th.ink,240);K.pow(c,648,DESK-340,t-c3-.34,th.ink,50);
    K.burst(c,SX,DESK-440,t-c2-.62,[th.ink,T.base,th.B2.base],4,26);
    c.restore();
    said.forEach(([x,from,to])=>K.caption(c,th,x,t,from,to));
    K.endcard(c,B,th,cta,t,c3+.65,DUR-.55);
    if(said[0])K.caption(c,th,said[0][0],t,DUR-.45,DUR+1);
  }
  return{draw,cues:[[.05,'knock',.6],[.3,'tick',.8],[.5,'tick',.7],[.75,'knock',.7],[1,'tick',.8],[1.2,'tick',.7],[1.4,'knock',.8],[1.65,'tick',.9],[c1-.1,'creak',.9],
    [c1+.34,'whoosh',.8],[c1+.72,'hit',.8],[c2-.55,'creak',.6],[c2,'whoosh',1.3],[c2+.06,'whoosh',.8],[c2+.46,'tick',.9],[c2+.54,'tick',.9],[c2+.62,'knock',.8],[c2+.66,'chime',1],
    [c2+1.35,'squeak',.5],[c3+.34,'knock',1],[c3+.36,'pop',.8],[c3+.65,'rise',.8],[c3+1.4,'click',.8],[DUR-.7,'whoosh',.8],[DUR-.3,'tick',.6]]};
}
window.AFTemplates.add('story-mess',{label:'Pain first',make});
})();
