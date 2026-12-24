/* Openings: six 5 s 3D stories drawn in the browser, starring the customer's own colours, logo, page and words.
   No paid model is involved. AFScenes.make(id, engine.brand) builds one:
   {cues, draw(g, t, hook), dispose()} paints second t (0..5) and the hook on a 9:16 2D canvas. Everything is a pure function of t. */
(function(){
"use strict";
const {clamp,mix,P,eo,ei,eio,spring,rng,mk,blend,lum,sat,rgba,fit,setType,logoTile,acc,inkOn,rr,glow,lin,load3d}=window.AFEngine.kit,{contrast}=window.AFEngine;
const W=1080,H=1920,TAU=Math.PI*2,PI=Math.PI,LEN=5;
const back=x=>x<=0?0:x>=1?1:1+2.7*Math.pow(x-1,3)+1.7*Math.pow(x-1,2);
const wob=(t,t0,f=4,d=7)=>t<t0?0:Math.exp(-(t-t0)*d)*Math.sin((t-t0)*f*TAU);
const hump=(t,a,b)=>Math.sin(P(t,a,b)*PI);
let T=null,R=null,env=null;

/* ---------- one renderer for the whole page ---------- */
async function load(){
  if(R)return;T=await load3d();if(R)return;
  const cv=document.createElement('canvas');
  R=new T.WebGLRenderer({canvas:cv,antialias:true,powerPreference:'high-performance'});
  cv.addEventListener('webglcontextlost',()=>{R=null;env=null});
  R.setPixelRatio(1);R.setSize(360,640,false);R.toneMapping=T.NeutralToneMapping;R.toneMappingExposure=1.16;R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;
  /* a photo studio: big soft boxes, so every edge gets a highlight */
  const s=new T.Scene();s.background=new T.Color('#3a3b44');
  const box=(k,x,y,z,w,h,c='#ffffff')=>{const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(k),side:T.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);s.add(m)};
  box(7,-6,6,5,4,8);box(4,6,7,3,3,6);box(3,0,10,-1,10,4);box(2,8,0,-4,4,9);box(1.6,-8,-1,-5,4,8);box(1,0,-8,3,12,5);
  const pm=new T.PMREMGenerator(R);env=pm.fromScene(s,.03).texture;pm.dispose();
}
const tex=c=>{const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t};
/* rounded box: a cube whose vertices are pushed onto a rounded shell */
function box(w,h,d,r=.1,s=4){
  r=Math.min(r,w/2,h/2,d/2);const n=s*2+1,g=new T.BoxGeometry(1,1,1,n,n,n).toNonIndexed(),p=g.attributes.position,q=g.attributes.normal,v=new T.Vector3(),m=new T.Vector3(),e=.5/n,b=[w/2-r,h/2-r,d/2-r];
  for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);m.set(v.x-Math.sign(v.x)*e,v.y-Math.sign(v.y)*e,v.z-Math.sign(v.z)*e).normalize();
    p.setXYZ(i,b[0]*Math.sign(v.x)+m.x*r,b[1]*Math.sign(v.y)+m.y*r,b[2]*Math.sign(v.z)+m.z*r);q.setXYZ(i,m.x,m.y,m.z)}
  return g;
}
/* scene, lights, floor and the helpers every story uses */
function world(B,{fov=32,area=12,floor=0,sun=[-6,13,9],sky,shade=.34}={}){
  const p=B.pal,shows=c=>contrast(c,'#ffffff')>=1.3,hero=[p.A,p.B].find(c=>sat(c)>.25&&shows(c))||(shows(p.A)?p.A:p.B),S=new T.Scene(),cam=new T.PerspectiveCamera(fov,9/16,.1,400);
  const two=sat(p.B)>.25&&p.B!==hero?p.B:blend(hero,'#ffffff',.55);
  const w={B,p,S,cam,hero,two,dark:blend(hero,'#000000',.38),tint:k=>blend(hero,'#ffffff',lum(hero)<.1?.55+.45*k:k),ink:'#12111a'};
  const bg=mk(270,480),c=bg.getContext('2d');
  if(sky)sky(c,w);else{c.fillStyle=lin(c,0,0,0,480,[[0,w.tint(.74)],[.55,w.tint(.48)],[1,w.tint(.8)]]);c.fillRect(0,0,270,480);glow(c,135,270,230,'#ffffff',.7)}
  S.background=tex(bg);S.environment=env;S.environmentIntensity=.72;
  const l=new T.DirectionalLight('#fffaf3',3.3);l.position.set(...sun);l.castShadow=true;l.shadow.mapSize.set(2048,2048);l.shadow.radius=5;l.shadow.bias=-.0005;l.shadow.normalBias=.02;
  Object.assign(l.shadow.camera,{left:-area,right:area,top:area,bottom:-area,near:.5,far:80});S.add(l,l.target);w.sun=l;
  const rim=new T.DirectionalLight(blend(two,'#ffffff',.4),2.2);rim.position.set(7,6,-9);S.add(rim);
  w.mat=(col,o={})=>new T.MeshPhysicalMaterial({color:col,roughness:.3,clearcoat:.8,clearcoatRoughness:.18,...o});
  w.flat=(col,o={})=>new T.MeshBasicMaterial({color:col,toneMapped:false,...o});
  w.mesh=(g,m,parent=S,x=0,y=0,z=0,shadow=true)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=shadow;parent.add(o);return o};
  w.group=(parent=S,x=0,y=0,z=0)=>{const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g};
  w.decal=(cv,dw,dh,parent,x,y,z)=>w.mesh(new T.PlaneGeometry(dw,dh),new T.MeshBasicMaterial({map:tex(cv),transparent:true,toneMapped:false}),parent,x,y,z,false);
  w.logo=()=>{const cv=mk(512,512);logoTile(cv.getContext('2d'),B,256,256,508,{shadow:false});return cv};
  if(floor!==null){const f=w.mesh(new T.PlaneGeometry(400,400),new T.ShadowMaterial({opacity:shade}),S,0,floor,0);f.rotation.x=-PI/2;f.castShadow=false}
  /* paper confetti thrown from a point */
  w.confetti=(n,seed)=>{const r=rng(seed),m=new T.InstancedMesh(new T.PlaneGeometry(.2,.32),new T.MeshStandardMaterial({color:'#fff',side:T.DoubleSide,roughness:.5}),n),q=[],o=new T.Object3D(),cols=[hero,two,'#ffffff',blend(hero,'#ffffff',.5)];
    for(let i=0;i<n;i++){const a=r()*TAU;q.push([Math.cos(a)*(1+r()*5),5+r()*8,Math.sin(a)*(1+r()*4)+1.5,r()*TAU,3+r()*9,.7+r()*.8]);m.setColorAt(i,new T.Color(cols[i%4]))}
    m.frustumCulled=false;S.add(m);
    return(t,x,y,z,s=1)=>{m.visible=t>0;if(t>0)q.forEach(([vx,vy,vz,ph,sp,k],i)=>{const d=(1-Math.exp(-1.6*t))/1.6;o.position.set(x+vx*d*s,y+(vy*d*1.5-3.2*t*t)*s,z+vz*d*s);o.rotation.set(ph+t*sp,ph*2+t*sp*.7,ph);o.scale.setScalar(k*s);o.updateMatrix();m.setMatrixAt(i,o.matrix)});m.instanceMatrix.needsUpdate=true}};
  w.look=(x,y,z,tx,ty,tz)=>{cam.position.set(x,y,z);cam.lookAt(tx,ty,tz)};
  return w;
}
/* cartoon eyes: white, pupil, two glints, and a dark line around so they read on any colour */
function eyePair(w,parent,{r=.47,gap=.72,x=0,y=0,z=0}={}){
  const black=w.mat(w.ink,{roughness:.12}),white=w.mat('#ffffff',{roughness:.2}),glint=w.flat('#ffffff');
  const e=[-1,1].map(s=>{const g=w.group(parent,x+s*gap,y,z),o=w.mesh(new T.SphereGeometry(r*1.09,32,24),black,g,0,0,-r*.05,false);o.scale.z=.36;
    w.mesh(new T.SphereGeometry(r,36,26),white,g,0,0,0,false).scale.z=.42;
    const pu=w.group(g),b=w.mesh(new T.SphereGeometry(r*.5,28,20),black,pu,0,0,0,false);b.scale.z=.45;
    w.mesh(new T.SphereGeometry(r*.16,12,10),glint,pu,-r*.17,r*.19,r*.21,false);w.mesh(new T.SphereGeometry(r*.075,10,8),glint,pu,r*.19,-r*.15,r*.21,false);return{g,pu,s}});
  return{e,set(lx,ly,size=1,open=1,wide=1){for(const q of e){q.g.scale.set(size,size*Math.max(.06,open),1);q.pu.position.set(lx*r*.36,ly*r*.32,r*.42);q.pu.scale.setScalar(wide)}}};
}
/* the arrow cursor as a thick object; the tip is its origin, the shaft points up */
function cursorMesh(w,k=1){
  const sh=new T.Shape(),a=157.5*PI/180;[[0,0],[0,-16.5],[4,-12.8],[6.8,-19.6],[10,-18.2],[7.1,-11.6],[12,-11.6]].forEach(([x,y],i)=>{const X=(x*Math.cos(a)-y*Math.sin(a))*.155*k,Y=(x*Math.sin(a)+y*Math.cos(a))*.155*k;i?sh.lineTo(X,Y):sh.moveTo(X,Y)});sh.closePath();
  const ex=(d,b,s)=>{const g=new T.ExtrudeGeometry(sh,{depth:d,bevelEnabled:true,bevelThickness:b,bevelSize:s,bevelSegments:4});g.translate(0,0,-d/2);return g};
  const g=w.group();w.mesh(ex(.34*k,.09*k,.07*k),w.mat('#ffffff',{roughness:.2}),g);w.mesh(ex(.2*k,.08*k,.2*k),w.mat(w.ink,{roughness:.2}),g);return g;
}
/* where a 3D point lands on the 1080x1920 frame */
const spot=(w,x,y,z)=>{const v=new T.Vector3(x,y,z).project(w.cam);return[(v.x+1)*540,(1-v.y)*960]};
function bubble(g,txt,x,y,t,a,b){
  if(t<a||t>b)return;const k=spring(t-a,20,11)*(1-P(t,b-.12,b));g.save();g.translate(x,y);g.scale(k,k);g.rotate(-.03);setType(g,74,900,txt);const w=g.measureText(txt).width+84;
  g.shadowColor='rgba(0,0,0,.35)';g.shadowBlur=26;g.shadowOffsetY=12;g.fillStyle='#fff';g.beginPath();g.moveTo(-26,-20);g.lineTo(-44,44);g.lineTo(34,-20);g.closePath();g.fill();rr(g,-w/2,-136,w,124,46);g.fill();g.shadowColor='transparent';
  g.fillStyle='#12111a';g.textAlign='center';g.textBaseline='middle';g.fillText(txt,0,-70);g.restore();
}
/* the hook: white with a dark edge, so it reads over any colour; there from the first frame */
function caption(g,w,hook,t){
  if(!hook)return;const f=fit(hook,{w:930,h:400,max:148,min:64,lines:3,weight:900,lh:1.06}),edge=blend(w.hero,'#06050a',.9),pop=lum(w.hero)>.42?w.hero:blend(w.hero,'#ffffff',.58);
  g.save();g.lineJoin='round';g.textAlign='center';g.textBaseline='middle';
  f.lines.forEach((l,i)=>{const k=spring(t+.45-i*.08,17,9);if(k<=0)return;g.save();g.translate(540,215+f.lh*(i+.5));const s=.8+.2*k;g.scale(s,s);setType(g,f.size,900,l);
    g.strokeStyle=edge;g.lineWidth=f.size*.2;g.shadowColor='rgba(0,0,0,.45)';g.shadowBlur=24;g.shadowOffsetY=10;g.strokeText(l,0,0);g.shadowColor='transparent';
    g.fillStyle=f.lines.length>1&&i===f.lines.length-1?pop:'#fff';g.fillText(l,0,0);g.restore()});
  g.restore();
}

