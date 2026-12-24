/* The finished video: an optional 5 s start, either an AI clip (with the hook drawn over it) or an opening from scenes.js,
   followed by the engine's 9 s film.
   One timeline for both the live preview and the exported MP4, with one soundtrack. */
(function(){
"use strict";
const E=window.AFEngine,FILM=E.DUR,FPS=E.FPS,CLIP=5,RATE=48000;
const yieldUI=()=>new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=()=>r();c.port2.postMessage(0)});

/* ---------- soundtrack: four music beds made in code; with a clip, its own sound first, faded into the music ----------
   beat = seconds per beat; cuts = the beats the picture changes on. */
const beds=(bpm,cutBeats,o)=>({bpm,beat:60/bpm,cuts:cutBeats.map(n=>n*60/bpm),...o});
const BEDS=[
  beds(120,[4,9,13],{roots:[45,41,48,43,45]}),           /* A minor, four to the floor, saw arpeggios */
  beds(90,[3,7,10],{roots:[41,48,38,46]}),               /* F major, slow and warm, soft keys */
  beds(132,[4,10,15],{roots:[40,40,43,38]}),             /* E minor, driving, square bass and stabs */
  beds(100,[3,7,11],{roots:[50,55,45,50]}),              /* D major, bright, claps and marimba */
];
/* EBU R128 integrated loudness of a rendered buffer */
function loudness(chs,rate){
  const k=(x,b0,b1,b2,a1,a2)=>{let x1=0,x2=0,y1=0,y2=0;for(let i=0;i<x.length;i++){const v=x[i],y=b0*v+b1*x1+b2*x2-a1*y1-a2*y2;x2=x1;x1=v;y2=y1;y1=y;x[i]=y}return x};
  const hop=Math.round(rate*.1),n=Math.floor(chs[0].length/hop),e=new Float64Array(n);
  for(const ch of chs){const y=k(k(Float32Array.from(ch),1.53512485958697,-2.69169618940638,1.19839281085285,-1.69065929318241,.73248077421585),1,-2,1,-1.99004745483398,.99007225036621);
    for(let h=0;h<n;h++){let s=0;for(let i=h*hop;i<(h+1)*hop;i++)s+=y[i]*y[i];e[h]+=s/hop}}
  const blocks=[];for(let h=0;h+4<=n;h++)blocks.push((e[h]+e[h+1]+e[h+2]+e[h+3])/4);
  const db=z=>-.691+10*Math.log10(z),mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
  const loud=blocks.filter(z=>db(z)>-70);if(!loud.length)return -70;const gate=db(mean(loud))-10;return db(mean(loud.filter(z=>db(z)>gate)));
}
/* bring the mix to about -15 LUFS (aimed a little high: encoding to AAC loses up to 1 dB) with a look-ahead limiter; the -2.5 dB ceiling leaves room for true peaks after AAC */
const TARGET_LUFS=-14.4,CEIL=Math.pow(10,-2.5/20);
function master(buf){
  const src=[0,1].map(i=>Float32Array.from(buf.getChannelData(i))),len=buf.length,rate=buf.sampleRate,look=Math.round(rate*.004),rel=Math.exp(-1/(rate*.09));
  let gain=Math.pow(10,(TARGET_LUFS-loudness(src,rate))/20);
  for(let pass=0;pass<8;pass++){
    const need=new Float32Array(len);for(let i=0;i<len;i++){const a=Math.max(Math.abs(src[0][i]),Math.abs(src[1][i]))*gain;need[i]=a>CEIL?CEIL/a:1}
    /* lowest gain needed within the look-ahead, then a smooth release */
    const q=new Int32Array(len);let head=0,tail=0,g=1,j=0;const env=new Float32Array(len);
    for(let i=0;i<len;i++){for(;j<len&&j<=i+look;j++){while(tail>head&&need[q[tail-1]]>=need[j])tail--;q[tail++]=j}while(q[head]<i-look)head++;const m=need[q[head]];g=m<g?m:m+(g-m)*rel;env[i]=g}
    for(let c=0;c<2;c++){const d=buf.getChannelData(c);for(let i=0;i<len;i++)d[i]=clampS(src[c][i]*gain*env[i])}
    const got=loudness([buf.getChannelData(0),buf.getChannelData(1)],rate);if(Math.abs(got-TARGET_LUFS)<.15)break;gain*=Math.pow(10,(TARGET_LUFS-got)/20);
  }
  return buf;
}
const clampS=x=>x>CEIL?CEIL:x<-CEIL?-CEIL:x;
/* cues: [second, name, loudness] sound effects of an opening */
async function soundtrack(clipBlob,which=0,cues=null){
  const OC=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!OC)return null;
  const id=(which|0)%BEDS.length,bed=BEDS[id],B=bed.beat,off=clipBlob||(cues&&!cues.film)?CLIP:0,dur=off+FILM,c=new OC(2,Math.round(RATE*dur),RATE);
  let own=null,ownGain=1;
  if(clipBlob)try{own=await c.decodeAudioData(await clipBlob.arrayBuffer())}catch(e){own=null}
  if(own){const ch=[];for(let k=0;k<own.numberOfChannels;k++)ch.push(own.getChannelData(k));
    let peak=0;for(const d of ch)for(let i=0;i<d.length;i+=16){const x=Math.abs(d[i]);if(x>peak)peak=x}
    /* a near-silent clip would open the video on nothing: play the music from the first frame instead */
    if(peak<.05)own=null;else ownGain=Math.min(8,Math.pow(10,(TARGET_LUFS-loudness(ch.length>1?ch:[ch[0],ch[0]],own.sampleRate))/20))}
  const out=c.createDynamicsCompressor();out.threshold.value=-16;out.ratio.value=4;out.connect(c.destination);
  const music=c.createGain();music.connect(out);let bus=music;
  if(cues&&off){music.gain.setValueAtTime(.42,0);music.gain.setValueAtTime(.42,off-.35);music.gain.linearRampToValueAtTime(1,off)}
  if(own){
    music.gain.setValueAtTime(0,0);music.gain.setValueAtTime(0,off-.9);music.gain.linearRampToValueAtTime(1,off);
    const s=c.createBufferSource(),g=c.createGain();s.buffer=own;s.connect(g);g.connect(out);
    g.gain.setValueAtTime(ownGain,0);g.gain.setValueAtTime(ownGain,off-.6);g.gain.linearRampToValueAtTime(0,off+.15);s.start(0);
  }
  const noise=c.createBuffer(1,RATE,RATE),n=noise.getChannelData(0);let seed=7;for(let i=0;i<RATE;i++){seed=(seed*16807)%2147483647;n[i]=seed/1073741823-1}
  const env=(t,a,d,v)=>{const g=c.createGain();g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(v,t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d);g.connect(bus);return g};
  const osc=(type,f0,f1,t,a,d,v,det=0)=>{if(t<0||t>=dur)return;const o=c.createOscillator();o.type=type;o.detune.value=det;o.frequency.setValueAtTime(f0,t);if(f1!==f0)o.frequency.exponentialRampToValueAtTime(f1,t+Math.min(d,.12));o.connect(env(t,a,d,v));o.start(t);o.stop(t+a+d+.05)};
  const hiss=(t,a,d,v,type,freq,to)=>{if(t<0||t>=dur)return;const x=c.createBufferSource(),q=c.createBiquadFilter();x.buffer=noise;x.loop=true;q.type=type;q.frequency.setValueAtTime(freq,t);if(to)q.frequency.exponentialRampToValueAtTime(to,t+a+d);x.connect(q);q.connect(env(t,a,d,v));x.start(t);x.stop(t+a+d+.05)};
  const hz=m=>440*Math.pow(2,(m-69)/12),kick=(t,v=.9)=>osc('sine',150,46,t,.003,.26,v),roots=bed.roots;
  /* the grid starts on the film's first frame and runs back under the clip */
  for(let b=-Math.ceil(off/B);off+b*B<dur;b++){
    const t=off+b*B,bar=Math.floor(b/4),root=roots[((bar%roots.length)+roots.length)%roots.length],beat=((b%4)+4)%4;
    if(id===0){kick(t);hiss(t+B/2,.002,.05,.16,'highpass',8000);if(beat%2)hiss(t,.002,.13,.22,'bandpass',1900);
      osc('triangle',hz(root),hz(root),t+B/2,.008,.2,.34);[0,7,12,15].forEach((iv,i)=>osc('sawtooth',hz(root+24+iv),hz(root+24+iv),t+i*B/4,.004,.11,.035,i%2?6:-6))}
    else if(id===1){if(beat===0||beat===2)kick(t,.75);if(beat===2)hiss(t,.003,.2,.18,'bandpass',1500);[0,1].forEach(i=>hiss(t+i*B/2+(i?B/12:0),.002,.04,.07,'highpass',7000));
      osc('sine',hz(root),hz(root),t,.02,B*.8,.4);if(beat===0||beat===2)[0,4,7,11].forEach((iv,i)=>{osc('triangle',hz(root+24+iv),hz(root+24+iv),t+i*.018,.012,B*1.6,.1);osc('sine',hz(root+36+iv),hz(root+36+iv),t+i*.018,.012,B,.03)});
      osc('sine',hz(root+36+[7,11,12,9][beat]),hz(root+36+[7,11,12,9][beat]),t+B*.5,.01,B*.6,.09)}
    else if(id===2){kick(t);hiss(t+B/2,.003,.11,.17,'highpass',6500);if(beat%2)hiss(t,.002,.1,.24,'bandpass',2400);
      [0,.5].forEach(x=>osc('square',hz(root),hz(root),t+x*B,.005,B*.32,.13));[.75,.25].forEach((x,i)=>{if((beat+i)%2===0)[0,3,7].forEach(iv=>osc('sawtooth',hz(root+36+iv),hz(root+36+iv),t+x*B,.004,.09,.05,iv?9:-9))});
      osc('square',hz(root+48+[0,7,3,10][beat]),hz(root+48+[0,7,3,10][beat]),t,.003,.07,.035)}
    else{if(beat===0||beat===2)kick(t,.85);if(beat===2)kick(t-B/2,.6);if(beat%2){[0,.012,.024].forEach(x=>hiss(t+x,.001,.05,.16,'bandpass',1300));hiss(t+.036,.002,.12,.18,'bandpass',1400)}
      [0,.25,.5,.75].forEach(x=>hiss(t+x*B,.001,.025,x?.04:.08,'highpass',9000));osc('triangle',hz(root-12),hz(root-12),t,.006,B*.4,.4);osc('triangle',hz(root),hz(root),t+B*.75,.006,B*.2,.25);
      [[0,0],[.75,4],[1.5,7]].forEach(([x,iv],i)=>{if(x<1||beat%2===0){const f=hz(root+24+[0,4,7,9][(beat+i)%4]);osc('sine',f,f,t+x*B,.002,.22,.17);osc('sine',f*4,f*4,t+x*B,.001,.05,.025)}})}
  }
  for(const x of [...(off?[0]:[]),...bed.cuts]){hiss(off+x-.32,.3,.05,.2,'bandpass',500,6000);osc('sine',90,38,off+x,.004,.5,.7)}
  if(cues){bus=c.createGain();bus.gain.value=1.1;bus.connect(out);
    const FX={tick:(t,v)=>{osc('sine',2100,1400,t,.001,.045,.2*v);hiss(t,.001,.02,.14*v,'highpass',5000)},knock:(t,v)=>{osc('triangle',430,170,t,.002,.12,.5*v);hiss(t,.001,.05,.25*v,'bandpass',900)},
      pop:(t,v)=>osc('sine',360,940,t,.004,.1,.42*v),hit:(t,v)=>{osc('sine',130,36,t,.003,.6,1*v);hiss(t,.002,.32,.5*v,'lowpass',1400,140)},whoosh:(t,v)=>hiss(t,.17,.2,.4*v,'bandpass',500,4200),
      squeak:(t,v)=>{osc('triangle',680,1300,t,.02,.11,.24*v);osc('triangle',1300,820,t+.14,.01,.13,.2*v)},click:(t,v)=>{hiss(t,.001,.018,.7*v,'highpass',2600);osc('square',1500,700,t,.001,.025,.2*v)},
      chime:(t,v)=>[0,4,7,12].forEach((iv,i)=>osc('sine',hz(roots[0]+36+iv),hz(roots[0]+36+iv),t+i*.055,.003,.7,.2*v)),rise:(t,v)=>[0,4,7,12].forEach((iv,i)=>osc('triangle',hz(roots[0]+24+iv),hz(roots[0]+24+iv),t+i*.06,.006,.14,.22*v)),
      creak:(t,v)=>[0,1,2,3,4].forEach(i=>osc('sawtooth',96+i*13,80+i*13,t+i*.1,.006,.06,.13*v))};
    for(const [t,name,v=1] of cues)FX[name](t,v);bus=music}
  /* a closing chord just after the last scene settles */
  [0,4,7].forEach((iv,i)=>{const f=hz(roots[0]+24+(id===0||id===2?[0,3,7][i]:iv));osc('triangle',f,f,off+bed.cuts[2]+B*2+i*.07,.005,.6,.14)});
  return master(await c.startRendering());
}

