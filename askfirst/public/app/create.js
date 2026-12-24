/* /create and /login: one page. Account, make a video, edit, download, plan. */
(function(){
"use strict";
const {STYLES,styleOf,OPENINGS,openingOf,lookOf:pickOf,labelOf,openTile,TEMPLATES,templateOf,storyBrand,GOALS,esc,api,readLink,brandFrom,normalise,hostOf,short,demo,inApp,outNote}=window.AFC;
const F=window.AFFilm,E=window.AFEngine;
/* THE PICKER: what a customer can choose, in this order. One line here switches a look on or off.
   The AI styles show only while the server says they are on (me.ai); launch is 2D and 3D animation. */
const PICKS=['2d',...OPENINGS.map(o=>'open:'+o.id),'3d','cartoon','clay','anime','real'];
const isAI=v=>!v.startsWith('open:')&&!!styleOf(v).ai;
const picks=()=>PICKS.filter(v=>(me&&me.ai)||!isAI(v));
/* the big cards: the story animation (the '2d' choice while templates are on) and the 3D openings; the rest sit behind "Or a simpler look" */
const isMain=v=>v.startsWith('open:')||(v==='2d'&&TEMPLATES.length>0);
const opens=()=>picks().filter(isMain),plain=()=>picks().filter(v=>!isMain(v));
/* a link or a saved choice never reaches a look that is switched off */
const offered=i=>!i||picks().includes(i.opening?'open:'+i.opening:i.style)?i:{...i,style:'2d',opening:''};
/* a video made with a look that is now off shows as its 2D film */
const shownAs=v=>!me.ai&&styleOf(v.style).ai?{...v,style:'2d',status:'ready',clip:false,rendersLeft:0,error:undefined}:v;
/* A story replaces the opening. The customer's own pick wins: an opening or 3D stays, unless they switch on the video page. */
const storyPick=i=>TEMPLATES.length>0&&!i.opening&&i.style==='2d';
const nameOf=i=>storyPick(i)?'Story animation':labelOf(i);
/* a preview before there is a script: their brand in the first story that is on, else the opening or film they picked */
function previewOf(brand,i){
  const story=storyPick(i);
  return{style:i.style==='3d'?'3d':'2d',opening:i.opening||undefined,
    brand:async()=>{const b=await brand;return story?storyBrand(b,{hook:b.lines[0]},{template:TEMPLATES.includes('story-mess')?'story-mess':TEMPLATES[0]}):b}};
}
const $=(s,r=document)=>r.querySelector(s);
const app=$('#app');
const HELP='askfirsthelp@gmail.com';
const store={get(k){try{return JSON.parse(sessionStorage.getItem(k))}catch(e){return null}},set(k,v){try{sessionStorage.setItem(k,JSON.stringify(v))}catch(e){}},del(k){try{sessionStorage.removeItem(k)}catch(e){}}};
let me=null,view=0,flash=null,offerPlan=false,starting=false,exporting=null,leaveView=()=>{};
const clips=new Map();
const calm=matchMedia('(prefers-reduced-motion: reduce)');
let signedIn=false,lastVideos=null;

/* ---------- small moving previews ----------
   Drawn by the same engine as the videos. Only what is on screen has an engine, and one frame budget is shared. */
const minis=[];let raf=0,turn=0;
function mini(canvas,o){
  if(o.opening){const h=openTile(canvas,o.opening,o.brand(),o.hook),m={c:canvas,o,engine:null,io:{disconnect:()=>h.dispose()}};minis.push(m);return m}
  const m={c:canvas,o,engine:null,ready:false,visible:false,still:false,last:0,t0:performance.now()};
  m.io=new IntersectionObserver(x=>{m.visible=x[x.length-1].isIntersecting;if(m.visible)wake(m);else sleep(m)},{rootMargin:'80px'});
  m.io.observe(canvas);minis.push(m);if(!raf&&!calm.matches)raf=requestAnimationFrame(loop);return m;
}
async function wake(m){
  if(m.engine||m.still)return;let en=m.engine=E.create(m.c);const o=m.o;
  try{
    if(o.reading){const d=o.reading;m.draw=t=>en.reading(t,d)}
    else{const b=await o.brand();if(m.engine!==en)return;
      /* the story code may have loaded while we waited: only a newer engine can draw a story */
      if(b.template&&!('template' in en)){en.dispose();en=m.engine=E.create(m.c)}
      if(o.sketch){const g=m.c.getContext('2d');m.draw=t=>sketch(g,m.c.width,o.sketch,b,o.hook||b.lines[0]||b.name,t)}
      else{if(o.style==='3d')await en.load3d();
        if(!await en.setBrand({...b,layout:o.layout??1,hook:o.hook||''})||m.engine!==en)return;m.draw=t=>en.seek(t,o.style)}}
    /* one live 3D scene at a time: a phone has few of them. The others are a single frame. */
    const still=o.style==='3d'&&minis.some(x=>x!==m&&x.ready&&x.o.style==='3d'&&x.engine);
    m.draw(o.reading?1.6:calm.matches||still?1.6:(performance.now()-m.t0)/1000%9);m.ready=true;m.c.classList.add('on');
    if(still){m.still=true;sleep(m)}
  }catch(e){console.warn('preview',e)}
}
function sleep(m){if(m.engine){m.engine.dispose();m.engine=null}m.ready=false}
function loop(now){
  raf=minis.length?requestAnimationFrame(loop):0;if(document.hidden||exporting)return;
  const start=performance.now();
  for(let n=0;n<minis.length&&performance.now()-start<10;n++){const m=minis[turn++%minis.length];
    if(!m.ready||!m.visible||now-m.last<60)continue;m.last=now;m.draw((now-m.t0)/1000%9)}
}
function killMinis(root){
  for(let i=minis.length-1;i>=0;i--){const m=minis[i];if(root&&!root.contains(m.c)&&m.c.isConnected)continue;m.io.disconnect();sleep(m);minis.splice(i,1)}
}
/* The AI styles make their opening clip only after the words are approved, so their card is a drawn sketch of the look, and says so. */
function sketch(g,W,kind,b,hook,t){
  const [a,c=a]=b.colors||['#ff2d55'],k=W/360,TAU=Math.PI*2;g.setTransform(k,0,0,k,0,0);g.globalAlpha=1;g.filter='none';g.shadowColor='transparent';
  const grad=(y0,y1,p,q)=>{const l=g.createLinearGradient(0,y0,0,y1);l.addColorStop(0,p);l.addColorStop(1,q);return l};
  const ball=(x,y,r,fill)=>{g.fillStyle=fill;g.beginPath();g.arc(x,y,r,0,TAU);g.fill()};
  const shine=(x,y,r,col)=>{const q=g.createRadialGradient(x-r*.35,y-r*.4,r*.05,x,y,r);q.addColorStop(0,'#fff');q.addColorStop(.3,col);q.addColorStop(1,'#1a1330');ball(x,y,r,q)};
  if(kind==='cartoon'){
    g.fillStyle=grad(0,640,'#8fd3ff','#ffe3c2');g.fillRect(0,0,360,640);g.fillStyle='#7ed08a';g.beginPath();g.ellipse(180,660,300,170,0,0,TAU);g.fill();
    for(const [x,y,r,col,ph] of [[105,455,66,a,0],[250,485,48,c,1.7],[200,370,30,'#ffd23f',3.1]]){const j=Math.abs(Math.sin(t*2.4+ph))*46;
      g.fillStyle='rgba(0,0,0,.18)';g.beginPath();g.ellipse(x,y+r+6,r*(1-j/160),10,0,0,TAU);g.fill();shine(x,y-j,r,col);
      if(r>60){for(const e of [-20,20]){ball(x+e,y-j-6,13,'#fff');ball(x+e+Math.sin(t)*4,y-j-4,6,'#111')}}}
  }else if(kind==='clay'){
    const s=Math.floor(t*8)/8; /* stop motion */
    g.fillStyle='#e8cdb4';g.fillRect(0,0,360,640);g.fillStyle='#d3ab8c';g.fillRect(0,500,360,140);
    for(const [x,y,r,col,n] of [[110,440,78,a,1],[255,465,56,c,2],[195,365,38,'#f4a259',3]]){
      g.fillStyle=col;g.shadowColor='rgba(80,40,20,.45)';g.shadowBlur=18;g.shadowOffsetY=14*k;g.beginPath();
      for(let i=0;i<=40;i++){const u=i/40*TAU,q=r*(1+.07*Math.sin(u*3+n*2+s*3)+.04*Math.sin(u*5-s*4));const px=x+Math.cos(u)*q,py=y+Math.sin(u)*q*.92+Math.sin(s*2+n)*9;i?g.lineTo(px,py):g.moveTo(px,py)}
      g.fill();g.shadowColor='transparent';g.fillStyle='rgba(255,255,255,.22)';g.beginPath();g.ellipse(x-r*.3,y-r*.38,r*.26,r*.15,-.6,0,TAU);g.fill()}
  }else if(kind==='anime'){
    g.fillStyle=grad(0,640,'#2b3a8c','#ffb0a1');g.fillRect(0,0,360,640);ball(265,330,52,'#fff3c4');
    for(const [x,y,z,v] of [[60,430,1.2,16],[260,500,1.5,26],[150,385,.7,9]]){const px=(x+t*v)%520-80;
      for(const [col,dy] of [['#c9b6f2',7],['#fff',0]])for(const [ox,oy,r] of [[0,0,34],[34,-16,42],[78,0,30]])ball(px+ox*z,y+(oy+dy)*z,r*z,col)}
    g.strokeStyle='rgba(255,255,255,.75)';g.lineWidth=3;g.lineCap='round';
    for(let i=0;i<14;i++){const y=(i*97)%330+270,x=400-((t*520+i*133)%520);g.beginPath();g.moveTo(x,y);g.lineTo(x+40+i%4*14,y);g.stroke()}
    g.fillStyle=a;g.beginPath();g.moveTo(0,640);g.lineTo(0,560);g.quadraticCurveTo(120,500,230,575);g.quadraticCurveTo(300,620,360,540);g.lineTo(360,640);g.fill();
  }else{
    g.fillStyle=grad(0,640,'#171a22','#3a2a22');g.fillRect(0,0,360,640);
    for(let i=0;i<22;i++){const x=(i*83)%360+Math.sin(t*.5+i)*14,y=(i*149)%430+180+Math.cos(t*.4+i)*10,r=10+(i*7)%30;
      const q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,i%3?'rgba(255,196,130,.55)':a+'99');q.addColorStop(.7,i%3?'rgba(255,196,130,.22)':a+'44');q.addColorStop(1,'rgba(0,0,0,0)');ball(x,y,r,q)}
    g.fillStyle=grad(470,640,'#4a3526','#120d0a');g.fillRect(0,500,360,140);
  }
  /* their words, the way the finished video lays them over the clip */
  g.textAlign='center';g.textBaseline='middle';g.font='900 38px -apple-system,system-ui,"Segoe UI",sans-serif';
  const lines=[''];for(const w of String(hook).split(/\s+/)){const last=lines[lines.length-1],next=last?last+' '+w:w;if(g.measureText(next).width>310&&last)lines.push(w);else lines[lines.length-1]=next}
  g.shadowColor='rgba(0,0,0,.65)';g.shadowBlur=12;g.fillStyle='#fff';lines.slice(0,4).forEach((l,i)=>g.fillText(l,180,110+i*44,330));g.shadowColor='transparent';
}

/* one brand per link; the invented demo until there is one */
const brands=new Map();
function brandFor(href){
  if(!href)return Promise.resolve(demo());
  if(!brands.has(href))brands.set(href,(async()=>{let read=null;try{read=await readLink(href)}catch(e){}
    const b=await brandFrom(read||{},hostOf(href),!!read);b.unread=!read;if(!read)brands.delete(href);return b})());
  return brands.get(href);
}

const day=iso=>{const d=new Date(iso);return isNaN(d)?'':d.toLocaleDateString('en-GB',{day:'numeric',month:'short'})};
const active=()=>!!(me&&me.plan&&me.plan.active);
const owes=()=>!!(me&&me.plan&&!me.plan.active);
const canMake=()=>!me?false:active()?me.plan.used<me.plan.limit:me.freeLeft>0;
const LOGGED_OUT='You were logged out. Log in to carry on. Your videos are safe.';
async function loadMe(){me=await api('/api/me');$('#test').hidden=!me.test;$('#mine').hidden=$('#logout').hidden=!me.user;
  if(me.user)signedIn=true;else if(signedIn){signedIn=false;lastVideos=null;flash={bad:true,text:LOGGED_OUT}}return me}
async function expired(){await loadMe().catch(()=>{});if(!flash)flash={bad:true,text:LOGGED_OUT};return authView('login')}
/* what happened, and one next step */
let bannerAct=null;
function bannerHtml(){
  if(!flash)return'';const f=flash;flash=null;bannerAct=f.act||null;
  const step=!f.act?'':f.act.href?`<a class="step" href="${esc(f.act.href)}">${esc(f.act.label)}</a>`:`<button type="button" class="step" id="bstep">${esc(f.act.label)}</button>`;
  return`<div class="banner${f.bad?' bad':''}" role="${f.bad?'alert':'status'}">${esc(f.text)}${step}</div>`;
}
const wireBanner=()=>{const b=$('#bstep');if(b&&bannerAct)b.onclick=()=>bannerAct.run(b)};
const mail=subject=>({label:'Email us',href:`mailto:${HELP}?subject=${encodeURIComponent(subject)}`});
function screen(html,kind){leaveView();leaveView=()=>{};killMinis();view++;app.className='app'+(kind?' '+kind:'');app.innerHTML=html;wireBanner();scrollTo(0,0);return view}
function go(path,replace){history[replace?'replaceState':'pushState']({},'',path);return route()}
function fatal(e){screen(`<div class="banner bad" role="alert">${esc(e.message)} Nothing is lost.</div><button class="btn" id="retry">Try again</button>`);$('#retry').onclick=()=>boot()}

/* the address that reaches this same choice in another browser, where nothing is carried over */
const outLink=i=>location.origin+(i?'/create?'+new URLSearchParams({url:i.url,style:i.style,opening:i.opening||'',goal:i.goal||'ad'}):location.pathname+location.search);
/* ---------- account ---------- */
function authView(mode){
  const intent=offered(store.get('af_intent')),signup=mode!=='login',google=me.providers&&me.providers.includes('google');
  const st=intent&&{ai:styleOf(intent.style).ai,label:nameOf(intent)},domain=intent&&hostOf(intent.url);
  screen(`${bannerHtml()}
    <div class="authgrid">
      <div class="authhead"><h1>${signup?(intent?'Your video is one step away':'Make your first video'):'Log in'}</h1>
        <p class="sub">${intent?`${esc(st.label)} ${esc((GOALS[intent.goal]||'ad').toLowerCase())} for <b>${esc(domain)}</b>.`:signup?'Paste your product link and get a marketing video.':'Welcome back.'}</p>
        ${signup?'<p class="free"><b>Free, no card.</b> Later, only if you want more: US$99 a month for 10.</p>':''}</div>
      <div class="peek"><div class="screen"><canvas id="peek" width="540" height="960" role="img" aria-label="${intent?'Moving preview of your video':'Example video for an invented app'}"></canvas>
        <span class="badge">${intent?(st.ai?'Product film. AI opening comes next':'Preview of your video'):'Demo: an invented app'}</span></div></div>
      <div class="authside">
        ${inApp?outNote(outLink(intent)):''}
        <form id="auth" class="panel" novalidate>
          ${google?`<a class="btn gbtn" id="google" href="/api/auth/google?next=%2Fcreate">Continue with Google</a><div class="or">or with email</div>`:''}
          <label class="f" for="email">Email</label>
          <input class="in" id="email" type="email" name="email" inputmode="email" autocomplete="${signup?'email':'username'}" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" aria-describedby="autherr" required>
          <label class="f" for="password">Password${signup?' (8 characters or more)':''}</label>
          <div class="pw"><input class="in" id="password" type="password" name="password" autocomplete="${signup?'new-password':'current-password'}" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" minlength="8" aria-describedby="autherr" required><button type="button" id="showpw" aria-pressed="false" aria-controls="password">Show<span class="sr"> password</span></button></div>
          <p class="status err" id="autherr" role="alert"></p>
          <button class="btn" id="authgo" type="submit">${signup?(intent?'Sign up and make my video':'Sign up free'):'Log in'}</button>
          ${signup?'<p class="note center">By signing up you agree to the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.</p>':`<p class="note center">Forgot your password? Email <a href="mailto:${HELP}?subject=Password%20help">${HELP}</a> from the same address.</p>`}
        </form>
        <p class="center swap">${signup?'Have an account?':'New here?'} <button type="button" class="link" id="swap">${signup?'Log in':'Sign up free'}</button></p>
      </div>
    </div>`,'auth');
  mini($('#peek'),previewOf(brandFor(intent&&intent.url),intent||{style:'2d'}));
  $('#swap').onclick=()=>authView(signup?'login':'signup');
  const g=$('#google');if(g)g.onclick=()=>store.set('af_google',1);
  $('#showpw').onclick=e=>{const i=$('#password'),show=i.type==='password';i.type=show?'text':'password';const b=e.currentTarget;b.setAttribute('aria-pressed',String(show));b.firstChild.textContent=show?'Hide':'Show'};
  const err=$('#autherr'),bad=(el,text)=>{err.textContent=text;if(el){el.setAttribute('aria-invalid','true');el.focus()}};
  app.querySelectorAll('.in').forEach(i=>i.oninput=()=>{i.removeAttribute('aria-invalid');err.textContent=''});
  $('#auth').onsubmit=async ev=>{
    ev.preventDefault();
    const email=$('#email').value.trim(),password=$('#password').value,btn=$('#authgo'),label=btn.textContent;
    if(!/^\S+@\S+\.\S+$/.test(email))return bad($('#email'),'Type your email address, like you@yourapp.com.');
    if(password.length<8)return bad($('#password'),signup?'Use a password of 8 characters or more.':'Passwords here have 8 characters or more.');
    err.textContent='';btn.disabled=true;btn.textContent=signup?'Creating your account…':'Logging in…';
    try{
      await api(signup?'/api/auth/signup':'/api/auth/login',{method:'POST',body:{email,password}});
      await loadMe();
      if(!me.user)throw new Error('You are signed up, but this browser did not keep you logged in. Allow cookies and try again.');
      /* back to the video or the new-video form they were on */
      const q=new URLSearchParams(location.search);history.replaceState({},'',location.pathname!=='/login'&&(q.get('v')||q.get('new'))?'/create'+location.search:'/create');
      if(store.get('af_session'))return boot(); /* back from Stripe logged out: confirm the payment now */
      const pending=store.get('af_intent');
      if(signup&&pending)return start(pending);
      return route();
    }catch(e){
      btn.disabled=false;btn.textContent=label;
      if(e.code==='exists'){authView('login');$('#email').value=email;$('#autherr').textContent=e.message+' Log in below.';return}
      bad(e.code==='bad_email'?$('#email'):null,e.message);
    }
  };
}

/* ---------- making a new one ---------- */
/* the progress screen: their own preview, and what is happening in plain words */
const workHtml=(title,steps,note)=>`<div class="making"><div class="screen"><canvas id="working" width="360" height="640" role="img" aria-label="Preview"></canvas></div>
  <div class="panel" role="status"><div class="work"><span class="spin" aria-hidden="true"></span><div><b id="stagetext">${title}</b>${steps}<p class="note">${note}</p></div></div></div></div>`;
/* ---------- the optional card: make it sound like you ---------- */
const VOICE='af_voice:'; /* what they typed, per site, kept in this browser only */
/* Resolves with what to send when they press the button, or null if they leave. */
function voiceCard(intent,b,head){
  const key=VOICE+b.domain;
  let kept={};try{kept=JSON.parse(localStorage.getItem(key))||{}}catch(e){}
  screen(`${head('Before we write it')}<div class="making voice"><div class="screen"><canvas id="working" width="360" height="640" role="img" aria-label="Preview of your video"></canvas></div>
    <form class="panel" id="voice" novalidate><h2>Make it sound like you <small>(optional)</small></h2>
      <label class="f">Your social links<textarea id="vlinks" rows="3" maxlength="900" placeholder="youtube.com/@yourapp" autocapitalize="off" autocorrect="off" spellcheck="false" aria-describedby="vhelp"></textarea></label>
      <p class="note" id="vhelp">Up to 3, one per line: YouTube, LinkedIn, your website or a single X post. If we can’t read a link, paste a caption instead.</p>
      <ul class="found" id="vfound" aria-live="polite"></ul>
      <label class="f" id="vcapbox" hidden>One of your best captions<textarea id="vcap" rows="3" maxlength="600"></textarea></label>
      <label class="f">Who pays you, and why?<textarea id="vnote" rows="3" maxlength="300" placeholder="Freelancers who chase late invoices. They pay to get paid on time." aria-describedby="vfrom"></textarea></label>
      <p class="note" id="vfrom" role="status"></p>
      <button type="submit" class="btn" id="write">Write my video</button>
      <p class="note center">What you add is read and sent to our AI provider to write the script.</p>
      <button type="button" class="link" id="vback">Back</button>
    </form></div>`);
  starting=true;
  mini($('#working'),previewOf(b,intent));
  const f=$('#voice'),links=$('#vlinks'),cap=$('#vcap'),capbox=$('#vcapbox'),note=$('#vnote'),from=$('#vfrom'),list=$('#vfound');
  let edited=typeof kept.note==='string',found=[],asked='',checking=Promise.resolve(),timer=0;
  links.value=kept.links||'';cap.value=kept.caption||'';note.value=edited?kept.note:'';
  capbox.hidden=!cap.value;from.textContent=edited&&kept.note?'From last time. Change it if it’s wrong.':'';
  const save=()=>keep(key,{links:links.value,caption:cap.value,note:edited?note.value:undefined});
  const show=(r,extra)=>{
    list.innerHTML=r.map(x=>x.ok?`<li class="yes"><b>${esc(x.site)}</b> ${esc(short(x.text,90))}</li>`:`<li class="no">${esc(x.text)}</li>`).join('')+(extra?'<li class="no">Only the first 3 links are used.</li>':'');
    capbox.hidden=!cap.value&&!r.some(x=>!x.ok);
  };
  function check(){
    clearTimeout(timer);
    const all=links.value.split(/[\s,]+/).filter(Boolean),three=all.slice(0,3),want=three.join(' ');
    if(want===asked)return checking;asked=want;found=[];
    if(!three.length){show([]);return checking=Promise.resolve()}
    list.innerHTML='<li>Reading your links…</li>';
    return checking=api('/api/read?'+three.map(l=>'link='+encodeURIComponent(l)).join('&'),{timeout:12000}).then(
      j=>{if(want===asked){found=j.links||[];show(found,all.length>3)}},
      ()=>{if(want===asked){asked='';show([{ok:false,text:'We couldn’t read your links just now. Paste one of your best captions instead.'}])}});
  }
  links.oninput=()=>{save();clearTimeout(timer);timer=setTimeout(()=>{if(links.value.trim().split(/[\s,]+/).every(x=>/.\../.test(x)))check()},1200)}; /* not while half typed */
  links.onchange=check;cap.oninput=save;
  note.oninput=()=>{edited=true;from.textContent='';save()};
  if(links.value)check();
  if(!edited){
    const own=short(b.description||b.headline,200); /* the site's own words, if no better guess */
    from.textContent='Looking at your site…';
    api('/api/guess',{method:'POST',timeout:30000,body:{url:intent.url,brand:{name:b.name,headline:short(b.headline,120),description:short(b.description,220)}}})
      .then(j=>j.guess||own,()=>own).then(g=>{if(edited||!f.isConnected)return;note.value=g;from.textContent=g?'Our guess from your site. Change it if it’s wrong.':''});
  }
  return new Promise(done=>{
    leaveView=()=>{clearTimeout(timer);starting=false;done(null)};
    $('#vback').onclick=()=>dashboard();
    f.onsubmit=async ev=>{
      ev.preventDefault();const btn=$('#write');if(btn.disabled)return;btn.disabled=true;
      if(links.value.trim()){btn.textContent='Reading your links…';await check()}
      if(!f.isConnected)return;
      save();leaveView=()=>{};
      done({note:edited?note.value:'',guess:edited?'':note.value,caption:capbox.hidden?'':cap.value,social:found.filter(x=>x.ok).map(x=>x.site+': '+x.text)});
    };
  });
}
async function start(intent){
  if(starting)return;starting=true;
  intent=offered(intent);
  const s=styleOf(intent.style),domain=hostOf(intent.url);
  /* kept until the request goes: Back or a reload brings them to it again */
  store.set('af_intent',intent);store.del('af_pending');
  history.replaceState({},'','/create');
  const head=title=>`<div><h1>${title}</h1><p class="sub">${esc(domain)} · ${esc(nameOf(intent))} · ${esc(GOALS[intent.goal]||'Ad')}</p></div>`;
  const making=(title,read,done)=>screen(head('Making your video')+workHtml(title,
    `<ol class="stages"><li id="st1" class="${done?'done':'now'}">${read}</li><li id="st2"${done?' class="now"':''}>Write your script</li>${s.ai?'<li id="st3">Make the opening clip</li>':''}</ol>`,
    'This can take up to a minute. If the page reloads, we pick up where we were.'));
  let token=making('Reading your site…','Read your site');
  leaveView=()=>{starting=false};
  mini($('#working'),{reading:domain});
  try{
    const b=await brandFor(intent.url);
    if(token!==view)return; /* they moved on before anything was made */
    const voice=await voiceCard(intent,b,head);
    if(!voice)return;
    /* consumed before the request: a refresh or the back button can never make it twice */
    store.del('af_intent');store.set('af_pending',{...intent,at:Date.now(),known:lastVideos&&lastVideos.map(v=>v.id)});
    token=making('Writing your script…',b.unread?'Could not read your site, using your link':'Read your site',true);starting=true;
    mini($('#working'),previewOf(b,intent));
    const {video}=await api('/api/videos',{method:'POST',timeout:120000,body:{url:intent.url,style:s.id,opening:intent.opening||undefined,goal:intent.goal==='organic'?'organic':'ad',
      voice,brand:{name:b.name,domain:b.domain,headline:short(b.headline,200),description:short(b.description,500)}}});
    store.del('af_pending');await loadMe().catch(()=>{});starting=false;
    if(token!==view)return; /* they moved on; it is in My videos */
    history.replaceState({},'','/create?v='+encodeURIComponent(video.id));
    return videoView(video.id,video,s.ai&&video.status==='script');
  }catch(e){
    starting=false;store.del('af_pending');
    store.set('af_intent',intent);
    if(e.code==='login')return expired();
    await loadMe().catch(()=>{});
    /* a free-video limit (site, network, AI styles today) can refuse with the free one unused: always say why */
    offerPlan=e.code==='need_plan';
    const yours=!active()&&me.freeLeft>0?' Your free video is still yours.':'';
    const why=e.code==='slow_down'?'We’re at today’s limit, try again tomorrow.'+(yours||' Nothing was used up.'):e.code==='not_open'?`${e.message} Nothing was used up.`:e.code==='need_plan'?e.message+yours:e.message;
    flash={bad:true,text:why,act:e.code==='not_open'?mail('When does video making open?'):null};
    if(token===view)return dashboard();
  }
}

/* ---------- plan ---------- */
/* what 10 a month looks like for their brand: the stories and openings on offer, drawn here and now */
const showcase=()=>[...TEMPLATES,...opens().filter(v=>v.startsWith('open:'))].slice(0,6);
function upgradeHtml(title){
  return`<section class="card upsell" id="upgrade" aria-labelledby="up-h">
    <h2 id="up-h">${title}</h2>
    <div class="ten" aria-hidden="true">${showcase().map(()=>'<canvas width="270" height="480"></canvas>').join('')}</div>
    <p class="note" id="tencap"></p>
    <div class="buy">
    <p class="price">US$99 <small>a month</small></p>
    <ul class="ticks"><li>10 videos every month, ads or organic posts</li><li>Story animations, 3D openings and motion films, every line editable</li><li>Change the words and download again as often as you like</li><li>Cancel any time</li></ul>
    <button type="button" class="btn" id="subscribe">Get 10 videos a month</button>
    <p class="status" id="suberr" role="alert"></p>
    <p class="note">Secure payment by Stripe. Renews monthly until you cancel. Not happy with your first month? Email us and we refund it in full.</p>
    </div>
  </section>`;
}
async function subscribe(b){
  const label=b.textContent,say=t=>{const el=$('#suberr');if(el)el.textContent=t;else{flash={bad:true,text:t,act:mail('Checkout')};dashboard()}};
  b.disabled=true;b.textContent='Opening checkout…';if($('#suberr'))$('#suberr').textContent='';
  addEventListener('pageshow',()=>{b.disabled=false;b.textContent=label},{once:true});
  try{const {url}=await api('/api/billing/subscribe',{method:'POST'});location.assign(url)}
  catch(e){if(e.code==='login')return expired();if(e.code==='already_subscribed'){flash={text:e.message};return go('/create',true)}b.disabled=false;b.textContent=label;
    say(e.message+(e.code==='not_open'?' Nothing was charged. Email '+HELP+'.':''))}
}
function wireUpgrade(brand,hook){
  const b=$('#subscribe');if(!b)return;
  b.onclick=()=>subscribe(b);
  if(me.ready&&!me.ready.billing){b.disabled=true;$('#suberr').innerHTML=`Payments are not open yet. <a href="mailto:${HELP}?subject=10%20videos%20a%20month">Email us</a> and we will tell you when.`}
  const card=$('#upgrade');
  brand.then(x=>{if(!card.isConnected)return;
    $('#tencap').textContent=`${showcase().length} looks for ${x.name}, drawn in your browser just now. Use any of them in your 10.`;
    card.querySelectorAll('.ten canvas').forEach((c,i)=>{const id=showcase()[i];
      mini(c,TEMPLATES.includes(id)?{style:'2d',hook,brand:()=>storyBrand(x,{hook},{template:id})}:{brand:async()=>x,opening:pickOf(id).opening,hook})})});
}
/* the month at a glance, and cancelling, in one place */
function planHtml(){
  if(!active())return'';
  const p=me.plan,left=Math.max(0,p.limit-p.used);
  return`<section class="panel" id="plan" aria-label="Your plan">
    <p class="left"><b>${left}</b> of ${p.limit} videos left this month</p>
    <div class="meter" aria-hidden="true"><i style="width:${Math.min(100,left/p.limit*100)}%"></i></div>
    <p class="note">${p.used} of ${p.limit} used this month, ${p.cancelAtEnd?'ends':'renews'} ${esc(day(p.renews))}.</p>
    <p class="note">${p.cancelAtEnd?`Cancelled. You will not be charged again.${p.used<p.limit?` You can make videos until ${esc(day(p.renews))}.`:''}`:'US$99 a month. Unused videos do not carry over.'}</p>
    <button type="button" class="link" id="${p.cancelAtEnd?'resume':'cancel'}">${p.cancelAtEnd?'Resume plan':'Cancel plan'}</button>
    <p class="status err" id="planerr" role="alert"></p></section>`;
}
/* a renewal that failed: pay the open invoice, or end the plan now */
function owedHtml(){
  if(!owes())return'';
  const url=me.plan.invoiceUrl||'';
  return`<section class="panel" id="owed" aria-labelledby="owed-h">
    <div class="banner bad" role="alert" style="margin-bottom:12px"><h2 id="owed-h">Your payment did not go through</h2></div>
    <p class="sub">Your plan is paused until the open invoice is paid.</p>
    ${url.startsWith('https://')?`<a class="btn" id="payinvoice" href="${esc(url)}" target="_blank" rel="noopener">Pay the open invoice</a><p class="note">Paid? Refresh this page after a minute.</p>`:''}
    <button type="button" class="link" id="cancel">Cancel plan</button>
    <p class="note">Cancelling ends the plan now and stops further payment attempts. Help: <a href="mailto:${HELP}">${HELP}</a></p>
    <p class="status err" id="planerr" role="alert"></p></section>`;
}
function wirePlan(){
  let armed=false;
  const send=async(resume,b)=>{b.disabled=true;
    try{const j=await api('/api/billing/cancel',{method:'POST',body:{resume}});if(j.plan)me.plan=j.plan;await loadMe();
      flash={text:resume?'Your plan is back on.':'Plan cancelled. You will not be charged again.'};dashboard()}
    catch(e){if(e.code==='login')return expired();b.disabled=false;$('#planerr').textContent=e.message+' Try again, or email '+HELP+'.'}};
  const c=$('#cancel'),r=$('#resume');
  if(c)c.onclick=()=>{if(!armed){armed=true;c.textContent='Tap again to cancel the plan';return}send(false,c)};
  if(r)r.onclick=()=>send(true,r);
}

/* ---------- my videos ---------- */
const STATUS={script:'Script ready',rendering:'Making clip',ready:'Ready',failed:'Failed'};
const plus='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
function gridHtml(videos,tile){
  if(!videos.length&&!tile)return'';
  return`<section aria-labelledby="past-h"><h2 id="past-h" class="sr">Your videos, newest first</h2><ul class="vids">${tile?`<li><button type="button" class="tile newtile" id="newtile">${plus}<b>New video</b></button></li>`:''}${videos.map(v=>`<li><button type="button" class="tile" data-id="${esc(v.id)}">
    <span class="screen"><canvas width="270" height="480" aria-hidden="true"></canvas><span class="tag ${esc(v.status)}">${STATUS[v.status]||''}</span></span>
    <b>${esc((v.brand&&v.brand.name)||hostOf(v.url))}</b><small>${esc(asStory(v,lookFrom(v,videos))?'Story animation':labelOf(v))}${styleOf(v.style).ai?' (AI)':''} · ${esc(day(v.created))}</small></button></li>`).join('')}</ul></section>`;
}
function wireGrid(videos){
  const t=$('#newtile');if(t)t.onclick=()=>go('/create?new=1');
  app.querySelectorAll('.vids [data-id]').forEach(b=>{
    const v=videos.find(x=>x.id===b.dataset.id),look=lookFrom(v,videos);
    b.onclick=()=>go('/create?v='+encodeURIComponent(v.id));
    const story=asStory(v,look);
    mini($('canvas',b),{brand:async()=>storyBrand(videoBrand(v,await brandFor(v.url)),v.script,story?v.story:null),style:family(v.style),opening:story?undefined:v.opening,layout:look.layout,hook:v.script.hook});
  });
}
async function dashboard(){
  const token=screen('<p class="status">Loading your videos…</p>','dash');
  let videos=[];
  try{await loadMe();if(!me.user)return authView('login');videos=lastVideos=((await api('/api/videos')).videos||[]).map(shownAs)}
  catch(e){if(token!==view)return;if(e.code==='login')return expired();return fatal(e)}
  if(token!==view)return;
  let intent=offered(store.get('af_intent'));
  /* a refresh while the script was being written: open the video it made */
  const pending=store.get('af_pending');
  if(pending&&!starting){
    const hit=videos.find(v=>v.url===pending.url&&v.style===pending.style&&(v.opening||'')===(pending.opening||'')&&(pending.known?!pending.known.includes(v.id):v.created>pending.at-60000));
    if(hit){store.del('af_pending');return go('/create?v='+encodeURIComponent(hit.id),true)}
    if(Date.now()-pending.at>150000){store.del('af_pending');intent=intent||pending}
    else{
      app.innerHTML=`<div><h1>Making your video</h1></div>${workHtml(`Still writing your script for ${esc(hostOf(pending.url))}…`,'','It opens here by itself. You can leave and come back.')}${gridHtml(videos)}`;
      mini($('#working'),previewOf(brandFor(pending.url),pending));wireGrid(videos);
      /* look again quietly; redraw only when something changed */
      let t=0;const known=videos.length,again=()=>{t=setTimeout(async()=>{
        let n=known;try{n=(await api('/api/videos')).videos.length}catch(e){}
        if(token!==view)return;if(n!==known||Date.now()-pending.at>150000)return dashboard();again()},4000)};
      again();leaveView=()=>clearTimeout(t);return;
    }
  }
  const unpaid=owes(),ok=canMake(),used=!ok&&!active()&&!unpaid,first=!videos.length;
  let top='';
  if(intent&&ok)top=`<section class="panel ready"><div class="screen"><canvas id="ready" width="270" height="480" aria-hidden="true"></canvas></div><div><h2>Ready to make it?</h2><p class="sub">${esc(nameOf(intent))} ${esc((GOALS[intent.goal]||'ad').toLowerCase())} for <b>${esc(hostOf(intent.url))}</b></p>
      <button type="button" class="btn" id="makeintent">Make this video</button><button type="button" class="link" id="dropintent">Choose something else</button>
      <p class="note">${active()?`Uses 1 video. You have ${me.plan.limit-me.plan.used} left this month.`:'This is your free video.'}</p></div></section>`;
  else if(ok&&first)top=newHtml('');
  else if(used)top=upgradeHtml('Your free video is used. Get 10 a month.');
  else if(!ok&&active()&&!unpaid)top=`<div class="panel"><h2>All ${me.plan.limit} videos used</h2><p class="sub">${me.plan.cancelAtEnd?'Your plan ends':'Your next 10 arrive'} ${esc(day(me.plan.renews))}. You can still edit and download the ones below.</p>
      ${videos[0]?'<button type="button" class="btn ghost" id="latest">Open your newest video</button>':''}</div>`;
  top=owedHtml()+top;
  if(offerPlan&&!used&&!active()&&!unpaid)top+=upgradeHtml('Or get 10 videos a month');
  offerPlan=false;
  const quota=active()||unpaid||used?'':me.freeLeft>0?`<p class="sub">${first?'Your first video is free. No card.':'You have 1 free video left.'}</p>`:'';
  /* the tile starts a new one; a first visit already has the form open */
  app.innerHTML=`${bannerHtml()}<div><h1>${first&&ok?'Make your first video':'Your videos'}</h1>${quota}</div>${planHtml()}${top}${gridHtml(videos,ok&&!first&&!(intent&&ok))}
    <p class="note center">Signed in as ${esc(me.user.email)}</p>`;
  wireBanner();wireGrid(videos);wirePlan();
  if($('#upgrade')){const last=videos[0];wireUpgrade(last?brandFor(last.url).then(b=>videoBrand(last,b)):brandFor(intent&&intent.url),last?last.script.hook:'')}
  const latest=$('#latest');if(latest)latest.onclick=()=>go('/create?v='+encodeURIComponent(videos[0].id));
  const mi=$('#makeintent');
  if(mi){mi.onclick=()=>start(intent);$('#dropintent').onclick=()=>{store.del('af_intent');go('/create?new=1',true)};
    mini($('#ready'),previewOf(brandFor(intent.url),intent))}
  if($('#new'))wireNew();
}

/* ---------- new video: paste, tap a look, go ---------- */
function lookCard(value){
  const o=openingOf(pickOf(value).opening),st=styleOf(value),first=value===picks()[0],story=storyPick(pickOf(value)),shut=!o&&st.ai&&me.ready&&!me.ready.video;
  return`<label class="look"><input type="radio" name="style" value="${value}"${first?' checked':''}${shut?' disabled':''}>
    <span class="screen"><canvas width="270" height="480" aria-hidden="true"></canvas>${first?'<i class="rec">Recommended</i>':''}</span>
    <b>${o?o.name:story?'Story animation':st.label}</b><small>${o?o.line:story?'Your button or product acts it out':shut?'Not open yet':st.ai?'AI-generated · sketch':'Motion design'}</small></label>`;
}
function newHtml(url){
  return`<form id="new" class="newform" novalidate>
    <label class="f" for="url">Your SaaS website link</label>
    <input class="in" id="url" type="text" inputmode="url" autocomplete="url" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="yourapp.com" value="${esc(url)}" aria-describedby="readnote newerr">
    <p class="status" id="readnote" role="status">The previews below show an invented app until you paste your link.</p>
    <fieldset><legend>Pick how it looks</legend><div class="looks">${opens().map(lookCard).join('')}</div></fieldset>
    <details class="more"><summary>Or a simpler look</summary><div class="looks">${plain().map(lookCard).join('')}</div>
    ${plain().some(isAI)?'<p class="note">AI-generated cards are sketches of the look. Your own clip is made after you have checked the words.</p>':''}</details>
    <div class="gobar"><div class="seg" role="group" aria-label="What is it for"><label><input type="radio" name="goal" value="ad" checked><span>Ad</span></label><label><input type="radio" name="goal" value="organic"><span>Organic post</span></label></div>
    <p class="status err" id="newerr" role="alert"></p>
    <button class="btn" type="submit"${me.ready&&!me.ready.script?' disabled':''}>${active()?'Make video':'Make my free video'}</button>
    ${me.ready&&!me.ready.script?`<p class="status err">Video making is not open yet. Nothing is used up. <a href="mailto:${HELP}?subject=Tell%20me%20when%20video%20making%20opens">Email us</a> and we will tell you when.</p>`:''}</div></form>`;
}
function wireNew(){
  const f=$('#new'),url=$('#url'),note=$('#readnote');let shown=null,timer=0,seq=0;
  function paint(href){
    if(href===shown)return;shown=href;
    const looks=[...f.querySelectorAll('.looks')];looks.forEach(killMinis);
    f.querySelectorAll('.look').forEach(l=>{const value=$('input',l).value,s=styleOf(value);
      mini($('canvas',l),{...previewOf(brandFor(href),pickOf(value)),sketch:s.ai?s.id:null})});
  }
  async function read(){
    const u=normalise(url.value),mine=++seq;
    if(!u){note.textContent='The previews below show an invented app until you paste your link.';return paint('')}
    note.textContent=`Reading ${hostOf(u.href)}…`;
    const b=await brandFor(u.href);if(mine!==seq||!f.isConnected)return;
    note.textContent=b.unread?`We could not read ${b.domain}. You can still make the video and type your own words.`:`These previews use ${b.name}'s own name and colours.`;
    shown=null;paint(u.href);
  }
  url.oninput=()=>{url.removeAttribute('aria-invalid');$('#newerr').textContent='';clearTimeout(timer);timer=setTimeout(read,800)};
  url.onchange=()=>{clearTimeout(timer);const u=normalise(url.value);if((u?u.href:'')!==shown)read()};
  paint('');if(url.value)read();
  f.onsubmit=ev=>{ev.preventDefault();clearTimeout(timer);const u=normalise(url.value);
    if(!u){$('#newerr').textContent='That does not look like a link. Try something like yourapp.com';url.setAttribute('aria-invalid','true');url.focus();return}
    start({url:u.href,...pickOf($('input[name=style]:checked',f).value),goal:$('input[name=goal]:checked',f).value})};
}
async function newView(){
  const token=screen('<p class="status">Loading…</p>','dash');
  try{await loadMe();if(!me.user)return authView('login');lastVideos=(await api('/api/videos')).videos||[]}
  catch(e){if(token!==view)return;if(e.code==='login')return expired();return fatal(e)}
  if(token!==view)return;
  if(!canMake())return go('/create',true);
  app.innerHTML=`${bannerHtml()}<div><button type="button" class="link" id="back">← My videos</button><h1>New video</h1>${active()?`<p class="sub">${me.plan.limit-me.plan.used} of ${me.plan.limit} left this month.</p>`:'<p class="sub">Your first video is free. No card.</p>'}</div>${newHtml(lastVideos[0]?lastVideos[0].url:'')}`;
  wireBanner();$('#back').onclick=()=>go('/create');wireNew();
}

/* ---------- one video ---------- */
/* what the engine draws: their site's look, the script's words */
function videoBrand(v,b){
  const vb=v.brand||{},x=v.script||{};
  return{...b,name:vb.name||b.name,domain:vb.domain||b.domain,hook:'',lines:[x.line1||b.lines[0],x.line2||b.lines[1],x.cta||b.lines[2]]};
}
/* shown as a story? their pick decides; the video page can switch it (kept in look) */
const asStory=(v,look)=>!!templateOf(v.story)&&!styleOf(v.style).ai&&(look.story??(!v.opening&&v.style==='2d'));
/* Every video gets its own layout and music, by its place among their videos (oldest first), so two in a row never match. The first is layout 1, the light one.
   Worked out once, then kept on this device; "Change layout" overrides the layout. */
const lookKey=id=>'af_look:'+id,family=style=>style==='3d'?'3d':'2d';
const keep=(k,x)=>{try{localStorage.setItem(k,JSON.stringify(x))}catch(e){}};
function lookFrom(v,list){
  try{const x=JSON.parse(localStorage.getItem(lookKey(v.id)));if(x&&x.layout>=0)return x}catch(e){}
  const old=[...list].sort((a,b)=>a.created-b.created||String(a.id).localeCompare(b.id)),at=old.findIndex(x=>x.id===v.id);
  if(at<0)return{layout:1,music:0};
  const n=old.slice(0,at).filter(x=>family(x.style)===family(v.style)).length;
  const look={layout:(n+1)%E.LAYOUTS[family(v.style)],music:at%F.BEDS};
  keep(lookKey(v.id),look);return look;
}
async function lookOf(v){
  let list=[];if(!localStorage.getItem(lookKey(v.id)))try{list=(await api('/api/videos')).videos||[]}catch(e){}
  return lookFrom(v,list);
}
async function getClip(v){
  const key=v.id+':'+v.rendersLeft;
  if(!clips.has(key)){
    const r=await fetch('/api/videos/'+encodeURIComponent(v.id)+'/clip',{credentials:'same-origin',cache:'no-store'});
    if(!r.ok)throw new Error('clip '+r.status);
    const blob=await r.blob(),el=await F.loadClip(new Blob([blob],{type:'video/mp4'}));el.afBlob=blob;clips.set(key,{el,blob});
  }
  return clips.get(key);
}
const FIELDS=[['hook','Opening text',7,'input'],['line1','Line 1',7,'input'],['line2','Line 2',10,'input'],['cta','Call to action',5,'input']];
async function videoView(id,known,autoRender){
  const token=screen('<p class="status">Loading your video…</p>','wide');
  let v=known;
  try{if(!v)v=(await api('/api/videos/'+encodeURIComponent(id))).video}
  catch(e){if(token!==view)return;if(e.code==='login')return expired();
    if(e.status===404){flash={bad:true,text:'That video was not found on this account. Here are yours.'};return go('/create',true)}return fatal(e)}
  const [read,look]=await Promise.all([brandFor(v.url),lookOf(v)]);if(token!==view)return;
  v=shownAs(v);
  const base=videoBrand(v,read),options=v.options||[];
  const s=styleOf(v.style),script={...v.script};
  let clip=null,poll=0,saveTimer=0,dirty=false,saving=null,downloaded=store.get('af_dl:'+v.id),opened=false;
  /* words typed just as the login ran out */
  const draft=store.get('af_draft');if(draft&&draft.id===v.id){store.del('af_draft');Object.assign(script,draft.script);dirty=true}
  app.innerHTML=`${bannerHtml()}<div class="vhead"><button type="button" class="link" id="back">← My videos</button><h1>${esc(base.name)}</h1><p class="sub"><span id="lookname">${esc(labelOf(v))}</span>${s.ai?' (AI-generated clip)':''} · ${esc(GOALS[v.goal]||'')}</p></div>
  <div class="vgrid"><div id="stagebox"></div><div class="vside">
    <div id="state"></div>
    <div id="actions" hidden>
      <button type="button" class="btn" id="download"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/></svg>Download video</button>
      <button type="button" class="btn ghost" id="copy">Copy caption</button>
      <p class="note center">Change the words any time and download again. It does not use another video.</p>
      <div id="progress" hidden><progress id="pbar" max="100" value="0" aria-label="Making your video file"></progress><p class="note">Putting your video file together on this device. Keep this tab open. <button type="button" class="link" id="stop">Cancel</button></p></div>
      <p class="status" id="saved" role="status"></p><div id="after"></div>
    </div>
    ${options.length>1?`<fieldset id="stories" class="stories"><legend>Pick your story</legend><div class="looks">${options.map((o,i)=>`<label class="look"><input type="radio" name="story" value="${i}"${i===(v.choice||0)?' checked':''}>
      <span class="screen"><canvas width="216" height="384" aria-hidden="true"></canvas></span><b>Story ${i+1}</b><small></small></label>`).join('')}</div><p class="note" id="why"></p><p class="status" id="storystate" role="status"></p></fieldset>`:''}
    ${read.unread?`<div class="banner warn" role="status">We could not read ${esc(base.domain)}, so the words are only a starting point.<button type="button" class="step" id="fixwords">Check the words</button></div>`:''}
    <details class="edit" id="edit"><summary><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/></svg><span>Edit words and look</span></summary><div class="editbody">
      <h2 id="ed-h" class="sr">Edit your script</h2>
      <button type="button" class="btn ghost" id="swapstory" hidden></button>
      <button type="button" class="btn ghost" id="layout">Change layout</button>
      ${FIELDS.map(([k,l])=>`<label class="f">${l}<span class="hint" id="h-${k}"></span><textarea class="one" id="s-${k}" data-k="${k}" rows="1" maxlength="120"></textarea></label>`).join('')}
      <label class="f">Caption for your post<textarea id="s-caption" data-k="caption" rows="5" maxlength="600"></textarea></label>
      ${s.ai?`<label class="f">Opening clip scene (used when the clip is made or redone)<textarea id="s-scene" data-k="scene" rows="4" maxlength="900"></textarea></label>`:''}
      <p class="status" id="savestate" role="status"></p>
      <div id="redo"></div>
    </div></details>
  </div></div><div id="up"></div>`;
  wireBanner();
  $('#stagebox').replaceWith($('#stage-t').content.cloneNode(true));
  const player=F.player($('#view'),{playButton:$('#play'),soundButton:$('#sound')});
  window.AF={player,show(t){player.show(t)}};
  leaveView=()=>{clearTimeout(poll);if(exporting)exporting.stop=true;if(dirty)save();player.busy(true)};
  const on=()=>token===view;
  $('#back').onclick=()=>go('/create');
  const edit=$('#edit'),grid=$('.vgrid');
  app.querySelectorAll('[data-k]').forEach(el=>{el.value=script[el.dataset.k]||''});
  /* on a phone the video stays pinned above the words being edited */
  edit.ontoggle=()=>{grid.classList.toggle('editing',edit.open);if(!edit.open)return;
    app.querySelectorAll('textarea.one').forEach(grow);
    if(innerWidth<700&&v.status==='ready')scrollTo({top:scrollY+edit.getBoundingClientRect().top-$('.stage').offsetHeight-12,behavior:calm.matches?'auto':'smooth'})};
  const fix=$('#fixwords');if(fix)fix.onclick=()=>{edit.open=true;$('#s-hook').focus({preventScroll:true})};
  const grow=el=>{el.style.height='auto';el.style.height=el.scrollHeight+el.offsetHeight-el.clientHeight+'px'};
  app.querySelectorAll('textarea.one').forEach(el=>{el.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()};el.addEventListener('input',()=>{el.value=el.value.replace(/\n+/g,' ');grow(el)})});

  const spec=async()=>{
    const brand=await storyBrand({...base,hook:'',layout:look.layout},script,asStory(v,look)?v.story:null);
    return{brand,style:family(v.style),hook:script.hook,music:look.music,clip:clip&&clip.el,opening:brand.template?null:v.opening}};
  let drawing=0;
  async function redraw(keepTime){
    const mine=++drawing,next=await spec();if(!on()||mine!==drawing)return;
    try{await player.set(next,{keepTime})}catch(e){if(!next.brand.template)throw e;console.warn('story template',e);look.story=false;return redraw(keepTime)}
    if(!on()||mine!==drawing)return;
    $('#badge').textContent=s.ai&&!clip?'AI opening not added yet':s.ai?'Opening clip is AI-generated':next.opening&&!player.spec.opening?'This device cannot draw the 3D opening. Open this page on another one.':'';
    $('#layout').hidden=!!next.brand.template; /* a story template has one layout */
    $('#lookname').textContent=next.brand.template?'Story animation':labelOf(v);
    const sw=$('#swapstory');sw.hidden=s.ai||!templateOf(v.story);
    sw.textContent=next.brand.template?`Show the ${v.opening?'3D opening':v.style==='3d'?'3D motion':'2D motion'} film instead`:'Try it as a story animation';
  }
  /* ---- pick another story: free, same video, each keeps its own edits ---- */
  const card=i=>$('#stories').querySelectorAll('.look')[i];
  function paintCard(i){
    const o=i===(v.choice||0)?{script,story:v.story}:options[i],l=card(i),c=$('canvas',l);
    killMinis(c.parentNode);const fresh=c.cloneNode();c.replaceWith(fresh);$('small',l).textContent=o.script.hook;
    const t=asStory({...v,story:o.story},look);
    mini(fresh,{brand:()=>storyBrand(base,o.script,t?o.story:null),style:family(v.style),opening:t?undefined:v.opening,layout:look.layout,hook:o.script.hook});
    if(i===(v.choice||0))$('#why').textContent=(o.story&&o.story.why)||'';
  }
  function wireStories(){
    const set=$('#stories');if(!set)return;
    options.forEach((o,i)=>paintCard(i));
    set.onchange=async ev=>{
      const n=+ev.target.value,was=v.choice||0,note=$('#storystate');
      const back=text=>{$('input',card(was)).checked=true;note.className='status err';note.textContent=text};
      if(exporting)return back('Wait for the download to finish, then pick.');
      set.disabled=true;note.className='status';note.textContent='Switching…';
      try{
        if(!await save())return back('Your last words are not saved yet. Try again.');
        const j=await api('/api/videos/'+encodeURIComponent(v.id),{method:'PATCH',body:{option:n}});if(!on())return;
        options[was]={script:{...script},story:v.story};
        v=shownAs(j.video);Object.assign(script,v.script);
        app.querySelectorAll('[data-k]').forEach(el=>{el.value=script[el.dataset.k]||'';if(el.classList.contains('one')&&edit.open)grow(el)});
        $('#saved').textContent='';$('#after').innerHTML='';note.textContent='';counters();
        paintCard(was);paintCard(n);await redraw(false);if(!on())return;player.play();
        const top=$('.stage').getBoundingClientRect();if(top.bottom<innerHeight*.4)$('.stage').scrollIntoView({behavior:calm.matches?'auto':'smooth',block:'start'});
      }catch(e){if(!on())return;if(e.code==='login')return expired();back(e.message)}
      finally{set.disabled=false}
    };
  }
  function counters(){for(const [k,,n] of FIELDS){const c=String(script[k]||'').trim().split(/\s+/).filter(Boolean).length,h=$('#h-'+k);h.textContent=`${c}/${n} words`;h.classList.toggle('over',c>n)}}

  /* ---- saving ---- */
  async function save(){
    clearTimeout(saveTimer);if(saving)await saving;if(!dirty)return true;dirty=false;
    const note=on()?$('#savestate'):null;if(note){note.className='status';note.textContent='Saving…'}
    let ok=true;
    const sent={...script};
    saving=api('/api/videos/'+encodeURIComponent(v.id),{method:'PATCH',body:{script:sent}}).then(j=>{
        let trimmed=false;
        for(const [k,x] of Object.entries((j.video&&j.video.script)||{})){
          const el=on()&&$('#s-'+k);if(!el||script[k]!==sent[k]||document.activeElement===el||x===sent[k])continue;
          script[k]=el.value=x;if(el.classList.contains('one'))grow(el);trimmed=true}
        if(trimmed){counters();redraw(true)}
        if(on()&&$('#stories'))paintCard(v.choice||0);
        if(note){note.className='status ok';note.textContent='Saved'}})
      .catch(e=>{ok=false;dirty=true;if(e.code==='login'){store.set('af_draft',{id:v.id,script:sent});if(on())expired();return}
        if(note){note.className='status err';note.textContent='Not saved: '+e.message+' Your words are still here; type again to retry.'}});
    await saving;saving=null;return ok;
  }
  /* the line being edited is the one on screen */
  const AT={hook:1.5,line1:3.7,line2:5.9,cta:8.7};
  app.querySelectorAll('[data-k]').forEach(el=>{
    const k=el.dataset.k;
    el.onfocus=()=>{if(k in AT)player.show(AT[k]+((clip||player.spec&&player.spec.opening)&&k!=='hook'?F.CLIP:0))};
    el.oninput=()=>{if(el.classList.contains('one'))el.value=el.value.replace(/\n+/g,' ');script[k]=el.value;dirty=true;counters();clearTimeout(saveTimer);saveTimer=setTimeout(save,900);if(k in AT){clearTimeout(el.t);el.t=setTimeout(()=>redraw(true),150)}};
  });

  /* ---- state of the video ---- */
  /* when the clip was sent, kept on this device so a reload can still say how long it has been */
  function since(){
    const key='af_render:'+v.id+':'+v.rendersLeft;let at=0;try{at=+localStorage.getItem(key)}catch(e){}
    if(!at){at=Date.now();keep(key,at)}
    const min=Math.floor((Date.now()-at)/60000);return min<1?'Started just now.':`Started ${min} min ago.`;
  }
  function paintState(){
    const box=$('#state'),ready=v.status==='ready'||(s.ai&&v.clip&&v.status!=='rendering');
    grid.classList.toggle('waiting',s.ai&&(v.status==='rendering'||!v.clip));
    if(v.status==='rendering')box.innerHTML=`<div class="panel" role="status"><div class="work"><span class="spin" aria-hidden="true"></span><div><b>Making your opening clip…</b>
        <ol class="stages"><li class="done">Script written</li><li class="now">Making the 5 second clip (usually a few minutes)</li><li>Ready to download</li></ol>
        <p class="note"><span id="since">${since()}</span> You can close this page: it will be in My videos. If it takes over 10 minutes we stop it and you are not charged.</p><p class="note err" id="pollerr"></p></div></div></div>`;
    else if(v.status==='script'&&s.ai)box.innerHTML=`<div class="panel"><b>Your script is ready.</b><p class="note">Check the words and the scene below, then make the clip.</p><button type="button" class="btn" id="render">Make the opening clip</button><p class="status err" id="rerr" role="alert"></p></div>`;
    else if(v.status==='failed')box.innerHTML=`<div class="banner bad" role="alert">${esc(v.error||'The clip could not be made.')}</div>${v.rendersLeft>0?'<button type="button" class="btn" id="render">Try the clip again</button>':`<button type="button" class="btn" id="startnew">Start a new video</button>`}<p class="status err" id="rerr" role="alert"></p>`;
    else if(s.ai&&!clip&&v.clip)box.innerHTML='<p class="status" role="status">Loading your clip…</p>';
    else box.innerHTML='';
    if(!opened&&s.ai&&(v.status==='script'||v.status==='failed')&&!autoRender){opened=true;edit.open=true}
    const r=$('#render');if(r)r.onclick=()=>render(r);
    const n=$('#startnew');if(n)n.onclick=()=>go('/create?new=1');
    if(v.status==='ready'&&v.error)box.innerHTML=`<div class="banner bad" role="alert">${esc(v.error)} Your earlier clip is still here.</div>`;
    /* the server takes no edits while a clip is being made */
    app.querySelectorAll('[data-k]').forEach(el=>{el.readOnly=v.status==='rendering'});
    if($('#stories'))$('#stories').disabled=v.status==='rendering';
    $('#savestate').textContent=v.status==='rendering'?'You can edit the words again when the clip is ready.':$('#savestate').textContent.startsWith('You can edit')?'':$('#savestate').textContent;
    $('#actions').hidden=!(ready&&(!s.ai||clip));
    $('#redo').innerHTML=s.ai&&v.status==='ready'&&v.rendersLeft>0?`<button type="button" class="btn ghost" id="redobtn">Redo the opening clip (${v.rendersLeft} left)</button><p class="status err" id="rerr" role="alert"></p>`:'';
    const rd=$('#redobtn');let armed=false;if(rd)rd.onclick=()=>{if(!armed){armed=true;rd.textContent='Tap again to replace the clip';return}render(rd)};
    paintUp();
  }
  function paintUp(){
    if(!active()&&!owes()&&me.freeLeft===0&&downloaded)offer('That was your free video. Get 10 a month.');
  }
  function offer(title){if($('#upgrade'))return;$('#up').innerHTML=upgradeHtml(title);wireUpgrade(Promise.resolve(base),script.hook)}
  async function render(btn){
    if(btn)btn.disabled=true;
    if(!await save()){if(btn)btn.disabled=false;return}
    try{const j=await api('/api/videos/'+encodeURIComponent(v.id)+'/render',{method:'POST'});if(!on())return;v=shownAs(j.video);
      if(v.status==='rendering'){clip=null;await redraw(false);if(!on())return;paintState();schedule()}else await showClip()}
    catch(e){if(!on())return;if(e.code==='login')return expired();
      if(btn)btn.disabled=false;const el=$('#rerr');if(el)el.textContent=e.message+(e.code==='not_open'?' Nothing was used up. Email '+HELP+'.':'');else{flash={bad:true,text:e.message};return videoView(v.id)}
      if(e.code==='need_plan'&&!active()&&!owes())offer('Get 10 videos a month')}
  }
  function schedule(){
    clearTimeout(poll);if(v.status!=='rendering')return;
    poll=setTimeout(async()=>{
      try{const j=await api('/api/videos/'+encodeURIComponent(v.id),{timeout:30000});if(!on())return;
        const before=v.status;v=shownAs(j.video);
        if(v.status!==before){await loadMe().catch(()=>{});if(!on())return;await showClip();if(dirty)save();return}
        const el=$('#since');if(el)el.textContent=since();const pe=$('#pollerr');if(pe)pe.textContent='';
      }catch(e){if(!on())return;if(e.code==='login')return expired();const el=$('#pollerr');if(el)el.textContent='Connection lost. Still trying. Your video is safe.'}
      schedule();
    },4000);
  }
  async function showClip(){
    paintState();
    if(s.ai&&v.clip&&v.status!=='rendering'){
      try{clip=await getClip(v)}catch(e){if(!on())return;$('#state').innerHTML='<div class="banner bad">Your clip could not be loaded.</div><button type="button" class="btn" id="again">Load it again</button>';$('#again').onclick=showClip;return}
      if(!on())return;await redraw(false);if(!on())return;paintState();
    }
  }

  /* ---- download and caption ---- */
  $('#download').onclick=async()=>{
    if(exporting)return;const job=exporting={stop:false},btn=$('#download'),saved=$('#saved');
    btn.disabled=true;$('#progress').hidden=false;$('#after').innerHTML=inApp?outNote(location.origin+'/create?v='+encodeURIComponent(v.id),' Log in there with the same email.'):'';saved.textContent='';saved.className='status';$('#pbar').value=0;
    await save();player.busy(true);
    try{
      const film=await spec();
      const out=await F.exportVideo({...film,clipBlob:clip&&clip.blob},{onProgress:p=>{if(on())$('#pbar').value=Math.round(p*100)},stopped:()=>job.stop});
      if(!on())return;
      if(!out)saved.textContent='Cancelled.';
      else{
        const slug=base.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,40)||'video';
        const name=`${slug}-${film.brand.template||v.opening||v.style}.${out.ext}`,url=URL.createObjectURL(out.blob);
        const owned=async()=>{ /* only once the file is really theirs */
          downloaded=true;store.set('af_dl:'+v.id,1);
          await loadMe().catch(()=>{});if(!on())return;paintUp();
          /* show the top of the offer, but keep the saved file's message in view */
          const up=$('#upgrade');if(up)setTimeout(()=>{const y=up.getBoundingClientRect().top;if(y>innerHeight*.7)scrollBy({top:y-innerHeight*.55,behavior:calm.matches?'auto':'smooth'})},400);
        };
        const file=new File([out.blob],name,{type:out.blob.type});
        if(inApp){saved.className='status err';saved.textContent='Not saved to your phone yet.'}
        else{
          const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
          saved.className='status ok';saved.textContent=`Downloaded ${name}: ${Math.round(out.duration)} seconds, vertical, ${out.sound?'with sound':'no sound (this browser could not add it)'}.`;
          $('#after').innerHTML=`<p class="note"><a href="${url}" download="${esc(name)}" id="again">Save the file again</a></p>`;
        }
        if(matchMedia('(pointer:coarse)').matches&&navigator.canShare&&navigator.canShare({files:[file]})){
          $('#after').insertAdjacentHTML('afterbegin','<button type="button" class="btn light" id="share">Share or save to Photos</button>');
          $('#share').onclick=()=>navigator.share({files:[file]}).then(inApp?owned:null).catch(()=>{});}
        window.AF.last={blob:out.blob,name,duration:out.duration,sound:out.sound};
        if(!inApp)await owned();
      }
    }catch(e){console.error(e);if(on()){saved.className='status err';saved.textContent=inApp?'Not saved to your phone yet.':'This browser could not make the video file. Your video is saved: open this page in the latest Chrome or Safari and press Download. Help: '+HELP}}
    finally{exporting=null;if(on()){btn.disabled=false;$('#progress').hidden=true;player.busy(false)}}
  };
  $('#swapstory').onclick=async()=>{
    if(exporting)return;look.story=!asStory(v,look);keep(lookKey(v.id),look);
    $('#saved').textContent='';await redraw(false);player.play();if($('#stories'))options.forEach((o,i)=>paintCard(i));
  };
  $('#layout').onclick=async()=>{ /* the story cards follow the layout */
    if(exporting)return;look.layout=(look.layout+1)%E.LAYOUTS[family(v.style)];keep(lookKey(v.id),look);
    $('#saved').textContent='';await redraw(false);player.play();
    if($('#stories'))options.forEach((o,i)=>paintCard(i));
  };
  $('#stop').onclick=()=>{if(exporting)exporting.stop=true};
  $('#copy').onclick=async()=>{
    const b=$('#copy');
    try{await navigator.clipboard.writeText(script.caption||'');b.textContent='Caption copied'}
    catch(e){edit.open=true;const t=$('#s-caption');t.focus();t.select();b.textContent='Press copy on the selected caption'}
    setTimeout(()=>{b.textContent='Copy caption'},2500);
  };

  counters();await redraw(false);if(!on())return;
  wireStories();paintState();if(dirty)save();
  if(autoRender)render($('#render'));
  else if(v.status==='rendering')schedule();
  else await showClip();
}