/* ================= 1 the app icon nobody opens: it sits on a home screen, gets passed over, and grabs the cursor ================= */
function button(B){
  const w=world(B,{fov:35,floor:null,sun:[-5,9,13]}),{mat,mesh,group,hero}=w,V=(x,y,z)=>new T.Vector3(x,y,z),SZ=2.9,CY=-.3;
  const DARK=mat(w.dark),WHITE=mat('#ffffff'),BLACK=mat(w.ink,{roughness:.15});
  /* the home screen: a wall of quiet icons with ours in the middle */
  mesh(new T.PlaneGeometry(60,60),mat(w.tint(.66),{roughness:.8,clearcoat:0}),w.S,0,0,-1.15);
  const glyph=k=>{const cv=mk(256,256),c=cv.getContext('2d');c.fillStyle=c.strokeStyle='rgba(18,17,26,.34)';c.lineWidth=20;c.lineCap='round';c.beginPath();
    if(k===0){c.arc(128,128,62,0,TAU);c.stroke()}else if(k===1){for(const y of[78,128,178]){c.moveTo(66,y);c.lineTo(y===178?138:190,y)}c.stroke()}
    else if(k===2){rr(c,60,76,136,104,26);c.stroke()}else{for(const[x,h]of[[78,58],[128,108],[178,82]]){c.moveTo(x,184);c.lineTo(x,184-h)}c.stroke()}return cv};
  const shades=['#ffffff','#e9ebf2','#d9dce6'],near=[];
  [4.05,.0,-4.05].forEach((y,j)=>[-3.35,0,3.35].forEach((x,i)=>{if(!x&&!y)return;const g=group(w.S,x,y+CY,-.75);mesh(box(2.5,2.5,.6,.26,6),mat(shades[(i+j)%3],{roughness:.45}),g);w.decal(glyph((i+j*2)%4),1.9,1.9,g,0,0,.315);near.push(g)}));
  const lc=mk(700,120),c=lc.getContext('2d'),lf=fit(B.name,{w:680,max:84,min:40,lines:1,weight:800});setType(c,lf.size,800,lf.lines[0]);c.textAlign='center';c.textBaseline='middle';c.fillStyle=inkOn(w.tint(.66));c.fillText(lf.lines[0],350,60);
  w.decal(lc,3.2,.55,w.S,0,CY-SZ/2-.5,-1.1);
  const btn=group(),skin=group(btn);mesh(box(SZ,SZ,1.1,.5,8),mat(hero),skin,0,CY,0);w.decal(w.logo(),SZ*.8,SZ*.8,skin,0,CY-.1,.565);
  const eyes=eyePair(w,skin,{r:.52,gap:.68,y:1.22,z:.42}),brows=[-1,1].map(s=>mesh(box(.86,.18,.2,.09),BLACK,skin,s*.68,1.85,.62,false));
  /* the red badge: what is waiting inside, going up while nobody looks */
  const badge=group(skin,1.6,.62,.66),disc=mesh(new T.CylinderGeometry(.56,.56,.26,40),mat('#ff2d3d',{roughness:.2}),badge);disc.rotation.x=PI/2;
  const nums=['1','7','28','99+'].map(n=>{const cv=mk(256,256),c=cv.getContext('2d');setType(c,n.length>2?112:150,900,n);c.textAlign='center';c.textBaseline='middle';c.fillStyle='#fff';c.fillText(n,128,134);return w.decal(cv,1.05,1.05,badge,0,0,.145)});
  /* opened: the real page springs out behind the icon */
  const pc=B.card.c,PW=4.1,PH=Math.min(3,PW*pc.height/pc.width),pv=mk(860,Math.round(860*PH/PW)),pg=pv.getContext('2d');rr(pg,0,0,pv.width,pv.height,44);pg.clip();pg.fillStyle='#fff';pg.fillRect(0,0,pv.width,pv.height);pg.drawImage(pc,0,0,860,860*pc.height/pc.width);
  const page=group();mesh(box(PW+.24,PH+.24,.2,.09,4),WHITE,page,0,0,-.12);w.decal(pv,PW,PH,page,0,0,.01);
  /* arms: a bent tube from shoulder to glove */
  const hand=s=>{const h=group(btn);mesh(box(.5,1.02,.85,.23),WHITE,h);for(let i=0;i<3;i++){const f=mesh(new T.CapsuleGeometry(.14,.52,6,16),WHITE,h,-s*.32,.34-i*.31,.42);f.rotation.z=PI/2}
    mesh(new T.CapsuleGeometry(.14,.46,6,16),WHITE,h,-s*.3,.45,.24).rotation.z=PI/2;/* thumb folded: never one raised finger */mesh(box(.3,.7,.7,.14),DARK,h,s*.38,0,0);return h};
  const arms=[-1,1].map(s=>({s,tube:mesh(new T.BufferGeometry(),DARK,btn),h:hand(s)}));
  const arm=(a,hp,rz,bend)=>{const s=a.s,A=V(s*1.3,-.35,0),end=hp.clone().add(V(s*.42,0,0).applyAxisAngle(V(0,0,1),rz)),mid=V((A.x+hp.x)/2+s*bend,(A.y+hp.y)/2-.25,.25);
    a.tube.geometry.dispose();a.tube.geometry=new T.TubeGeometry(new T.CatmullRomCurve3([A,mid,end]),28,.23,14);a.h.position.copy(hp);a.h.rotation.z=rz};
  const cur=cursorMesh(w,.8),XO=-.58;
  const at=t=>{ /* the tip */
    if(t<.95){const k=eio(P(t,-.35,.95));return[mix(3.9,.15,k),mix(5.4,2.35,k)+.1*Math.sin(t*7),mix(.25,0,k)]}
    if(t<1.5)return[.15,2.35-.3*hump(t,.95,1.5),0];
    if(t<2.2){const k=eio(P(t,1.5,2.2));return[mix(.15,2.8,k),mix(2.35,1.5,k)+.5*hump(t,1.5,2.2),.3*k]}
    if(t<3.08){const k=P(t,2.2,3.08);return[2.8-.35*back(P(t,2.2,2.4))+.09*Math.sin(t*61)-.2*k,1.5+.95*eio(k)+.07*Math.sin(t*53),.3-.35*k]}
    if(t<3.35){const k=ei(P(t,3.08,3.35));return[mix(2.25,0,k),mix(2.45,1.28,k)+1.1*hump(t,3.08,3.35),mix(-.05,0,k)]}
    if(t<3.52)return[0,1.28-.75*hump(t,3.33,3.55),0];
    const k=eo(P(t,3.52,4.3));return[mix(0,2.75,k),mix(1.2,4.3,k)-.25*Math.sin((t-3.5)*5)*k,-TAU*k]};
  const ring=mesh(new T.TorusGeometry(1,.07,10,64),w.flat('#ffffff',{transparent:true}),w.S,0,CY,-.3,false);
  const conf=w.confetti(110,5);
  return{w,cues:[[.12,'pop'],[.95,'tick'],[1.55,'whoosh',.5],[1.7,'tick',.6],[1.9,'tick',.7],[2.08,'tick',.8],[2.2,'pop'],[2.24,'squeak'],[2.6,'squeak',.7],[3.08,'whoosh'],[3.35,'click',1.3],[3.36,'hit'],[3.5,'rise'],[4.1,'pop'],[4.62,'whoosh']],
    seek(t){
      const [cx,cy,cr]=at(t),hit=t>=3.35;cur.position.set(cx+XO*Math.cos(cr),cy,.15);cur.rotation.set(0,0,cr-.6);
      const joy=back(P(t,3.42,3.7)),hop=hit?Math.abs(Math.sin(P(t,3.5,4.6)*TAU))*1.15:0,fly=ei(P(t,4.52,5));
      const tip=.1*hump(t,.95,1.5),sy=1+tip-.5*(hit?Math.max(0,1-P(t,3.35,3.5)):P(t,3.31,3.35))+.3*wob(t,3.5,3.4,5)+.015*Math.sin(t*9);
      skin.scale.set(1+(1-sy)*.55,sy,1);const lean=t<2.2?0:t<3.1?-.13*back(P(t,2.2,2.45)):-.13*(1-P(t,3.1,3.3));
      btn.position.set(0,hop*.55+fly*3.2+(sy-1)*1.1,joy*.35+fly*11);btn.rotation.z=lean+.09*Math.sin(t*11)*joy*(1-fly);
      const sad=P(t,1.6,1.85)*(1-P(t,2.2,2.3)),strain=P(t,2.2,2.35)*(1-P(t,3.3,3.36)),hope=1-P(t,1.5,1.7);
      const lx=clamp((cx-.1)/2.6,-1,1),ly=clamp((cy-1)/2.6,-1,1),blink=t>.62&&t<.74?.1:1;
      eyes.set(joy>0?0:lx,joy>0?.1:ly,1+.14*hope+.2*sad,joy>0?1:blink*(1-.4*strain),1+.3*hope+.35*sad+.25*joy);
      brows.forEach((b,i)=>{const s=i?1:-1;b.position.y=1.85+.12*hope+.1*sad+.14*joy-.22*strain;b.rotation.z=s*(strain*.42-sad*.5-hope*.22)});
      const n=hit?3:t<1.7?0:t<1.9?1:t<2.08?2:3,bump=[0,1.7,1.9,2.08][n];nums.forEach((d,i)=>d.visible=i===n);badge.scale.setScalar(Math.max(.001,(1+.4*(n&&!hit?hump(t,bump,bump+.2):0)+.03*Math.sin(t*8))*(1-back(P(t,3.36,3.6)))));badge.visible=t<3.6;
      const op=P(t,3.44,3.8),shut=ei(P(t,4.5,4.85));page.visible=op>0;page.scale.setScalar(Math.max(.001,back(op)*(1+.25*shut)));page.position.set(0,mix(0,3.1,eo(op)),mix(-.6,-.25,op)+3*shut);page.rotation.z=.03*Math.sin(t*5);
      near.forEach((g,i)=>{g.position.z=-.75-.35*eio(P(t,3.4,3.7));g.rotation.z=.05*wob(t,3.35,18+i,7)});
      for(const a of arms){const s=a.s;let hp,rz,bend=1;
        if(t<1.5){const up=hump(t,.8,1.6);hp=V(s*mix(2.35,1.75,up),mix(.2,-.75,up)+.09*Math.sin(t*15),mix(1,1.3,up));rz=s*mix(-.25,-.2,up)}
        else if(t<2.2){const k=eio(P(t,1.85,2.2)),d=eo(P(t,1.5,1.7));hp=V(mix(mix(s*.5,s*2.5,d),cx+s*.6-.1,k),mix(mix(-.4,-.7,d),cy+1.15,k),mix(1.2,.35,k));rz=mix(s*.3,s*.14,k)}
        else if(t<3.35){hp=V(cx+s*.6-.1,cy+1.15,.35);rz=s*.14}
        else{const k=back(P(t,3.42,3.75));hp=V(s*mix(1.4,2.55,k),mix(1,2.15,k)+.35*Math.sin(t*15+s),.35);rz=-s*.35*k;bend=.7}
        /* holding the cursor: its place in the world, seen from the moving button */
        if(t>=1.85&&t<3.35){const k=P(t,1.85,2.2);hp.lerp(hp.clone().sub(btn.position).applyAxisAngle(V(0,0,1),-btn.rotation.z),k);rz-=btn.rotation.z*k}
        arm(a,hp,rz,bend)}
      const q=P(t,3.35,3.85);ring.visible=q>0&&q<1;ring.scale.setScalar(1.6+eo(q)*5);ring.material.opacity=1-q;
      conf(t-3.38,0,1,.8);
      const pull=eio(P(t,1.4,2.3))*(1-eio(P(t,3.1,3.4))),shake=.2*(wob(t,3.35,12,8)),push=eio(P(t,0,1.3));
      w.look(.9*Math.sin(t*.6-.5)+shake+pull*.7,2.6+shake,18.4-1.1*push+1.5*pull,pull*.7,1.75+shake*.6,0);
    },
    over(g,t){const [x,y]=spot(w,-1.1,1.35,1);bubble(g,'Open me?',x-60,y-70,t,.12,1.5);bubble(g,'Wait!',x-80,y-70,t,2.2,3.1);const [a,b]=spot(w,-1.2,btn.position.y+1.6,1);bubble(g,'YES!',a,b,t,3.6,4.55)}};
}

