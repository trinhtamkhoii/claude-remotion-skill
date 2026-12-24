/* "The button that won't let go": their call to action is a character that grabs the cursor and will not give it up.
   0..c1 tug of war (hook) · c1..c2 it escapes, gets caught mid air (line1) · c2..c3 puppy eyes (line2) · c3.. the click (cta) · loops back to the tug. */
(function(){
"use strict";
const K=window.AFTemplates.kit,{CX,DUR,TAU,clamp,mix,P,io,out,inn,back,wob,bump,kf,blink,rgba,rr,oval,lg}=K;
const FLOOR=1420,BW=640,BH=350;

function cursor(c,x,y,a,sx,sy,k){
  const P0=[[0,0],[0,300],[72,232],[122,348],[186,320],[136,206],[232,206]];
  c.save();c.translate(x,y);c.rotate(a);c.scale(k*sx,k*sy);c.translate(-80,-170);c.lineJoin='round';
  const path=(dx,dy)=>{c.beginPath();P0.forEach((p,i)=>i?c.lineTo(p[0]+dx,p[1]+dy):c.moveTo(p[0]+dx,p[1]+dy));c.closePath()};
  path(20,26);c.fillStyle=K.INK;c.fill();c.lineWidth=26;c.strokeStyle=K.INK;c.stroke();
  path(0,0);c.fillStyle=lg(c,0,0,200,330,'#ffffff','#f4f1fb','#cfc8e4');c.fill();c.lineWidth=16;c.stroke();
  c.restore();
}

function make(B,[c1,c2,c3]){
  const th=K.theme(B),T=th.T,set=K.backdrop(th,FLOOR),say=K.pages(B.hook||B.lines[0]),one=K.pages(B.lines[0]),two=K.pages(B.lines[1]),cta=K.pages(B.lines[2],7)[0]||B.name;
  const hook=B.hook?say[0]:one[0],first=B.hook&&B.lines[0].toLowerCase()!==B.hook.toLowerCase()?one[0]:one[1];
  /* the words said after the hook: [text, from, to]. The button shows their call to action only while that keeps seven words or fewer on screen, else their logo */
  const said=[];if(first)said.push([first,c1+.25,two.length?c2+.55:c3-.05]);
  if(two.length){const from=first?c2+.6:c1+.25,len=(c3-.05-from)/two.length;two.forEach((p,i)=>said.push([p,from+i*len,from+(i+1)*len-.02]))}
  const lab=K.fit(cta,{w:BW-90,h:150,max:92,min:34,lines:2,weight:900,lh:1.04});
  const click=c3+.42;

  /* the tug, as a function of time around 0: used for the first beat and, with t-9, for the way back into it */
  const tug=t=>{const pull=bump(t,.55,.17)+bump(t,1.3,.17)+(t>0?bump(t,c1-.06,.14)*1.25:0);
    return{x:CX+Math.sin(t*5.2)*34*(.4+pull),y:890-Math.min(1,pull)*80+Math.sin(t*9)*8,a:-.12+Math.sin(t*7.3)*.13,pull}};

  function pose(t){
    /* b: the button, h: the cursor, f: the face, arms: hand points */
    const b={x:CX,y:FLOOR-BH/2-70,sy:1,rot:0},h={x:CX,y:890,a:0,sx:1,sy:1,k:1},f={lx:0,ly:-.8,open:1,happy:0,tilt:.8,up:0,curve:-.4,mo:0,grit:0,pupil:1,wet:0},hands=[[0,0,1],[0,0,1]];
    const rest=(dx=0,dy=0)=>{hands[0]=[b.x-BW/2-40+dx,b.y+90+dy,0];hands[1]=[b.x+BW/2+40-dx,b.y+90+dy,0]};
    const grab=(g=1)=>{hands[0]=[h.x-92*h.sx,h.y+30,g];hands[1]=[h.x+92*h.sx,h.y+10,g]};
    const holding=s=>{const q=tug(s);Object.assign(h,{x:q.x,y:q.y,a:q.a,sy:1+q.pull*.14,sx:1-q.pull*.07});
      b.sy=1+q.pull*.17-bump(s,.3,.12)*.08-bump(s,1.05,.12)*.08;b.y-=q.pull*56;b.x=CX+(q.x-CX)*.45;b.rot=(q.x-CX)*.0012;
      Object.assign(f,{lx:(q.x-b.x)/120,ly:-.85,tilt:1,grit:q.pull>.35?1:0,curve:-.5,open:blink(s,.92)});K.feel(B,f);grab()};

    if(t<c1)holding(t);
    else if(t<c2){
      const u=t-c1,leap=c2-.42;
      /* it rips free and flies off; then it tries to sneak past */
      const fly=out(P(u,0,.4));
      if(u<.62){const q=tug(c1);h.x=mix(q.x,1280,fly);h.y=mix(q.y,430,fly);h.a=fly*2.6}
      else{const s=io(P(t,c1+.62,leap+.1));h.x=mix(1200,610,s);h.y=850+Math.sin(s*9)*26+bump(t,c1+1,.2)*40;h.a=-.55+Math.sin(t*3)*.05}
      b.sy=1-bump(t,c1+.06,.07)*.22+wob(u-.1,2.6,5)*.16;b.y+=0;
      const eye=kf(t,[[c1,[0,-.8]],[c1+.18,[.95,-.7]],[c1+.55,[.9,-.5]],[c1+.8,[-.9,0]],[c1+1.05,[1,-.6]],[leap,[.5,-.9]],[c2,[0,-.9]]]);
      Object.assign(f,{lx:eye[0],ly:eye[1],tilt:kf(t,[[c1,.2],[c1+.3,-.8],[c1+.9,-.3],[c1+1.15,1.1]]),up:kf(t,[[c1,30],[c1+.5,26],[c1+1,0]]),
        curve:-.5,mo:kf(t,[[c1,.75],[c1+.5,.5],[c1+.8,0],[leap,0],[leap+.15,.85],[c2,.5]]),open:blink(t,c1+.74,c1+.86)});
      rest(0,u<.6?-180*bump(u,.12,.18):0);
      /* crouch, jump, arms first */
      const crouch=bump(t,leap-.14,.13),air=P(t,leap,c2);
      b.sy-=crouch*.3;b.y+=crouch*70;
      if(air>0){const j=Math.sin(air*Math.PI*.5);b.y-=j*330;b.sy+=.28*Math.sin(air*Math.PI);b.rot=-.07*Math.sin(air*Math.PI);
        const reach=out(P(t,leap,c2-.12));hands[0]=[mix(hands[0][0],h.x-92,reach),mix(hands[0][1],h.y+30,reach),reach];hands[1]=[mix(hands[1][0],h.x+92,reach),mix(hands[1][1],h.y+10,reach),reach]}
    }else if(t<c3){
      /* lands hugging it, then lets it go and begs. Then holds still: the pause before the click */
      const u=t-c2,land=out(P(u,0,.3)),beg=io(P(u,.55,.85));
      b.y=mix(b.y-330,b.y,inn(P(u,0,.26)));b.sy=1-bump(u,.3,.08)*.3+wob(u-.34,3,6)*.1;
      h.x=mix(610,CX,land);h.y=mix(850,FLOOR-BH-200,inn(P(u,0,.28)));h.a=mix(-.55,-.1,land);h.sx=1+bump(u,.34,.08)*.16;h.sy=1-bump(u,.34,.08)*.16;
      grab();
      if(beg>0){h.y=mix(h.y,855,beg);h.x=mix(h.x,CX+190,beg);h.a=mix(h.a,-.5+Math.sin(t*2.4)*.04,beg);
        const chest=[b.x,b.y+218];hands[0]=[mix(hands[0][0],chest[0]-46,beg),mix(hands[0][1],chest[1],beg),1-beg*.7];hands[1]=[mix(hands[1][0],chest[0]+46,beg),mix(hands[1][1],chest[1],beg),1-beg*.7]}
      Object.assign(f,{lx:mix(0,.75,beg),ly:mix(-.2,-.75,beg),tilt:mix(.9,-1.15,beg),up:beg*10,curve:mix(.5,-.45,beg),pupil:1+beg*.34,wet:beg,open:blink(t,c2+1.45,c2+1.62),grit:u<.45?1:0});
    }else{
      const u=t-click,go=io(P(t,c3,click));
      h.x=mix(CX+190,CX+205,go);h.y=mix(855,b.y-BH/2-40,go)-bump(t,c3+.14,.09)*90;h.a=mix(-.5,-.2,go);h.k=1-bump(u,0,.07)*.14;
      rest(0,0);const chest=b.y+218;hands[0]=[CX-46,chest,.3];hands[1]=[CX+46,chest,.3];
      Object.assign(f,{lx:mix(.75,.5,go),ly:mix(-.75,-.9,go),tilt:-1,pupil:1.34,wet:1,curve:-.45,open:1});
      if(u>=0){
        const up=Math.sin(P(u,.16,.78)*Math.PI);b.sy=1-bump(u,.03,.09)*.34+up*.16-bump(u,.8,.08)*.16+wob(u-.84,3,7)*.07;b.y-=up*190;b.rot=Math.sin(u*9)*.035*Math.exp(-u);
        h.y=mix(b.y-BH/2-40,810,out(P(u,.1,.55)));h.x=mix(CX+205,CX+250,out(P(u,.1,.55)));
        const joy=out(P(u,.05,.3));hands[0]=[mix(CX-46,b.x-BW/2-30,joy),mix(chest,b.y-170+Math.sin(u*13)*36,joy),0];hands[1]=[mix(CX+46,b.x+BW/2+30,joy),mix(chest,b.y-170-Math.sin(u*13)*36,joy),0];
        Object.assign(f,{lx:0,ly:0,happy:u<1.05?1:0,tilt:0,up:24,curve:1,mo:.8,wet:0,pupil:1.1,open:blink(t,click+1.45)});
        if(u>1.05)Object.assign(f,{lx:kf(u,[[1.05,0],[1.4,.2]]),ly:0,mo:.25,up:8});
      }
    }
    /* the cursor tries to leave; the button snaps back into the first frame */
    const snap=t-DUR;
    if(t>DUR-1.05){
      const go=io(P(t,DUR-1.05,DUR-.45)),catchIt=out(P(t,DUR-.42,DUR-.16)),q=tug(Math.min(0,snap));
      const hy=mix(h.y,815,go),hxx=mix(h.x,CX+330,go); /* it sneaks off sideways, under the name */
      h.x=mix(hxx,q.x,catchIt);h.y=mix(hy,q.y,catchIt);h.a=mix(h.a,q.a,catchIt);h.sy=1+q.pull*.14;h.sx=1-q.pull*.07;
      const eye=out(P(t,DUR-.8,DUR-.68));Object.assign(f,{lx:mix(f.lx,(q.x-CX)/120,eye),ly:mix(f.ly,-.85,eye),happy:0,tilt:mix(f.tilt,1,eye),up:mix(f.up,0,eye),mo:mix(f.mo,0,eye),curve:mix(f.curve,-.5,eye),pupil:1,open:1});
      const start=K.feel(B,{tilt:1,curve:-.5,open:1,up:0});for(const k in start)f[k]=mix(f[k],start[k],eye);
      const coil=bump(t,DUR-.5,.09);b.sy-=coil*.24;b.y+=coil*50;
      if(catchIt>0){for(const i of[0,1]){hands[i]=[mix(hands[i][0],h.x+(i?92:-92),catchIt),mix(hands[i][1],h.y+(i?10:30),catchIt),catchIt]}
        b.sy=mix(b.sy,1+q.pull*.17,catchIt);b.y=mix(b.y,FLOOR-BH/2-70-q.pull*56,catchIt);b.x=mix(b.x,CX+(q.x-CX)*.45,catchIt);b.rot=mix(b.rot,(q.x-CX)*.0012,catchIt)}
    }
    return{b,h,f,hands};
  }

  return{
    cues:[[.05,'squeak',.8],[.52,'creak',.8],[1.27,'creak',.8],[c1,'pop',1],[c1+.04,'whoosh',.9],[c1+.7,'tick',.8],[c1+1.02,'tick',.6],[c2-.4,'whoosh',1],[c2,'knock',1],[c2+.3,'squeak',.7],
      [c2+1.45,'tick',.5],[click,'click',1],[click+.04,'chime',1],[click+.22,'pop',.8],[DUR-.8,'tick',.7],[DUR-.4,'whoosh',.8],[DUR-.17,'knock',.8]],
    draw(c,t){
      const{b,h,f,hands}=pose(t),squashX=1/Math.sqrt(b.sy),h2=BH*b.sy,w2=BW*squashX;
      const shake=wob(t-c2-.3,9,9)*16+wob(t-click,9,10)*20;
      set(c);c.save();c.translate(CX,FLOOR+shake);c.scale(1.2,1.2);c.translate(-CX,-FLOOR);
      K.shadow(c,b.x,FLOOR+10,330-clamp((FLOOR-BH/2-70-b.y)/3,0,130),1);
      /* feet */
      for(const s of[-1,1]){const fx=b.x+s*150,by=b.y+h2/2,air=Math.max(0,FLOOR-BH/2-70-b.y);K.limb(c,fx,by-30,fx+s*26,by+20,fx+s*20,Math.min(FLOOR-12,FLOOR-12-air*.9),38,T);oval(c,fx+s*34,Math.min(FLOOR,FLOOR-air*.9)-4,62,30,T.line);oval(c,fx+s*34,Math.min(FLOOR,FLOOR-air*.9)-10,54,24,T.base)}
      /* arms behind the body, hands drawn after the cursor so they hold it */
      hands.forEach(([x,y],i)=>{const s=i?1:-1,sx=b.x+s*(w2/2-40),sy=b.y-10,dist=Math.hypot(x-sx,y-sy);
        K.limb(c,sx,sy,sx+s*Math.max(70,260-dist*.32),(sy+y)/2+(y>sy?30:10),x,y,clamp(58-dist*.02,30,52),T)});
      c.save();c.translate(b.x,b.y);c.rotate(b.rot);c.scale(squashX,b.sy);
      K.slab(c,BW,BH,150,T,30);
      /* face, then the label under it */
      c.save();c.translate(0,-62);K.eyes(c,{gap:200,r:68,lx:f.lx,ly:f.ly,open:f.open,happy:f.happy,pupil:f.pupil,wet:f.wet,lid:T.base,line:T.face,iris:'#3a2a78'});
      K.brows(c,{gap:200,y:-96,up:f.up,tilt:f.tilt,col:T.face,th:24});c.restore();
      if(f.happy>.5)for(const s of[-1,1])oval(c,s*220,6,48,24,rgba('#ff7aa8',.55));
      c.save();c.translate(0,36);K.mouth(c,{w:96,curve:f.curve,open:f.mo,grit:f.grit,col:T.face});c.restore();
      /* the words on screen now or within a blink, so the label does not flicker between lines */
      const now=t>=DUR-.45||t<c1+.25?K.words(hook):Math.max(0,...said.filter(x=>t>=x[1]-.3&&t<x[2]+.3).map(x=>K.words(x[0])));
      if(now+K.words(cta)<=7)K.text(c,lab,0,118,T.ink);else K.logoTile(c,B,0,122,94,{shadow:false});
      c.restore();
      cursor(c,h.x,h.y,h.a,h.sx,h.sy,h.k*.82);
      hands.forEach(([x,y,g],i)=>K.hand(c,x,y,54,T,{grip:g,flip:i?-1:1,a:i?-Math.PI/2-.9*g:-Math.PI/2+.9*g}));
      K.pow(c,h.x,h.y,t-c2+.02,th.ink,150);K.pow(c,h.x-70,h.y-120,t-click,th.ink,90);
      K.burst(c,b.x,b.y-160,t-click-.02,[th.ink,T.base,th.B2.base,T.lt],9);
      c.restore();
      /* words */
      K.caption(c,th,hook,t,-1,c1-.02,{y:320});
      said.forEach(([p,from,to])=>K.caption(c,th,p,t,from,to,{y:320}));
      if(t<DUR-.55)K.signoff(c,B,th,t,click+.3,390,K.words(cta)*(t>=c3?1:0));
      K.caption(c,th,hook,t,DUR-.45,DUR+1,{y:320});
    }
  };
}
window.AFTemplates.add('story-button',{label:'The button that won’t let go',make});
})();