/* ---------- routing ---------- */
function route(){
  if(!me.user)return authView(location.pathname==='/login'?'login':'signup');
  if(location.pathname==='/login')history.replaceState({},'','/create');
  const q=new URLSearchParams(location.search),v=q.get('v');
  return v?videoView(v):q.get('new')?newView():dashboard();
}
async function boot(){
  const q=new URLSearchParams(location.search);
  /* the choice made on the homepage, and Stripe's answer, move out of the address at once */
  if(q.get('url')){const u=normalise(q.get('url'));
    if(u)store.set('af_intent',{url:u.href,...pickOf(openingOf(q.get('opening'))?'open:'+q.get('opening'):q.get('style')),goal:q.get('goal')==='organic'?'organic':'ad'})}
  if(q.get('session_id'))store.set('af_session',q.get('session_id'));
  if(q.get('checkout')==='cancel')flash={text:'No payment was made. Your plan has not changed.',act:{label:'Go back to checkout',run:subscribe}};
  if(q.get('login'))flash={bad:true,text:'Google sign-in did not work. Use email below, or try Google again.'};
  if(q.get('url')||q.get('session_id')||q.get('checkout')||q.get('login'))history.replaceState({},'',location.pathname);
  try{await loadMe()}catch(e){return fatal(e)}
  if(!me.user)return route();
  const session=store.get('af_session');
  if(session){
    screen('<div class="panel" role="status"><div class="work"><span class="spin" aria-hidden="true"></span><div><b>Confirming your payment…</b><p class="note">This takes a few seconds. Do not pay again.</p></div></div></div>');
    try{await api('/api/billing/confirm',{method:'POST',body:{session_id:session}});await loadMe();
      flash=active()?{text:'You are subscribed. 10 videos a month.'}:{text:'Payment received. Your plan can take a minute to show; refresh this page.'};store.del('af_session')}
    catch(e){if(e.code==='login')return expired();
      flash={bad:true,text:e.message+' If you were charged, do not pay again: check again, or email '+HELP+'.',act:e.code==='not_yours'?mail('My payment'):{label:'Check again',run:()=>boot()}};
      if(e.code==='not_yours')store.del('af_session')} /* anything else (no connection, not paid yet) is tried again */
    return go('/create',true);
  }
  const fromGoogle=store.get('af_google'),intent=store.get('af_intent');store.del('af_google');
  if(fromGoogle&&intent)return start(intent);
  return route();
}
$('#mine').onclick=()=>go('/create');
$('#logout').onclick=async()=>{try{await api('/api/auth/logout',{method:'POST'})}catch(e){flash={bad:true,text:e.message+' You are still logged in.'};return route()}
  signedIn=false;lastVideos=null;store.del('af_intent');store.del('af_pending');store.del('af_session');store.del('af_draft');try{Object.keys(localStorage).forEach(k=>{if(k.startsWith(VOICE))localStorage.removeItem(k)})}catch(e){}clips.clear();await loadMe().catch(()=>{});go('/login')};
addEventListener('popstate',()=>{if(me)route()});
addEventListener('beforeunload',e=>{if(exporting)e.preventDefault()});
boot();
})();