/* ================= 2 dominoes, each bigger than the last, ending with their page ================= */
function domino(B){
  const w=world(B,{fov:30,area:16,shade:.42}),{mat,mesh,group,hero,two}=w,N=14,q=1.21,h0=.62;
  const hs=[],zs=[],ts=[],ds=[];let z=0,tt=-.12;
  for(let i=0;i<N;i++){const h=h0*Math.pow(q,i);hs.push(h);ds.push(h*.17);if(i){z+=ds[i-1]/2+ds[i]/2+hs[i-1]*.46}zs.push(z)}
  const step=i=>.128*Math.pow(Math.sqrt(q),i);for(let i=0;i<N;i++){ts.push(tt);tt+=step(i)}
  const logo=w.logo(),cols=[hero,'#ffffff',two];
  const gap=i=>zs[i+1]-ds[i+1]/2-(zs[i]+ds[i]/2);
  const list=hs.map((h,i)=>{const last=i===N-1,wd=h*(last?.62:.52),g=group(w.S,0,0,zs[i]+ds[i]/2);
    mesh(box(wd,h,ds[i],h*.045,3),mat(last?hero:cols[i%3]),g,0,h/2,-ds[i]/2);
    if(!last)w.decal(logo,wd*.62,wd*.62,g,0,h*.66,.004*h+.002);return g});
  { /* the last one carries their page */
    const h=hs[N-1],wd=h*.62,cv=mk(744,1200),c=cv.getContext('2d'),k=B.card.c;c.fillStyle=hero;rr(c,0,0,744,1200,52);c.fill();logoTile(c,B,372,190,220,{shadow:true});
    const nf=fit(B.name,{w:620,max:84,min:40,lines:1,weight:900});setType(c,nf.size,900,nf.lines[0]);c.fillStyle=inkOn(hero);c.textAlign='center';c.textBaseline='middle';c.fillText(nf.lines[0],372,372);
    const cw=640,ch=Math.min(690,cw*k.height/k.width);c.save();c.shadowColor='rgba(0,0,0,.35)';c.shadowBlur=40;c.shadowOffsetY=18;c.fillStyle='#fff';const y=470+(690-ch)/2;rr(c,52,y,cw,ch,26);c.fill();c.shadowColor='transparent';c.clip();c.drawImage(k,52,y,cw,cw*k.height/k.width);c.restore();
    w.decal(cv,wd*.97,h*.97,list[N-1],0,h/2,.004*h)}
  const TEETER=ts[N-1],FALL=3.98,ang=new Array(N);
  function angles(t){
    for(let i=N-1;i>=0;i--){const u=t-ts[i];let a;
      if(i===N-1)a=u<=0?0:t<FALL?.115*eo(P(u,0,.4))+.05*wob(t,TEETER+.15,1.5,2):.115+.74*Math.pow(P(t,FALL,5),2.1);
      else{const touch=Math.asin(gap(i)/hs[i]);a=u<=0?0:touch*Math.pow(u/step(i),1.9);
        const f=ang[i+1],pj=zs[i+1]+ds[i+1]/2,pi=zs[i]+ds[i]/2,qx=pj-ds[i+1]*Math.cos(f),qy=ds[i+1]*Math.sin(f),cc=(qx-pi)*Math.cos(f)-qy*Math.sin(f);
        a=Math.min(a,f+Math.asin(clamp(cc/hs[i],-1,1)),PI/2)}
      ang[i]=Math.max(0,a)}
  }
  const dust=Array.from({length:18},(_,i)=>mesh(new T.SphereGeometry(1,14,10),new T.MeshStandardMaterial({color:blend(hero,'#ffffff',.7),transparent:true,roughness:1}),w.S,0,0,0,false));
  const HL=hs[N-1],ZL=zs[N-1];
  return{w,cues:[...ts.slice(0,N-1).map((x,i)=>[Math.max(.01,x+step(i)),i<9?'tick':'knock',.35+i*.07]),[TEETER+.05,'hit',.6],[TEETER+.2,'creak'],[FALL,'whoosh',1.2],[4.9,'hit',1.5]],
    seek(t){
      angles(t);list.forEach((g,i)=>g.rotation.x=ang[i]);
      let i=0;while(i<N-2&&t>ts[i+1])i++;const f=clamp((t-ts[i])/step(i),0,1),u=i+f,h=h0*Math.pow(q,Math.min(u,N-1)),zz=mix(zs[i],zs[i+1],f);
      const e=eio(P(t,2.3,3.2)),k=1.12-.2*u/N,sh=.012*HL*wob(t,TEETER,14,9),al=ang[N-1],n=ei(P(t,FALL,5));
      const from=[mix(5.3*h*k,HL*.34,e)+sh,mix(3.1*h*k,HL*.42,e)+sh,mix(zz+4.6*h*k,ZL+HL*3.75,e)],to=[0,mix(.95*h,HL*.72,e),mix(zz-.15*h,ZL,e)],m=.52*HL,d=.34*HL;
      /* last: straight in front of the falling face, wherever it is */
      const hit=[0,m*Math.cos(al)-d*Math.sin(al),ZL+m*Math.sin(al)+d*Math.cos(al)],at=[0,m*Math.cos(al),ZL+m*Math.sin(al)];
      w.look(...from.map((v,q)=>mix(v,hit[q],n)),...to.map((v,q)=>mix(v,at[q],n)));
      w.sun.target.position.set(0,0,mix(zz,ZL-2,e));w.sun.position.set(-7,17,mix(zz,ZL-2,e)+11);
      dust.forEach((m,n)=>{const k=P(t,TEETER,TEETER+.8),a=n/18*TAU;m.visible=k>0&&k<1;if(!m.visible)return;m.position.set(Math.cos(a)*HL*(.35+eo(k)*.5),.1+k*.5,ZL-HL*.3+Math.sin(a)*HL*(.2+eo(k)*.4));m.scale.setScalar(.12+.35*k);m.material.opacity=.5*(1-k)});
    }};
}