/* ---------- picture ---------- */
function loadClip(blob){
  return new Promise((res,rej)=>{
    const v=document.createElement('video');v.muted=true;v.playsInline=true;v.setAttribute('playsinline','');v.preload='auto';v.src=URL.createObjectURL(blob);
    const timer=setTimeout(()=>rej(new Error('clip timeout')),20000);
    v.onloadeddata=()=>{clearTimeout(timer);v.onloadeddata=null;res(v)};v.onerror=()=>{clearTimeout(timer);rej(new Error('clip cannot be played'))};v.load();
  });
}
const seekTo=(v,t)=>new Promise((res,rej)=>{
  t=Math.max(0,Math.min(t,(v.duration||CLIP)-.002));
  if(Math.abs(v.currentTime-t)<1e-4&&v.readyState>=2&&!v.seeking)return res();
  const timer=setTimeout(()=>rej(new Error('seek timeout')),5000);
  v.addEventListener('seeked',()=>{clearTimeout(timer);res()},{once:true});v.currentTime=t;
});
let scenesJs=null;
const loadScenes=()=>window.AFScenes?Promise.resolve():scenesJs=scenesJs||new Promise((res,rej)=>{const s=document.createElement('script');s.src='/app/scenes.js';s.onload=res;s.onerror=()=>{scenesJs=null;s.remove();rej(new Error('openings did not load'))};document.head.append(s)});
/* spec = {brand, style, hook, clip: <video>|null, opening: id|null}; draws the whole timeline at t */
function painter(canvas){
  let engine=E.create(canvas),spec=null,scene=null,sceneKey='',n=0;const g=canvas.getContext('2d');
  return{
    get engine(){return engine},
    async set(s){
      /* the story code may have loaded after this engine was made: only a newer engine can draw a story */
      if(s.brand.template&&!('template' in engine)){engine.dispose();engine=E.create(canvas)}
      if(s.style==='3d')try{await engine.load3d()}catch(e){}
      const my=++n,cuts=BEDS[(s.music|0)%BEDS.length].cuts,brand=lead=>({...s.brand,hook:lead?'':s.hook||'',cuts}),want=s.clip?null:s.opening||null;
      if(!await engine.setBrand(brand(s.clip||want)))return false;
      const key=want?want+JSON.stringify(s.brand):'';
      if(key!==sceneKey){
        let made=null;if(want)try{await loadScenes();made=await window.AFScenes.make(want,engine.brand)}catch(e){console.warn('opening not available',e)}
        if(my!==n){if(made)made.dispose();return false}
        if(scene)scene.dispose();scene=made;sceneKey=made?key:'';
      }
      /* no 3D on this device: the film alone, with the hook on it */
      if(want&&!scene){s={...s,opening:null};if(!await engine.setBrand(brand(false)))return false}
      spec=s;return true;
    },
    get cues(){return scene&&spec&&spec.opening&&!spec.clip?scene.cues:spec&&!spec.clip&&engine.cues||null},
    get spec(){return spec},
    get lead(){return!!spec&&!!(spec.clip||spec.opening)},
    get duration(){return this.lead?CLIP+FILM:FILM},
    draw(t){
      if(!spec)return;const v=spec.clip,w=canvas.width,h=canvas.height;
      if(v&&t<CLIP){
        g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.filter='none';g.shadowColor='transparent';
        const vw=v.videoWidth||9,vh=v.videoHeight||16,k=Math.max(w/vw,h/vh);g.imageSmoothingQuality='high';g.drawImage(v,(w-vw*k)/2,(h-vh*k)/2,vw*k,vh*k);
        engine.overlay(t,spec.hook);return;
      }
      if(this.lead&&!v&&t<CLIP){if(!scene.draw(g,t,spec.hook))engine.seek(0,'2d');return}
      const u=this.lead?t-CLIP:t;engine.seek(u,spec.style==='3d'?'3d':'2d');
      if(this.lead&&u<.2){g.setTransform(1,0,0,1,0,0);g.fillStyle=`rgba(255,255,255,${(.75*(1-u/.2)).toFixed(3)})`;g.fillRect(0,0,w,h)}
    },
    dispose(){n++;if(scene)scene.dispose();scene=null;engine.dispose()}
  };
}