/* ================= 3 marbles that land as their logo ================= */
const COLS=32,RAD=4.5/COLS;
function marbles(B){
  const w=world(B,{fov:28,floor:null,sun:[-5,9,12],area:10}),{hero,two}=w,LO=1.55,TOP=LO+9,FILL=11.5;
  const N=Math.round(9*(FILL)/(2*Math.sqrt(3)*RAD*RAD)*.985),r=rng(17),FR=30,PRE=1.1,FRAMES=Math.round((3.75+PRE)*FR)+1,SUB=5,dt=1/(FR*SUB);
  const x=new Float32Array(N),y=new Float32Array(N),px=new Float32Array(N),py=new Float32Array(N),vx=new Float32Array(N),vy=new Float32Array(N),born=new Float32Array(N),rec=new Float32Array(N*2*FRAMES);
  for(let i=0;i<N;i++){born[i]=(i/N)*(2.95+PRE);x[i]=(r()-.5)*(9-2*RAD);y[i]=17+r()*1.5;vx[i]=(r()-.5)*5;vy[i]=-9-r()*5}
  /* real physics, once: 2D discs in a grid, then played back */
  const GW=Math.ceil(9/(2*RAD))+2,GH=Math.ceil(24/(2*RAD)),head=new Int32Array(GW*GH),next=new Int32Array(N),D=2*RAD;let alive=0;
  function tick(time){
    while(alive<N&&born[alive]<=time)alive++;
    for(let i=0;i<alive;i++){vy[i]-=34*dt;px[i]=x[i];py[i]=y[i];x[i]+=vx[i]*dt;y[i]+=vy[i]*dt}
    for(let it=0;it<3;it++){head.fill(-1);
      for(let i=0;i<alive;i++){const c=clamp(Math.floor((x[i]+4.5)/D)+1,0,GW-1)+GW*clamp(Math.floor(y[i]/D),0,GH-1);next[i]=head[c];head[c]=i}
      for(let i=0;i<alive;i++){const gx=clamp(Math.floor((x[i]+4.5)/D)+1,0,GW-1),gy=clamp(Math.floor(y[i]/D),0,GH-1);
        for(let a=Math.max(0,gx-1);a<=Math.min(GW-1,gx+1);a++)for(let b=Math.max(0,gy-1);b<=Math.min(GH-1,gy+1);b++)for(let j=head[a+GW*b];j>=0;j=next[j]){if(j<=i)continue;
          const dx=x[j]-x[i],dy=y[j]-y[i],q=dx*dx+dy*dy;if(q>=D*D||q<1e-9)continue;const l=Math.sqrt(q),k=(D-l)/l*.5;x[i]-=dx*k;y[i]-=dy*k;x[j]+=dx*k;y[j]+=dy*k}}
      for(let i=0;i<alive;i++){if(x[i]<-4.5+RAD)x[i]=-4.5+RAD;if(x[i]>4.5-RAD)x[i]=4.5-RAD;if(y[i]<RAD)y[i]=RAD}}
    for(let i=0;i<alive;i++){vx[i]=(x[i]-px[i])/dt*.985;vy[i]=(y[i]-py[i])/dt*.995;const s=Math.hypot(vx[i],vy[i]);if(s<.25){x[i]=px[i]+(x[i]-px[i])*.3;y[i]=py[i]+(y[i]-py[i])*.3}if(s>26){vx[i]*=26/s;vy[i]*=26/s}}
  }
  let f=0;
  const prep=async()=>{const pause=()=>new Promise(k=>setTimeout(k,0));let last=performance.now();
    for(;f<FRAMES;f++){for(let s=0;s<SUB;s++)tick(f/FR+s*dt);for(let i=0;i<N;i++){rec[(f*N+i)*2]=x[i];rec[(f*N+i)*2+1]=i<alive?y[i]:-50}if(performance.now()-last>12){await pause();last=performance.now()}}
    /* each marble takes the colour of the place it ends up in */
    const cv=mk(COLS*3,COLS*3),c=cv.getContext('2d',{willReadFrequently:true}),bg=w.tint(.42);c.fillStyle=bg;c.fillRect(0,0,cv.width,cv.height);
    logoTile(c,B,cv.width/2,cv.height/2,cv.width*.86,{shadow:false});const d=c.getImageData(0,0,cv.width,cv.height).data,col=new T.Color(),rest=[bg,w.tint(.58),blend(two,'#ffffff',.5)];
    for(let i=0;i<N;i++){const u=(x[i]+4.5)/9*cv.width,v=(1-(y[i]-LO)/9)*cv.height;
      if(v>=0&&v<cv.height&&y[i]<TOP){let a=0,b=0,e=0,n=0;for(let k=-1;k<=1;k++)for(let l=-1;l<=1;l++){const o=(clamp(Math.round(v)+k,0,cv.height-1)*cv.width+clamp(Math.round(u)+l,0,cv.width-1))*4;a+=d[o];b+=d[o+1];e+=d[o+2];n++}col.setRGB(a/n/255,b/n/255,e/n/255,T.SRGBColorSpace)}
      else col.set(rest[i%3]);m.setColorAt(i,col)}
    m.instanceColor.needsUpdate=true};
  const m=new T.InstancedMesh(new T.SphereGeometry(RAD*.985,16,12),w.mat('#ffffff',{roughness:.22}),N);m.castShadow=m.receiveShadow=true;m.frustumCulled=false;w.S.add(m);
  const wall=w.mesh(new T.PlaneGeometry(40,40),w.mat(w.tint(.8),{roughness:.75,clearcoat:.1}),w.S,0,8,-RAD*1.4);wall.castShadow=false;
  const o=new T.Object3D(),zj=Array.from({length:N},()=>(r()-.5)*RAD*.5),out=Array.from({length:N},()=>[r()-.5,r(),6+r()*22]);
  return{w,prep,cues:[...Array.from({length:38},(_,i)=>[.02+i*.085,i%3?'tick':'pop',.22+.1*(i%4)]),[3.55,'rise',.8],[3.72,'chime'],[4.5,'whoosh',1.2],[4.55,'hit',.8]],
    seek(t){
      const at=clamp((t+PRE)*FR,0,FRAMES-1.001),a=Math.floor(at),k=at-a,wave=P(t,3.65,4.45),burst=P(t,4.48,5);
      for(let i=0;i<N;i++){const p=(a*N+i)*2,q=((a+1)*N+i)*2,seen=rec[p+1]>-40;let X=rec[p],Y=rec[p+1],Z=zj[i];if(seen){X+=(rec[q]-X)*k;Y+=(rec[q+1]-Y)*k}
        let s=1;if(wave>0){const d=Math.hypot(X,Y-LO-4.5)/9,u=(wave*1.35-d)*7;if(u>0&&u<1){Z+=Math.sin(u*PI)*.9;s+=.12*Math.sin(u*PI)}}
        if(burst>0){const b=out[i],g=burst*burst;X+=X*g*1.4+b[0]*g*6;Y+=(Y-6)*g*1.2+b[1]*g*3;Z+=b[2]*g}
        o.position.set(X,Y,Z);o.scale.setScalar(seen?s:0);o.updateMatrix();m.setMatrixAt(i,o.matrix)}
      m.instanceMatrix.needsUpdate=true;
      const u=eio(P(t,0,3.7));w.look(mix(-3.6,.0,u)+.5*Math.sin(t*.8),mix(4.6,7.3,u),mix(24.5,29.2,u)-1.4*eio(P(t,3.6,4.5)),0,mix(6.6,7.75,u),0);
    }};
}

/* ================= 4 their logo lands on the old way ================= */
function drop(B){
  const w=world(B,{fov:32,area:12,shade:.3,sun:[-5,15,8],sky:(c,w)=>{const a=w.tint(.74),b=w.tint(.46);c.fillStyle=lin(c,0,0,0,480,[[0,w.tint(.4)],[.42,b],[.62,a],[1,w.tint(.4)]]);c.fillRect(0,0,270,480)}}),{mat,mesh,group,hero}=w;
  const r=rng(29),S0=4.5,HIT=1.42,STOMP=3.92;
  const grey=['#8d9099','#a6a9b1','#767985'].map(c=>mat(c,{roughness:.6,clearcoat:.15}));
  const spots=[[-2,.0,1.2],[-.7,0,1.7],[.75,0,1.5],[2.05,0,1],[-1.5,0,-.3],[0,0,.2],[1.45,0,-.4],[-.8,1,.8],[.65,1,.7],[-.05,2,.75],[-2.6,0,-.9],[2.7,0,-1.1]];
  const folk=spots.map(([x,l,z],i)=>{const s=1.05+r()*.28,g=group();const b=group(g);mesh(box(s,s,s,.16,3),grey[i%3],b,0,s/2,0);const e=eyePair(w,b,{r:.19,gap:.24,y:s*.6,z:s/2});
    const a=Math.atan2(z-.2,x)+(r()-.5)*.6;return{g,b,e,s,x,y:l*1.12,z,ph:r()*TAU,ry:(r()-.5)*.5,vx:Math.cos(a)*(6+r()*6),vz:Math.sin(a)*(3+r()*5)+3,vy:8+r()*8,sp:[r()*12-6,r()*12-6,r()*12-6]}});
  const last=(()=>{const s=1.15,g=group();const b=group(g);mesh(box(s,s,s,.16,3),grey[1],b,0,s/2,0);return{g,b,s,e:eyePair(w,b,{r:.23,gap:.28,y:s*.6,z:s/2})}})();
  const blk=group(),in_=group(blk);mesh(box(S0,S0,S0*.78,.5,7),mat(hero),in_,0,S0/2,0);w.decal(w.logo(),S0*.72,S0*.72,in_,0,S0/2,S0*.39+.012);
  const back_=w.decal(w.logo(),S0*.72,S0*.72,in_,0,S0/2,-S0*.39-.012);back_.rotation.y=PI;
  for(const s of[-1,1])w.decal(w.logo(),S0*.6,S0*.6,in_,s*(S0/2+.012),S0/2,0).rotation.y=s*PI/2;
  const blobC=mk(256,256);glow(blobC.getContext('2d'),128,128,128,'#000000',1);const blob=w.decal(blobC,1,1,w.S,0,.015,.2);blob.rotation.x=-PI/2;
  const ring=mesh(new T.RingGeometry(.86,1,72),w.flat('#ffffff',{transparent:true}),w.S,0,.04,.2,false);ring.rotation.x=-PI/2;
  const puffs=Array.from({length:26},(_,i)=>({m:mesh(new T.SphereGeometry(1,16,12),new T.MeshStandardMaterial({color:'#ffffff',transparent:true,roughness:1}),w.S,0,0,0,false),a:i/26*TAU+r()*.3,v:.7+r()*.8,s:.35+r()*.5}));
  const ground=(y0,vy,t,g=30)=>{let y=y0+vy*t-g/2*t*t;if(y<0){const T1=(vy+Math.sqrt(vy*vy+2*g*y0))/g,u=t-T1,v2=vy*.42;y=Math.max(0,v2*u-g/2*u*u)}return y};
  return{w,cues:[[.05,'squeak',.5],[.5,'squeak',.6],[.95,'whoosh',1.2],[HIT,'hit',1.6],[HIT+.03,'knock',1],[HIT+.12,'tick'],[HIT+.25,'tick'],[HIT+.4,'tick',.6],[2.5,'pop',.6],[2.95,'creak',.8],[3.42,'whoosh',.7],[STOMP,'hit',1.2],[STOMP+.02,'squeak',.9],[4.35,'chime'],[4.7,'whoosh']],
    seek(t){
      const fall=P(t,.55,HIT),hopT=P(t,3.42,STOMP),lean=eio(P(t,2.85,3.3))*(1-P(t,3.42,3.6));
      const jump=hopT>0&&hopT<1?Math.sin(hopT*PI)*3.1:0,bx=2.3*eio(hopT)*(1-eio(P(t,4.3,4.75))),turn=eio(P(t,4.3,4.85));
      const y=t<HIT?mix(24,0,fall*fall):jump,sq=1-.3*(t>=HIT?Math.exp(-(t-HIT)*9)*Math.cos((t-HIT)*24):0)-.24*(t>=STOMP?Math.exp(-(t-STOMP)*9)*Math.cos((t-STOMP)*24):0);
      blk.position.set(bx,y,.2);in_.scale.set(1+(1-sq)*.5,sq,1+(1-sq)*.5);blk.rotation.set(0,turn*TAU,-lean*.16);blk.visible=t>.5;
      const near=t<HIT?Math.pow(P(t,-.4,HIT),1.5):0;blob.visible=t<HIT;blob.scale.setScalar(3+5.5*near);blob.material.opacity=.15+.6*near;
      for(const f of folk){const u=t-HIT;if(u<0){const j=Math.max(0,P(t,.25,1.3));f.g.position.set(f.x+.03*j*Math.sin(t*61+f.ph),f.y+.08*Math.abs(Math.sin(t*(7+6*j)+f.ph))*(f.y?0.2:1),f.z);f.b.rotation.set(0,f.ry,0);f.b.scale.set(1+.06*j,1-.08*j,1);
          const up=eio(P(t,.12+.02*f.ph,.5+.02*f.ph));f.e.set(mix(Math.sin(t*3+f.ph),0,up),mix(-.1,1,up),1+.25*up,(t*1.7+f.ph)%2.3<.1?.1:1,1-.35*up);f.g.visible=true}
        else{const d=(1-Math.exp(-1.1*u))/1.1;f.g.visible=u<2.2;f.g.position.set(f.x+f.vx*d,ground(f.y,f.vy,u),f.z+f.vz*d);const s=Math.min(u,1.1);f.b.rotation.set(f.sp[0]*s,f.sp[1]*s,f.sp[2]*s);f.b.scale.setScalar(1);f.e.set(0,0,1.3,1,.5)}}
      /* the one that got away, for a moment */
      const flat=t>=STOMP;last.g.visible=t>HIT+.1&&t<4.6;const come=eo(P(t,HIT+.1,HIT+.7));last.g.position.set(mix(1.5,2.9,come),flat?0:Math.abs(Math.sin(P(t,HIT+.1,HIT+.9)*PI*2))*1.1*(1-come*.7),2.0-1.4*P(t,3.3,3.9));
      const dread=P(t,2.45,2.8);last.b.rotation.y=-.5*dread;last.b.scale.set(flat?1.5:1+.03*Math.sin(t*55)*dread,flat?.06:1-.1*dread,flat?1.5:1);last.g.position.x+=.03*dread*Math.sin(t*67);
      last.e.set(mix(0,-1,dread),mix(0,.85,dread),1+.35*dread,t>2.1&&t<2.2?.1:1,1-.45*P(t,2.9,3.2));last.e.e.forEach(q=>q.g.visible=!flat);
      const q=P(t,HIT,HIT+.6);ring.visible=q>0&&q<1;ring.scale.setScalar(2+eo(q)*11);ring.material.opacity=.9*(1-q);
      puffs.forEach(p=>{const k=P(t,HIT,HIT+.95*p.v);p.m.visible=k>0&&k<1;if(!p.m.visible)return;const d=2.3+eo(k)*3.6*p.v;p.m.position.set(Math.cos(p.a)*d,.25+k*1.1,.2+Math.sin(p.a)*d*.8);p.m.scale.setScalar(p.s*(.5+k));p.m.material.opacity=.75*(1-k)});
      const sh=.55*wob(t,HIT,11,6)+.35*wob(t,STOMP,11,7),up=eio(P(t,.35,1.1))*(1-eo(P(t,HIT,HIT+.35))),in2=eio(P(t,4.3,5));
      w.look(1.6*Math.sin(t*.45-.5)*(1-in2)+sh+.5*eio(P(t,2.3,3.3))*(1-in2)+bx*.45,mix(6.2,4.1,in2)-1.2*up+sh,mix(22.5,10.2,in2)-1.6*eio(P(t,0,1)),.55*eio(P(t,2.3,3.3))*(1-in2)+bx*.45,mix(4.3+.9*up,S0*.56,in2)+sh*.6,0);
    }};
}