/* ---------- live preview ---------- */
function player(canvas,{playButton,soundButton,clipAudio}={}){
  const p=painter(canvas),calm=matchMedia('(prefers-reduced-motion: reduce)');
  let playing=!calm.matches,t0=performance.now(),held=calm.matches?1.3:0,visible=true,reading='',last='',soundOn=false,ctx=null,src=null,buf=null,bufFor,lastT=0,busy=false;
  const clock=()=>playing?(performance.now()-t0)/1000:held;
  const stopSound=()=>{if(src){try{src.stop()}catch(e){}src=null}};
  async function startSound(){
    stopSound();if(!soundOn||!playing||reading||!ctx)return;
    const blob=p.spec&&p.spec.clip?p.spec.clip.afBlob:null,music=p.spec?p.spec.music|0:0,cues=p.cues,want=music+(blob?':'+blob.size:'')+(cues?p.spec.opening||p.spec.brand.template:'');
    if(!buf||bufFor!==want){bufFor=want;buf=null;const made=await soundtrack(blob,music,cues);if(bufFor!==want)return;buf=made}
    if(!buf||!soundOn||!playing)return;stopSound();src=ctx.createBufferSource();src.buffer=buf;src.connect(ctx.destination);src.start(0,Math.min(clock()%p.duration,buf.duration-.05));
  }
  function size(){const css=canvas.clientWidth||300,w=Math.min(720,Math.max(360,Math.round(css*Math.min(2,devicePixelRatio||1)/2)*2)),want=p.spec&&(p.spec.style==='3d'||p.spec.opening)?Math.min(w,648):w;
    if(canvas.width!==want){canvas.width=want;canvas.height=Math.round(want*16/9);last=''}}
  function syncClip(t){const v=p.spec&&p.spec.clip;if(!v)return;
    if(playing&&t<CLIP&&!reading){if(Math.abs(v.currentTime-t)>.3&&!v.seeking)v.currentTime=t;if(v.paused&&!v.ended)v.play().catch(()=>{})}
    else{if(!v.paused)v.pause();if(t<CLIP&&Math.abs(v.currentTime-t)>.05&&!v.seeking)v.currentTime=t}}
  function draw(force){
    size();
    if(reading){const t=clock();p.engine.reading(calm.matches?1.6:t,reading);return}
    if(!p.spec)return;const t=clock()%p.duration,inClip=!!p.spec.clip&&t<CLIP,key=Math.floor(t*FPS)+':'+canvas.width;
    syncClip(t);if(!force&&!inClip&&key===last)return;last=key;p.draw(inClip?t:Math.floor(t*FPS)/FPS);
  }
  function tick(){requestAnimationFrame(tick);if(!visible||document.hidden||busy||!canvas.isConnected)return;draw(false);
    if(!reading&&p.spec){const t=clock()%p.duration;if(soundOn&&playing&&t<lastT)startSound();lastT=t}}
  function label(){if(!playButton)return;playButton.classList.toggle('paused',!playing);playButton.setAttribute('aria-label',playing?'Pause video':'Play video')}
  function setPlaying(v){if(v===playing)return;if(v)t0=performance.now()-held*1000;else held=clock();playing=v;label();if(v)startSound();else{stopSound();draw(true)}}
  const restart=()=>{t0=performance.now();held=calm.matches&&!playing?1.3:0;lastT=0;last='';startSound()};
  if(playButton){label();playButton.onclick=()=>setPlaying(!playing)}
  if(soundButton)soundButton.onclick=async()=>{
    soundOn=!soundOn;soundButton.setAttribute('aria-pressed',String(soundOn));if(!soundOn){stopSound();return}
    try{const AC=window.AudioContext||window.webkitAudioContext;ctx=ctx||new AC();await ctx.resume();if(!playing)setPlaying(true);restart()}catch(e){soundOn=false;soundButton.setAttribute('aria-pressed','false')}
  };
  new IntersectionObserver(x=>{visible=x[0].isIntersecting;if(!visible)stopSound();else startSound()}).observe(canvas);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopSound();else startSound()});
  tick();
  return{
    /* keepTime: an edit redraws in place instead of starting over */
    async set(spec,{keepTime}={}){const ok=await p.set(spec);if(!ok)return false;reading='';last='';if(!keepTime)restart();draw(true);return true},
    reading(domain){reading=domain;stopSound();playing=true;label();t0=performance.now();draw(true)},
    show(t){setPlaying(false);held=t;reading='';draw(true)},
    pause(){setPlaying(false)},play(){setPlaying(true)},
    /* stop all drawing while a file is being made */
    busy(v){busy=v;if(v){stopSound();if(p.spec&&p.spec.clip)p.spec.clip.pause()}else{t0=performance.now();last='';startSound()}},
    get spec(){return p.spec}
  };
}