/* ================= 5 a wall of flipping tiles: their logo, then their page ================= */
function wall(B){
  const NX=34,NY=60,K=9/NX,w=world(B,{fov:28,floor:null,sun:[-7,10,12],area:11}),{hero,two,mat}=w,N=NX*NY;
  const read=(draw)=>{const cv=mk(NX*4,NY*4),c=cv.getContext('2d',{willReadFrequently:true});draw(c,cv.width,cv.height);const s=mk(NX,NY),q=s.getContext('2d',{willReadFrequently:true});q.imageSmoothingQuality='high';q.drawImage(cv,0,0,NX,NY);return q.getImageData(0,0,NX,NY).data};
  const rest=w.tint(.55),k=B.card.c,PW=.85,pw=9*PW,ph=pw*k.height/k.width,PY=-.9; /* the page, centred a little low, under the words */
  const A=read((c,a,b)=>{c.fillStyle=w.tint(.2);c.fillRect(0,0,a,b);logoTile(c,B,a/2,b*.545,a*.8,{shadow:false})});
  const Pg=read((c,a,b)=>{c.fillStyle=hero;c.fillRect(0,0,a,b);const u=a/9;c.drawImage(k,a/2-pw*u/2,b/2-(PY+ph/2)*u,pw*u,ph*u)});
  const m=new T.InstancedMesh(box(K*.955,K*.955,K*.42,K*.1,2),mat('#ffffff',{roughness:.26}),N);m.castShadow=m.receiveShadow=true;m.frustumCulled=false;w.S.add(m);
  const behind=w.mesh(new T.PlaneGeometry(60,60),mat(w.tint(.75)),w.S,0,0,-K*1.1);behind.castShadow=false;
  const o=new T.Object3D(),c1=new T.Color(rest),r=rng(7),cell=[];
  for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){const n=j*NX+i,x=(i-(NX-1)/2)*K,y=((NY-1)/2-j)*K,col=d=>new T.Color().setRGB(d[n*4]/255,d[n*4+1]/255,d[n*4+2]/255,T.SRGBColorSpace);
    cell.push({x,y,a:col(A),b:col(Pg),n:c1.clone().lerp(new T.Color(hero),r()*.16),t1:-.62+Math.hypot(x+.6,y+2.2)*.2+r()*.1,t2:2.75+(x+4.5)*.055+(8-y)*.045+r()*.08,ph:r()*TAU})}
  const sheet=w.decal(k,pw,ph,w.S,0,PY,K*.75);sheet.material.opacity=0;const F=.42;
  return{w,cues:[...Array.from({length:22},(_,i)=>[.03+i*.075,'tick',.3+.15*(i%3)]),[.02,'whoosh',.6],[1.9,'hit',.6],[2.72,'whoosh',.8],...Array.from({length:14},(_,i)=>[2.8+i*.08,'tick',.35]),[4.05,'chime'],[4.55,'whoosh']],
    seek(t){
      cell.forEach((q,n)=>{const u1=P(t,q.t1,q.t1+F),u2=P(t,q.t2,q.t2+F),e1=eio(u1),e2=eio(u2),lift=Math.sin(u1*PI)*.55+Math.sin(u2*PI)*.75,d=Math.hypot(q.x,q.y+.8),rip=t>1.75?.34*Math.exp(-Math.pow((d-(t-1.85)*9)/.8,2))*(1-P(t,2.6,2.9)):0;
        o.position.set(q.x,q.y,lift+rip+.05*Math.sin(t*2.2+q.ph)*(1-P(t,3.7,4)));o.rotation.set(e1*PI,e2*PI,0);o.updateMatrix();m.setMatrixAt(n,o.matrix);m.setColorAt(n,u2>=.5?q.b:u1>=.5?q.a:q.n)});
      m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true;
      sheet.material.opacity=eio(P(t,3.98,4.3));sheet.visible=t>3.98;sheet.position.z=K*.75+1.1*eio(P(t,4.0,4.6));
      const u=eo(P(t,-.25,1.9)),v=eio(P(t,2.6,3.6)),in_=ei(P(t,4.5,5));
      w.look(mix(-3.1,0,u)+mix(0,3.6,v)*(1-eio(P(t,3.6,4.3))),mix(-3.6,-.5,u),mix(9,30.5,u)-1.5*v-9*in_,mix(-.9,0,u),mix(-1.2,mix(0,PY*.5,in_),u),0);
    }};
}

/* ================= 6 running inside a loading spinner, until their logo stops it ================= */
function wheel(B){
  const w=world(B,{fov:32,area:9,shade:.42,sun:[-5,12,9]}),{mat,mesh,group,hero,two}=w,CY=3.95,RR=3.1,SEG=14,SLAM=3.18;
  const wh=group(w.S,0,CY,0),seg=[];
  for(let i=0;i<SEG;i++){const g=group(wh);g.rotation.z=i/SEG*TAU;const m=mat(hero),L=TAU*RR/SEG*.8;mesh(box(L,.3,1.9,.15,3),m,g,0,-RR-.15,0);seg.push(m)}
  const steel=mat('#d9dce6',{metalness:.7,roughness:.25});for(const s of[-1,1]){const l=mesh(new T.CapsuleGeometry(.12,5.4,6,14),steel,w.S,s*1.75,1.95,-1.35);l.rotation.z=s*.5}
  const hub=mesh(new T.CylinderGeometry(.3,.3,.6,28),steel,w.S,0,CY,-1.35);hub.rotation.x=PI/2;for(let i=0;i<4;i++){const s=mesh(new T.CapsuleGeometry(.055,RR*2-.1,4,10),steel,wh,0,0,-1.12);s.rotation.z=i*PI/4}
  /* the runner */
  const SKIN=mat('#ffe3cc',{roughness:.55,clearcoat:.2}),SHIRT=mat('#ffffff',{roughness:.5,clearcoat:.2}),PANTS=mat('#2b2f45',{roughness:.6,clearcoat:.1}),SHOE=mat(two),me=group(),body=group(me);me.scale.setScalar(1.36);me.rotation.order='ZYX';
  mesh(new T.CapsuleGeometry(.36,.42,8,24),SHIRT,body,0,1.12,0);const head=group(body,0,1.98,0);mesh(new T.SphereGeometry(.47,32,24),SKIN,head);
  const hair=mesh(new T.SphereGeometry(.5,32,20,0,TAU,0,PI*.46),PANTS,head,-.05,.04,-.05);hair.rotation.z=.28;
  const eyes=eyePair(w,head,{r:.15,gap:.18,y:.02,z:.41}),mouth=mesh(new T.SphereGeometry(.1,16,12),new T.MeshBasicMaterial({color:'#4a1420'}),head,0,-.22,.41,false);mouth.scale.z=.4;
  const limb=(m1,m2,L,r,x,y,z,foot)=>{const a=group(body,x,y,z);mesh(new T.CapsuleGeometry(r,L,6,14),m1,a,0,-L/2,0);const b=group(a,0,-L,0);mesh(new T.CapsuleGeometry(r*.9,L,6,14),m2,b,0,-L/2,0);foot(b,L);return{a,b}};
  const legs=[-1,1].map(s=>limb(PANTS,PANTS,.34,.13,s*.17,.72,0,(b,L)=>mesh(box(.24,.2,.46,.1,3),SHOE,b,0,-L-.06,.09)));
  const arms=[-1,1].map(s=>limb(SHIRT,SKIN,.3,.1,s*.42,1.42,0,(b,L)=>mesh(new T.SphereGeometry(.13,16,12),SKIN,b,0,-L-.04,0)));
  const pose=(ph,amp,lean,up)=>{body.rotation.x=lean;legs.forEach((l,i)=>{const a=ph+i*PI;l.a.rotation.x=-Math.sin(a)*1.05*amp;l.b.rotation.x=(.35+.75*Math.max(0,Math.cos(a)))*amp});
    arms.forEach((l,i)=>{const a=ph+i*PI,s=i?1:-1;l.a.rotation.x=mix(Math.sin(a)*1.1*amp,-PI*.93,up);l.a.rotation.z=mix(s*.16,s*.35,up);l.b.rotation.x=mix(-1.35*amp,-.15,up)})};
  const slab=group(),SL=2.7;mesh(box(SL,SL,1.7,.34,6),mat(hero),slab,0,SL/2,0);w.decal(w.logo(),SL*.74,SL*.74,slab,0,SL/2,.86);
  const drops=Array.from({length:7},(_,i)=>({m:mesh(new T.SphereGeometry(.075,12,10),mat('#8fdcff',{roughness:.05}),w.S,0,0,0,false),o:i/7,v:.7+(i*37%10)/14}));
  const papers=Array.from({length:16},(_,i)=>({m:mesh(new T.PlaneGeometry(.55,.72),new T.MeshStandardMaterial({color:'#f7f5ef',side:T.DoubleSide,roughness:.8}),w.S),x:((i*61)%17/17-.5)*7,z:((i*29)%11/11-.5)*3.4-.6,o:(i*.37)%1,s:1+(i*13%7)/9}));
  const conf=w.confetti(90,9),ring=mesh(new T.RingGeometry(.88,1,64),w.flat('#ffffff',{transparent:true}),w.S,0,.03,1.9,false);ring.rotation.x=-PI/2;
  const run=t=>3.6*t+.55*t*t,spin=t=>t<2.3?run(t):t<SLAM?run(2.3)+7*(t-2.3):run(2.3)+7*(SLAM-2.3)+.16*Math.sin((t-SLAM)*17)*Math.exp(-(t-SLAM)*6);
  return{w,cues:[...Array.from({length:15},(_,i)=>[.05+i*.15,'tick',.45]),[1.25,'squeak',.6],[2.3,'pop',.8],[2.36,'whoosh',.9],[2.75,'whoosh',.9],[SLAM,'hit',1.5],[3.5,'rise',.8],[3.72,'knock',.8],[4.02,'chime'],[4.6,'whoosh']],
    seek(t){
      const a=spin(t);wh.rotation.z=-a*.62;const full=eio(P(t,SLAM+.1,3.95));
      /* the classic fading spinner; it fills up when the logo lands */
      const hot=new T.Color(hero),cold=new T.Color(w.tint(.88));seg.forEach((m,i)=>m.color.copy(cold).lerp(hot,Math.max(full,Math.pow(((i+t*9)%SEG)/SEG,1.4))));
      const trip=P(t,2.3,SLAM),top=t>=SLAM,RIM=RR-.05;let x=0,y=CY-RIM,z=.1,rz=0,face=.95,ph=a*2.6,amp=1,lean=.28+.06*t,up=0;
      if(t<2.3){x=-.15+.2*Math.sin(t*2.2);y+=.09*Math.abs(Math.sin(ph))}
      else if(!top){rz=-trip*(.35+.65*trip)*PI*3;x=Math.sin(rz)*RIM;y=CY-Math.cos(rz)*RIM;amp=.9;ph=t*30;lean=0;up=.85}
      else{const u=P(t,SLAM,3.72);y=mix(CY+RIM,SL,u*u);z=mix(.1,1.9,eo(u));rz=-PI*3-PI*eo(P(u,0,.85));amp=u<1?.7:0;ph=t*25;lean=0;up=u<1?.8:back(P(t,3.74,4));face=mix(.95,0,u);if(t>3.72){rz=0;y+=Math.abs(Math.sin(P(t,3.95,4.7)*TAU))*.5}}
      me.position.set(x,y,z);me.rotation.set(0,face,rz);pose(ph,amp,lean,up);
      const scared=t<3.72;eyes.set(t<1.2?.7:0,t<1.2?.1:0,1.05+(scared&&t>2.3?.4:0),(t>.7&&t<.8)?.1:1,scared&&t>2.3?.55:1);mouth.scale.set(scared?1:1.5,scared?(t>1.2?1.5:.8):1.1,.4);head.rotation.y=t>1.2&&t<2.2?-.75*hump(t,1.15,2.25):0;
      drops.forEach(d=>{const u=(t*1.5*d.v+d.o)%1;d.m.visible=t<2.3;d.m.position.set(x-.4-1.4*u,y+3+1.1*u-2.6*u*u,.5);d.m.scale.setScalar(1-u*.5)});
      papers.forEach(p=>{const u=(t*.42*p.s+p.o)%1;p.m.visible=t<SLAM+.5;p.m.position.set(p.x+.5*Math.sin(t*3+p.o*9),10.5-11*u,p.z);p.m.rotation.set(t*2.2*p.s+p.o*6,t*1.5+p.o*3,p.o*5);if(top)p.m.position.x+=(p.x<0?-1:1)*8*eo(P(t,SLAM,SLAM+.5))});
      const f=P(t,SLAM-.28,SLAM),sq=1-.26*(top?Math.exp(-(t-SLAM)*9)*Math.cos((t-SLAM)*24):0)-.1*wob(t,3.72,4,8);slab.visible=f>0;slab.position.set(0,mix(16,0,f*f),1.9);slab.scale.set(1+(1-sq)*.5,sq,1);
      const q=P(t,SLAM,SLAM+.55);ring.visible=q>0&&q<1;ring.scale.setScalar(1.6+eo(q)*6);ring.material.opacity=1-q;conf(t-3.98,0,5,1.9,.85);
      const sh=.4*wob(t,SLAM,11,6),in_=ei(P(t,4.5,5));w.look(2.6*Math.sin(t*.5-.75)*(1-in_)+sh,mix(6.4,1.9,in_)+sh,mix(24.8,23.4,eio(P(t,0,2.2)))-17*in_,0,mix(5.5,1.35,in_)+sh*.6,mix(0,1.9,in_));
    }};
}