/* ---------- export: exact frames into an MP4 under 10 MB ---------- */
const TARGET=9.2e6,LIMIT=9.8e6,AUDIO_BPS=128000;
async function videoConfig(bitrate){
  if(!window.VideoEncoder||!window.VideoFrame)return null;
  for(const codec of ['avc1.640028','avc1.4d0028','avc1.420028']){
    const c={codec,width:1080,height:1920,bitrate,framerate:FPS,latencyMode:'quality',avc:{format:'avc'}};
    try{if((await VideoEncoder.isConfigSupported(c)).supported)return c}catch(e){}
  }return null;
}
async function encodeAudio(buf){
  if(!buf||!window.AudioEncoder||!window.AudioData)return null;
  const cfg={codec:'mp4a.40.2',sampleRate:RATE,numberOfChannels:2,bitrate:AUDIO_BPS};
  try{if(!(await AudioEncoder.isConfigSupported(cfg)).supported)return null}catch(e){return null}
  const samples=[];let description=null,fail=null;
  const enc=new AudioEncoder({output:(c,m)=>{const d=new Uint8Array(c.byteLength);c.copyTo(d);samples.push({data:d});const x=m&&m.decoderConfig&&m.decoderConfig.description;if(x)description=new Uint8Array(x.slice?x.slice(0):x)},error:e=>{fail=e}});
  enc.configure(cfg);
  for(let at=0;at<buf.length;at+=4800){const n=Math.min(4800,buf.length-at),data=new Float32Array(n*2);
    data.set(buf.getChannelData(0).subarray(at,at+n),0);data.set(buf.getChannelData(1).subarray(at,at+n),n);
    const a=new AudioData({format:'f32-planar',sampleRate:RATE,numberOfFrames:n,numberOfChannels:2,timestamp:Math.round(at/RATE*1e6),data});enc.encode(a);a.close()}
  await enc.flush();enc.close();if(fail||!description)return null;
  return{rate:RATE,channels:2,description,samples};
}
async function frames(cfg,paint,canvas,onProgress,stopped){
  const samples=[];let description=null,fail=null;
  const enc=new VideoEncoder({output:(c,m)=>{const d=new Uint8Array(c.byteLength);c.copyTo(d);samples.push({data:d,key:c.type==='key',pts:Math.round(c.timestamp*FPS/1e6)});
      const x=m&&m.decoderConfig&&m.decoderConfig.description;if(x)description=new Uint8Array(ArrayBuffer.isView(x)?x.buffer.slice(x.byteOffset,x.byteOffset+x.byteLength):x.slice(0))},error:e=>{fail=e}});
  const total=Math.round(paint.duration*FPS),clip=paint.spec.clip;
  try{
    enc.configure(cfg);
    for(let f=0;f<total;f++){
      if(stopped())return null;if(fail)throw fail;
      if(clip&&f<CLIP*FPS)await seekTo(clip,(f+.5)/FPS);
      paint.draw(f/FPS);
      const vf=new VideoFrame(canvas,{timestamp:Math.round(f*1e6/FPS),duration:Math.round(1e6/FPS)});enc.encode(vf,{keyFrame:f%60===0||(paint.lead&&f===CLIP*FPS)});vf.close();
      while(enc.encodeQueueSize>3&&!fail)await new Promise(r=>setTimeout(r,4));
      if(f%3===0){onProgress(f/total);await yieldUI()}
    }
    await enc.flush();if(fail)throw fail;
  }finally{if(enc.state!=='closed')enc.close()}
  if(!description||samples.length!==total)throw new Error('encoder gave '+samples.length+' of '+total+' frames');
  return{description,samples};
}
const recorderType=list=>window.MediaRecorder&&list.find(t=>MediaRecorder.isTypeSupported(t));
/* browsers without an exact encoder record the preview in real time */
async function record(paint,canvas,buf,onProgress,stopped){
  const type=recorderType(['video/mp4;codecs=avc1.640028,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm']);
  if(!type||!canvas.captureStream)throw new Error('no recorder');
  const dur=paint.duration,clip=paint.spec.clip;if(clip)await seekTo(clip,0);paint.draw(0);
  const stream=canvas.captureStream(FPS);let ctx=null,src=null;
  if(buf)try{const AC=window.AudioContext||window.webkitAudioContext;ctx=new AC();await ctx.resume();const d=ctx.createMediaStreamDestination();src=ctx.createBufferSource();src.buffer=buf;src.connect(d);stream.addTrack(d.stream.getAudioTracks()[0])}catch(e){src=null}
  const rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:Math.min(8e6,TARGET*8/dur-AUDIO_BPS)}),chunks=[];rec.ondataavailable=e=>e.data.size&&chunks.push(e.data);
  const done=new Promise((res,rej)=>{rec.onstop=res;rec.onerror=e=>rej(e.error||e)});
  rec.start(500);if(src)src.start();if(clip)clip.play().catch(()=>{});const t=performance.now();
  await new Promise(res=>{(function step(){const s=(performance.now()-t)/1000;if(s>=dur||stopped())return res();paint.draw(s);onProgress(s/dur);requestAnimationFrame(step)})()});
  rec.stop();await done;stream.getTracks().forEach(x=>x.stop());if(ctx)ctx.close();if(clip)clip.pause();
  if(stopped())return null;
  const ext=type.includes('mp4')?'mp4':'webm';
  return{blob:new Blob(chunks,{type:'video/'+ext}),ext,sound:!!src,duration:dur};
}
/* -> {blob, ext, sound, duration} or null if cancelled */
async function exportVideo({brand,style,hook,clipBlob,music,opening},{onProgress=()=>{},stopped=()=>false}={}){
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
  const paint=painter(canvas);let clip=null;
  try{
    if(window.AFScenes)window.AFScenes.hold(true);
    if(clipBlob){clip=await loadClip(clipBlob);clip.afBlob=clipBlob}
    await paint.set({brand,style,hook,clip,music,opening});
    const buf=await soundtrack(clipBlob||null,music,paint.cues),dur=paint.duration;
    let bitrate=Math.round(Math.min(8e6,TARGET*8/dur-AUDIO_BPS));
    if(await videoConfig(bitrate))try{
      const audio=await encodeAudio(buf);
      /* no AAC here but the browser can record MP4 with sound: keep the sound */
      if(!audio&&recorderType(['video/mp4;codecs=avc1.640028,mp4a.40.2']))return await record(paint,canvas,buf,onProgress,stopped);
      let blob=null;
      for(let pass=0;pass<3;pass++){
        const video=await frames(await videoConfig(bitrate),paint,canvas,onProgress,stopped);if(!video)return null;
        blob=AFMp4.mux({video:{width:1080,height:1920,fps:FPS,...video},audio});
        if(blob.size<=LIMIT)break;bitrate=Math.round(bitrate*TARGET/blob.size*.95);
      }
      return{blob,ext:'mp4',sound:!!audio,duration:dur};
    }catch(e){console.warn('exact-frame export failed, recording instead',e)}
    return await record(paint,canvas,buf,onProgress,stopped);
  }finally{paint.dispose();if(window.AFScenes)window.AFScenes.hold(false);if(clip){clip.removeAttribute('src');clip.load()}}
}

window.AFFilm={player,exportVideo,loadClip,loadScenes,soundtrack,CLIP,FILM,BEDS:BEDS.length};
})();