/* ---------- public ---------- */
/* names and words for these live in common.js (OPENINGS); `at` is the second that makes the best still */
const LIST=[{id:'button',at:3.95,make:button},{id:'drop',at:2.95,make:drop},{id:'marbles',at:3.6,make:marbles},{id:'domino',at:3.6,make:domino},{id:'wheel',at:4.25,make:wheel},{id:'wall',at:2.4,make:wall}];
const byId=id=>LIST.find(s=>s.id===id)||null;
function free(S){const seen=new Set(),kill=x=>{if(x&&x.dispose&&!seen.has(x)){seen.add(x);x.dispose()}};
  S.traverse(o=>{if(o.isInstancedMesh||o.isLight)kill(o);kill(o.geometry);for(const m of [].concat(o.material||[])){kill(m.map);kill(m)}});kill(S.background)}
/* B is the engine's prepared brand (engine.brand) */
async function make(id,B){
  await load();const s=byId(id).make(B);if(s.prep)await s.prep();let dead=false;
  return{cues:s.cues,
    draw(g,t,hook){
      if(dead||!R)return false;t=clamp(t,0,LEN-1/60);const cw=g.canvas.width,ch=g.canvas.height,sz=R.domElement;
      /* one drawing buffer for every size: it only grows, and a small picture uses a corner of it */
      if(sz.width<cw||sz.height<ch)R.setSize(Math.max(cw,sz.width),Math.max(ch,sz.height),false);
      R.setViewport(0,0,cw,ch);R.setScissor(0,0,cw,ch);R.setScissorTest(true);
      s.seek(t);R.render(s.w.S,s.w.cam);
      g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.filter='none';g.shadowColor='transparent';g.drawImage(sz,0,sz.height-ch,cw,ch,0,0,cw,ch);
      g.setTransform(cw/W,0,0,cw/W,0,0);if(s.over)s.over(g,t);caption(g,s.w,hook,t);return true},
    dispose(){if(!dead){dead=true;free(s.w.S)}}};
}
/* the engine's prepared brand (palette, logo, page card), worked out once per brand */
const ready=new WeakMap();
function prepare(b){if(!ready.has(b))ready.set(b,(async()=>{const e=window.AFEngine.create(mk(90,160));await e.setBrand({...b,hook:''});const B=e.brand;e.dispose();return B})());return ready.get(b)}
/* small live pictures. One is drawn per screen refresh, in turn; a slow device moves only the one nearest the middle of the screen */
const tiles=[],calm=matchMedia('(prefers-reduced-motion: reduce)');let raf=0,turn=0,cost=8,line=Promise.resolve(),held=false;
function tile(canvas,id,brand,hook=''){
  const m={c:canvas,id,brand,hook,scene:null,seen:false,dead:false,last:0,t0:performance.now()-tiles.length*700},g=canvas.getContext('2d');
  m.draw=t=>m.scene&&m.scene.draw(g,t,m.hook);
  const wake=()=>{line=line.then(async()=>{if(m.dead||!m.seen||m.scene)return;const s=await make(id,await prepare(brand));if(m.dead||!m.seen)return s.dispose();m.scene=s;m.draw(byId(id).at);canvas.classList.add('on');if(!raf&&!calm.matches)raf=requestAnimationFrame(step)}).catch(e=>console.warn('opening preview',e))};
  const io=new IntersectionObserver(x=>{m.seen=x[x.length-1].isIntersecting;if(m.seen)wake();else if(m.scene){m.scene.dispose();m.scene=null}},{rootMargin:'60px'});io.observe(canvas);tiles.push(m);
  return{dispose(){m.dead=true;io.disconnect();if(m.scene)m.scene.dispose();m.scene=null;const i=tiles.indexOf(m);if(i>=0)tiles.splice(i,1)}};
}
function step(now){
  const live=tiles.filter(m=>m.scene);raf=live.length?requestAnimationFrame(step):0;if(document.hidden||held||!live.length)return;
  let m;if(cost>15){const mid=x=>{const r=x.c.getBoundingClientRect();return Math.abs(r.top+r.height/2-innerHeight/2)+Math.abs(r.left+r.width/2-innerWidth/2)};m=live.reduce((a,b)=>mid(b)<mid(a)?b:a)}else m=live[turn++%live.length];
  if(now-m.last<33)return;m.last=now;const a=performance.now();m.draw((now-m.t0)/1000%LEN);cost+=(Math.min(60,performance.now()-a)-cost)*.06;
}
window.AFScenes={LIST,byId,make,prepare,tile,LEN,hold(v){held=v}};
})();
