/* /create and /login: one page. Account, make a video, edit, download, plan. */
(function(){
"use strict";
const {STYLES,styleOf,GOALS,esc,chips,api,readLink,brandFrom,normalise,host,hostOf,short}=window.AFC;
const F=window.AFFilm;
const $=(s,r=document)=>r.querySelector(s);
const app=$('#app');
const HELP='askfirsthelp@gmail.com';
const store={get(k){try{return JSON.parse(sessionStorage.getItem(k))}catch(e){return null}},set(k,v){try{sessionStorage.setItem(k,JSON.stringify(v))}catch(e){}},del(k){try{sessionStorage.removeItem(k)}catch(e){}}};
let me=null,view=0,flash=null,offerPlan=false,starting=false,exporting=null,leaveView=()=>{};
const clips=new Map();

const day=iso=>{const d=new Date(iso);return isNaN(d)?'':d.toLocaleDateString('en-GB',{day:'numeric',month:'short'})};
const active=()=>!!(me&&me.plan&&me.plan.active);
const owes=()=>!!(me&&me.plan&&!me.plan.active);
const canMake=()=>!me?false:active()?me.plan.used<me.plan.limit:me.freeLeft>0;
async function loadMe(){me=await api('/api/me');$('#test').hidden=!me.test;$('#mine').hidden=$('#logout').hidden=!me.user;return me}
const bannerHtml=()=>{if(!flash)return'';const f=flash;flash=null;return`<div class="banner${f.bad?' bad':''}" role="status">${esc(f.text)}</div>`};
function screen(html,wide){leaveView();leaveView=()=>{};view++;app.classList.toggle('wide',!!wide);app.innerHTML=html;scrollTo(0,0);return view}
function go(path,replace){history[replace?'replaceState':'pushState']({},'',path);return route()}
function fatal(e){screen(`<div class="banner bad" role="alert">${esc(e.message)}</div><button class="btn" id="retry">Try again</button>`);$('#retry').onclick=()=>boot()}

/* ---------- account ---------- */
function authView(mode){
  const intent=store.get('af_intent'),signup=mode!=='login';
  screen(`${bannerHtml()}
    <div><h1>${signup?(intent?'Save your video':'Create your free account'):'Log in'}</h1>
    <p class="sub">${intent?`Your ${esc(styleOf(intent.style).label)} video for <b>${esc(hostOf(intent.url))}</b> ${signup?'starts as soon as you sign up. No card.':'is waiting.'}`:signup?'Your first video is free. No card.':'Welcome back.'}</p></div>
    <form id="auth" class="panel" novalidate>
      ${me.providers&&me.providers.includes('google')?`<a class="btn gbtn" id="google" href="/api/auth/google?next=%2Fcreate" style="margin-top:0">Continue with Google</a><div class="or">or with email</div>`:''}
      <label class="f">Email<input id="email" type="email" name="email" autocomplete="email" autocapitalize="off" spellcheck="false" required></label>
      <label class="f">Password${signup?' (8 characters or more)':''}<input id="password" type="password" name="password" autocomplete="${signup?'new-password':'current-password'}" minlength="8" required></label>
      <p class="status err" id="autherr" role="alert"></p>
      <button class="btn" id="authgo" type="submit">${signup?(intent?'Sign up and make my video':'Sign up free'):'Log in'}</button>
      ${signup?'<p class="note center">By signing up you agree to the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.</p>':`<p class="note center">Forgot your password? Email <a href="mailto:${HELP}?subject=Password%20help">${HELP}</a> from the same address.</p>`}
    </form>
    <p class="center">${signup?'Have an account?':'New here?'} <button type="button" class="link" id="swap">${signup?'Log in':'Sign up free'}</button></p>`);
  $('#swap').onclick=()=>authView(signup?'login':'signup');
  const g=$('#google');if(g)g.onclick=()=>store.set('af_google',1);
  $('#auth').onsubmit=async ev=>{
    ev.preventDefault();
    const email=$('#email').value.trim(),password=$('#password').value,err=$('#autherr'),btn=$('#authgo'),label=btn.textContent;
    if(!/^\S+@\S+\.\S+$/.test(email)){err.textContent='Type your email address.';$('#email').focus();return}
    if(password.length<8){err.textContent=signup?'Use a password of 8 characters or more.':'Passwords here have 8 characters or more.';$('#password').focus();return}
    err.textContent='';btn.disabled=true;btn.textContent=signup?'Creating your account…':'Logging in…';
    try{
      await api(signup?'/api/auth/signup':'/api/auth/login',{method:'POST',body:{email,password}});
      await loadMe();
      if(!me.user)throw new Error('You are signed up, but this browser did not keep you logged in. Allow cookies and try again.');
      history.replaceState({},'',location.pathname==='/login'?'/create':'/create'+(new URLSearchParams(location.search).get('v')?location.search:''));
      if(store.get('af_session'))return boot(); /* back from Stripe logged out: confirm the payment now */
      const pending=store.get('af_intent');
      if(signup&&pending)return start(pending);
      return route();
    }catch(e){
      btn.disabled=false;btn.textContent=label;
      if(e.code==='exists'){authView('login');$('#email').value=email;$('#autherr').textContent=e.message+' Log in below.';return}
      err.textContent=e.message;
    }
  };
}

/* ---------- making a new one ---------- */
async function start(intent){
  if(starting)return;starting=true;
  const s=styleOf(intent.style),domain=hostOf(intent.url);
  /* consumed before the request: a refresh or the back button can never make it twice */
  store.del('af_intent');store.set('af_pending',{...intent,at:Date.now()});
  history.replaceState({},'','/create');
  const token=screen(`<div><h1>Making your video</h1><p class="sub">${esc(domain)} · ${esc(s.label)} · ${esc(GOALS[intent.goal]||'Ad')}</p></div>
    <div class="panel" role="status"><div class="work"><span class="spin" aria-hidden="true"></span><div><b id="stagetext">Reading your site…</b>
    <ol class="stages"><li id="st1" class="now">Read your site</li><li id="st2">Write your script</li>${s.ai?'<li id="st3">Make the opening clip</li>':''}</ol></div></div></div>
    <p class="note center">This can take up to a minute. Keep this page open until your script appears.</p>`);
  try{
    let read=null;try{read=await readLink(intent.url)}catch(e){}
    const b=await brandFrom(read||{},domain,!!read);
    if(token===view){$('#st1').className='done';$('#st2').className='now';$('#stagetext').textContent='Writing your script…'}
    const {video}=await api('/api/videos',{method:'POST',timeout:120000,body:{url:intent.url,style:s.id,goal:intent.goal==='organic'?'organic':'ad',
      brand:{name:b.name,domain:b.domain,headline:short(b.headline,200),description:short(b.description,500)}}});
    store.del('af_pending');await loadMe().catch(()=>{});starting=false;
    if(token!==view)return; /* they moved on; it is in My videos */
    history.replaceState({},'','/create?v='+encodeURIComponent(video.id));
    return videoView(video.id,video,s.ai&&video.status==='script');
  }catch(e){
    starting=false;store.del('af_pending');
    if(e.code==='login'){store.set('af_intent',intent);await loadMe().catch(()=>{});return authView('login')}
    store.set('af_intent',intent);await loadMe().catch(()=>{});
    /* a free-video limit (site, network, AI styles today) can refuse with the free one unused: always say why */
    offerPlan=e.code==='need_plan';
    flash={bad:true,text:e.code==='not_open'?`${e.message} Nothing was used up. Questions: ${HELP}`:e.message};
    if(token===view)return dashboard();
  }
}

/* ---------- plan ---------- */
function upgradeHtml(){
  const free=!active();
  return`<section class="card" id="upgrade" aria-labelledby="up-h">
    <h2 id="up-h">${free?'Your free video is used. Get 10 a month.':''}</h2>
    <p class="price">US$99 <small>a month</small></p>
    <ul class="ticks"><li>10 videos every month, ads or organic posts</li><li>All six styles, every line editable</li><li>Cancel any time</li></ul>
    <button type="button" class="btn" id="subscribe">Get 10 videos a month</button>
    <p class="status" id="suberr" role="alert"></p>
    <p class="note">Secure payment by Stripe. Renews monthly until you cancel. Not happy with your first month? Email us and we refund it in full.</p>
  </section>`;
}
function wireUpgrade(){
  const b=$('#subscribe');if(!b)return;
  b.onclick=async()=>{b.disabled=true;b.textContent='Opening checkout…';$('#suberr').textContent='';
    try{const {url}=await api('/api/billing/subscribe',{method:'POST'});location.assign(url)}
    catch(e){if(e.code==='login')return authView('login');if(e.code==='already_subscribed'){flash={text:e.message};return go('/create',true)}b.disabled=false;b.textContent='Get 10 videos a month';$('#suberr').className='status';$('#suberr').textContent=e.message+(e.code==='not_open'?' Email '+HELP+'.':'')}};
  addEventListener('pageshow',()=>{b.disabled=false;b.textContent='Get 10 videos a month'},{once:true});
}
function planHtml(){
  if(!active())return'';
  const p=me.plan;
  return`<section class="panel" id="plan" aria-label="Your plan">
    <b>${p.used} of ${p.limit} used this month, ${p.cancelAtEnd?'ends':'renews'} ${esc(day(p.renews))}</b>
    <div class="meter" aria-hidden="true"><i style="width:${Math.min(100,p.used/p.limit*100)}%"></i></div>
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
    catch(e){b.disabled=false;$('#planerr').textContent=e.message}};
  const c=$('#cancel'),r=$('#resume');
  if(c)c.onclick=()=>{if(!armed){armed=true;c.textContent='Tap again to cancel the plan';return}send(false,c)};
  if(r)r.onclick=()=>send(true,r);
}

/* ---------- my videos ---------- */
const STATUS={script:'Script ready',rendering:'Making clip',ready:'Ready',failed:'Failed'};
const listHtml=videos=>videos.length?`<section aria-labelledby="past-h"><h2 id="past-h">Your videos</h2><ul class="list">${videos.map(v=>`<li><button type="button" data-id="${esc(v.id)}">
  <span class="who"><b>${esc((v.brand&&v.brand.name)||hostOf(v.url))}</b><small>${esc(styleOf(v.style).label)} · ${esc(GOALS[v.goal]||'')} · ${esc(day(v.created))}</small></span>
  <span class="tag ${esc(v.status)}">${STATUS[v.status]||''}</span></button></li>`).join('')}</ul></section>`:'';
function wireList(){app.querySelectorAll('.list button').forEach(b=>b.onclick=()=>go('/create?v='+encodeURIComponent(b.dataset.id)))}
async function dashboard(){
  const token=screen(`${flash?'':''}<p class="status">Loading your videos…</p>`);
  let videos=[];
  try{await loadMe();if(!me.user)return authView('login');videos=(await api('/api/videos')).videos||[]}
  catch(e){if(token!==view)return;if(e.code==='login')return authView('login');return fatal(e)}
  if(token!==view)return;
  let intent=store.get('af_intent');
  /* a refresh while the script was being written: open the video it made */
  const pending=store.get('af_pending');
  if(pending&&!starting){
    const hit=videos.find(v=>v.url===pending.url&&v.style===pending.style&&new Date(v.created).getTime()>pending.at-60000);
    if(hit){store.del('af_pending');return go('/create?v='+encodeURIComponent(hit.id),true)}
    if(Date.now()-pending.at>150000){store.del('af_pending');intent=intent||pending}
    else{
      app.innerHTML=`<div class="panel" role="status"><div class="work"><span class="spin" aria-hidden="true"></span><div><b>Still writing your script for ${esc(hostOf(pending.url))}…</b><p class="note">It will open here by itself.</p></div></div></div>${listHtml(videos)}`;
      wireList();const t=setTimeout(()=>{if(token===view)dashboard()},4000);leaveView=()=>clearTimeout(t);return;
    }
  }
  const unpaid=owes();
  const ok=canMake(),used=!ok&&!active()&&!unpaid;
  const quota=active()?'':me.freeLeft>0?'<p class="sub">Your first video is free.</p>':'';
  let top='';
  if(intent&&ok)top=`<section class="panel"><h2>Ready to make it?</h2><p class="sub">${esc(styleOf(intent.style).label)} ${esc((GOALS[intent.goal]||'ad').toLowerCase())} for <b>${esc(hostOf(intent.url))}</b></p>
      <button type="button" class="btn" id="makeintent">Make this video</button><button type="button" class="link" id="dropintent">Choose something else</button>
      <p class="note">${active()?`Uses 1 video. You have ${me.plan.limit-me.plan.used} left this month.`:'This is your free video.'}</p></section>`;
  else if(ok)top=`<form id="new" class="panel" novalidate><h2>New video</h2>
      <label class="f">Your SaaS website link<input id="url" type="text" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="yourapp.com" value="${esc(videos[0]?videos[0].url:'')}"></label>
      <fieldset style="margin-top:14px"><legend>Style</legend><div class="chips">${chips('style',videos[0]?videos[0].style:'2d')}</div></fieldset>
      <fieldset style="margin-top:14px"><legend>For</legend><div class="seg"><label><input type="radio" name="goal" value="ad" checked><span>Ad</span></label><label><input type="radio" name="goal" value="organic"><span>Organic post</span></label></div></fieldset>
      <p class="status err" id="newerr" role="alert"></p>
      <button class="btn" type="submit">${active()?'Make video':'Make my free video'}</button></form>`;
  else if(used)top=upgradeHtml();
  else if(active())top=`<div class="panel"><h2>All ${me.plan.limit} videos used</h2><p class="sub">${me.plan.cancelAtEnd?'Your plan ends':'Your next 10 arrive'} ${esc(day(me.plan.renews))}. You can still edit and download the ones below.</p></div>`;
  top=owedHtml()+top;
  if(offerPlan&&!used&&!active()&&!unpaid)top+=upgradeHtml().replace('Your free video is used. Get 10 a month.','Or get 10 videos a month');
  offerPlan=false;
  app.innerHTML=`${bannerHtml()}<div><h1>Your videos</h1>${quota}</div>${top}${active()?planHtml():''}${listHtml(videos)}
    <p class="note center">Signed in as ${esc(me.user.email)}</p>`;
  wireList();wirePlan();wireUpgrade();
  const mi=$('#makeintent');
  if(mi){mi.onclick=()=>start(intent);$('#dropintent').onclick=()=>{store.del('af_intent');dashboard()}}
  const f=$('#new');
  if(f)f.onsubmit=ev=>{ev.preventDefault();const u=normalise($('#url').value);
    if(!u){$('#newerr').textContent='That does not look like a link. Try something like yourapp.com';$('#url').focus();return}
    start({url:u.href,style:$('input[name=style]:checked',f).value,goal:$('input[name=goal]:checked',f).value})};
}

/* ---------- one video ---------- */
/* what the engine draws: their site's look, the script's words */
async function brandOf(v){
  let read=null;try{read=await readLink(v.url)}catch(e){}
  const vb=v.brand||{},domain=vb.domain||hostOf(v.url);
  const b=await brandFrom(read||{},domain,!!read);
  return{...b,name:vb.name||b.name,domain};
}
/* Every video gets its own layout and music, by its place among their videos (oldest first), so two in a row never match.
   Worked out once, then kept on this device; "Change layout" overrides the layout. */
const lookKey=id=>'af_look:'+id,family=style=>style==='3d'?'3d':'2d';
const keep=(k,x)=>{try{localStorage.setItem(k,JSON.stringify(x))}catch(e){}};
async function lookOf(v){
  try{const x=JSON.parse(localStorage.getItem(lookKey(v.id)));if(x&&x.layout>=0)return x}catch(e){}
  let list=[];try{list=(await api('/api/videos')).videos||[]}catch(e){}
  const old=[...list].sort((a,b)=>a.created-b.created||String(a.id).localeCompare(b.id)),at=old.findIndex(x=>x.id===v.id);
  if(at<0)return{layout:0,music:0};
  const n=old.slice(0,at).filter(x=>family(x.style)===family(v.style)).length;
  const look={layout:n%window.AFEngine.LAYOUTS[family(v.style)],music:at%F.BEDS};
  keep(lookKey(v.id),look);return look;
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
  const token=screen('<p class="status">Loading your video…</p>',true);
  let v=known;
  try{if(!v)v=(await api('/api/videos/'+encodeURIComponent(id))).video}
  catch(e){if(token!==view)return;if(e.code==='login'){await loadMe().catch(()=>{});return authView('login')}
    if(e.status===404){flash={bad:true,text:'That video was not found on this account.'};return go('/create',true)}return fatal(e)}
  const [base,look]=await Promise.all([brandOf(v),lookOf(v)]);if(token!==view)return;
  const s=styleOf(v.style),script={...v.script};
  let clip=null,poll=0,saveTimer=0,dirty=false,saving=null,downloaded=store.get('af_dl:'+v.id);
  app.innerHTML=`${bannerHtml()}<div><button type="button" class="link" id="back">← My videos</button><h1>${esc(base.name)}</h1><p class="sub">${esc(s.label)}${s.ai?' (AI-generated clip)':''} · ${esc(GOALS[v.goal]||'')}</p></div>
  <div class="vgrid"><div id="stagebox"></div><div class="vside">
    <div id="state"></div>
    <div id="actions" hidden>
      <button type="button" class="btn" id="download" style="margin-top:0"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/></svg>Download video</button>
      <button type="button" class="btn ghost" id="copy">Copy caption</button>
      <button type="button" class="btn ghost" id="layout">Change layout</button>
      <div id="progress" hidden><progress id="pbar" max="100" value="0" aria-label="Making your video file"></progress><p class="note">Making your file… keep this tab open. <button type="button" class="link" id="stop">Cancel</button></p></div>
      <p class="status" id="saved" role="status"></p><div id="after"></div>
    </div>
    <div id="up"></div>
    <section class="panel" aria-labelledby="ed-h"><h2 id="ed-h">Edit your script</h2>
      ${FIELDS.map(([k,l,n])=>`<label class="f">${l}<span class="hint" id="h-${k}"></span><textarea class="one" id="s-${k}" data-k="${k}" rows="1" maxlength="120"></textarea></label>`).join('')}
      <label class="f">Caption for your post<textarea id="s-caption" data-k="caption" rows="5" maxlength="600"></textarea></label>
      ${s.ai?`<label class="f">Opening clip scene (used when the clip is made or redone)<textarea id="s-scene" data-k="scene" rows="4" maxlength="900"></textarea></label>`:''}
      <p class="status" id="savestate" role="status"></p>
      <div id="redo"></div>
    </section>
  </div></div>`;
  $('#stagebox').replaceWith($('#stage-t').content.cloneNode(true));
  const player=F.player($('#view'),{playButton:$('#play'),soundButton:$('#sound')});
  window.AF={player,show(t){player.show(t)}};
  leaveView=()=>{clearTimeout(poll);if(exporting)exporting.stop=true;if(dirty)save();player.busy(true)};
  const on=()=>token===view;
  $('#back').onclick=()=>go('/create');
  app.querySelectorAll('[data-k]').forEach(el=>{el.value=script[el.dataset.k]||''});
  const grow=el=>{el.style.height='auto';el.style.height=el.scrollHeight+el.offsetHeight-el.clientHeight+'px'};
  app.querySelectorAll('textarea.one').forEach(el=>{el.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()};el.addEventListener('input',()=>{el.value=el.value.replace(/\n+/g,' ');grow(el)});requestAnimationFrame(()=>grow(el))});

  const spec=()=>({brand:{...base,hook:'',layout:look.layout,lines:[script.line1,script.line2,script.cta]},style:family(v.style),hook:script.hook,music:look.music,clip:clip&&clip.el});
  async function redraw(keepTime){
    await player.set(spec(),{keepTime});if(!on())return;
    $('#badge').textContent=s.ai&&!clip?'Product film only. The opening clip is not here yet.':s.ai?'Opening clip is AI-generated':'';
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
        if(note){note.className='status ok';note.textContent='Saved'}})
      .catch(e=>{ok=false;dirty=true;if(note){note.className='status err';note.textContent='Not saved: '+e.message}});
    await saving;saving=null;return ok;
  }
  /* the line being edited is the one on screen */
  const AT={hook:1.5,line1:3.7,line2:5.9,cta:8.7};
  app.querySelectorAll('[data-k]').forEach(el=>{
    const k=el.dataset.k;
    el.onfocus=()=>{if(k in AT)player.show(AT[k]+(clip&&k!=='hook'?F.CLIP:0))};
    el.oninput=()=>{if(el.classList.contains('one'))el.value=el.value.replace(/\n+/g,' ');script[k]=el.value;dirty=true;counters();clearTimeout(saveTimer);saveTimer=setTimeout(save,900);if(k in AT){clearTimeout(el.t);el.t=setTimeout(()=>redraw(true),150)}};
  });

  /* ---- state of the video ---- */
  function paintState(){
    const box=$('#state'),ready=v.status==='ready'||(s.ai&&v.clip&&v.status!=='rendering');
    if(v.status==='rendering')box.innerHTML=`<div class="panel" role="status"><div class="work"><span class="spin" aria-hidden="true"></span><div><b>Making your opening clip…</b>
        <ol class="stages"><li class="done">Script written</li><li class="now">Rendering the clip (usually a few minutes)</li><li>Ready to download</li></ol>
        <p class="note">You can leave this page and come back. It will be in My videos.</p><p class="note err" id="pollerr"></p></div></div></div>`;
    else if(v.status==='script'&&s.ai)box.innerHTML=`<div class="panel"><b>Your script is ready.</b><p class="note">Check the words and the scene below, then make the clip.</p><button type="button" class="btn" id="render">Make the opening clip</button><p class="status err" id="rerr" role="alert"></p></div>`;
    else if(v.status==='failed')box.innerHTML=`<div class="banner bad" role="alert">${esc(v.error||'The clip could not be made.')}</div>${v.rendersLeft>0?'<button type="button" class="btn" id="render">Try the clip again</button>':`<button type="button" class="btn ghost" id="new">Start a new video</button>`}<p class="status err" id="rerr" role="alert"></p>`;
    else if(s.ai&&!clip&&v.clip)box.innerHTML='<p class="status" role="status">Loading your clip…</p>';
    else box.innerHTML='';
    const r=$('#render');if(r)r.onclick=()=>render(r);
    const n=$('#new');if(n)n.onclick=()=>go('/create');
    if(v.status==='ready'&&v.error)box.innerHTML=`<div class="banner bad" role="alert">${esc(v.error)} Your earlier clip is still here.</div>`;
    /* the server takes no edits while a clip is being made */
    app.querySelectorAll('[data-k]').forEach(el=>{el.readOnly=v.status==='rendering'});
    $('#savestate').textContent=v.status==='rendering'?'You can edit the words again when the clip is ready.':$('#savestate').textContent.startsWith('You can edit')?'':$('#savestate').textContent;
    $('#actions').hidden=!(ready&&(!s.ai||clip));
    $('#redo').innerHTML=s.ai&&v.status==='ready'&&v.rendersLeft>0?`<button type="button" class="btn ghost" id="redobtn">Redo the opening clip (${v.rendersLeft} left)</button><p class="status err" id="rerr" role="alert"></p>`:'';
    const rd=$('#redobtn');let armed=false;if(rd)rd.onclick=()=>{if(!armed){armed=true;rd.textContent='Tap again to replace the clip';return}render(rd)};
    paintUp();
  }
  function paintUp(){
    const show=!active()&&!owes()&&me.freeLeft===0&&downloaded;
    if(show&&!$('#upgrade')){$('#up').innerHTML=upgradeHtml();$('#up-h').textContent='That was your free video. Get 10 a month.';wireUpgrade()}
  }
  async function render(btn){
    if(btn)btn.disabled=true;
    if(!await save()){if(btn)btn.disabled=false;return}
    try{const j=await api('/api/videos/'+encodeURIComponent(v.id)+'/render',{method:'POST'});if(!on())return;v=j.video;
      if(v.status==='rendering'){clip=null;await redraw(false);if(!on())return;paintState();schedule()}else await showClip()}
    catch(e){if(!on())return;if(e.code==='login'){await loadMe().catch(()=>{});return authView('login')}
      if(btn)btn.disabled=false;const el=$('#rerr');if(el)el.textContent=e.message;else{flash={bad:true,text:e.message};return videoView(v.id)}
      if(e.code==='need_plan'&&!active()&&!owes()&&!$('#upgrade')){$('#up').innerHTML=upgradeHtml().replace('Your free video is used. Get 10 a month.','Get 10 videos a month');wireUpgrade()}}
  }
  function schedule(){
    clearTimeout(poll);if(v.status!=='rendering')return;
    poll=setTimeout(async()=>{
      try{const j=await api('/api/videos/'+encodeURIComponent(v.id),{timeout:30000});if(!on())return;
        const before=v.status;v=j.video;
        if(v.status!==before){await loadMe().catch(()=>{});if(!on())return;await showClip();if(dirty)save();return}
      }catch(e){if(!on())return;if(e.code==='login'){await loadMe().catch(()=>{});return authView('login')}const el=$('#pollerr');if(el)el.textContent='Connection lost. Still trying…'}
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
    btn.disabled=true;$('#progress').hidden=false;$('#after').innerHTML='';saved.textContent='';saved.className='status';$('#pbar').value=0;
    await save();player.busy(true);
    try{
      const out=await F.exportVideo({...spec(),clipBlob:clip&&clip.blob},{onProgress:p=>{if(on())$('#pbar').value=Math.round(p*100)},stopped:()=>job.stop});
      if(!on())return;
      if(!out)saved.textContent='Cancelled.';
      else{
        const slug=base.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,40)||'video';
        const name=`${slug}-${v.style}.${out.ext}`,url=URL.createObjectURL(out.blob);
        const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
        saved.className='status ok';saved.textContent=`Saved ${name}: 1080×1920, ${Math.round(out.duration)} seconds, ${out.sound?'with sound':'no sound (this browser could not add it)'}, ${(out.blob.size/1e6).toFixed(1)} MB.`;
        const file=new File([out.blob],name,{type:out.blob.type});
        $('#after').innerHTML=`<p class="note"><a href="${url}" download="${esc(name)}" id="again">Save the file again</a></p>`;
        if(matchMedia('(pointer:coarse)').matches&&navigator.canShare&&navigator.canShare({files:[file]})){
          $('#after').insertAdjacentHTML('afterbegin','<button type="button" class="btn light" id="share">Share or save to Photos</button>');
          $('#share').onclick=()=>navigator.share({files:[file]}).catch(()=>{});}
        window.AF.last={blob:out.blob,name,duration:out.duration,sound:out.sound};
        downloaded=true;store.set('af_dl:'+v.id,1);
        await loadMe().catch(()=>{});if(!on())return;paintUp();
        const up=$('#upgrade');if(up)setTimeout(()=>up.scrollIntoView({behavior:'smooth',block:'nearest'}),400);
      }
    }catch(e){console.error(e);if(on()){saved.className='status err';saved.textContent='This browser could not make the video file. Try the latest Chrome or Safari, or email '+HELP+'.'}}
    finally{exporting=null;if(on()){btn.disabled=false;$('#progress').hidden=true;player.busy(false)}}
  };
  $('#layout').onclick=async()=>{
    if(exporting)return;look.layout=(look.layout+1)%window.AFEngine.LAYOUTS[family(v.style)];keep(lookKey(v.id),look);
    $('#saved').textContent='';await redraw(false);player.play();
  };
  $('#stop').onclick=()=>{if(exporting)exporting.stop=true};
  $('#copy').onclick=async()=>{
    const b=$('#copy');
    try{await navigator.clipboard.writeText(script.caption||'');b.textContent='Caption copied'}
    catch(e){const t=$('#s-caption');t.focus();t.select();b.textContent='Press copy on the selected caption'}
    setTimeout(()=>{b.textContent='Copy caption'},2500);
  };

  counters();await redraw(false);if(!on())return;
  paintState();
  if(autoRender)render($('#render'));
  else if(v.status==='rendering')schedule();
  else await showClip();
}

/* ---------- routing ---------- */
function route(){
  if(!me.user)return authView(location.pathname==='/login'?'login':'signup');
  if(location.pathname==='/login')history.replaceState({},'','/create');
  const v=new URLSearchParams(location.search).get('v');
  return v?videoView(v):dashboard();
}
async function boot(){
  const q=new URLSearchParams(location.search);
  /* the choice made on the homepage, and Stripe's answer, move out of the address at once */
  if(q.get('url')){const u=normalise(q.get('url'));
    if(u)store.set('af_intent',{url:u.href,style:STYLES.some(s=>s.id===q.get('style'))?q.get('style'):'2d',goal:q.get('goal')==='organic'?'organic':'ad'})}
  if(q.get('session_id'))store.set('af_session',q.get('session_id'));
  if(q.get('checkout')==='cancel')flash={text:'No payment was made. Your plan has not changed.'};
  if(q.get('login'))flash={bad:true,text:'Google sign-in did not work. Try again, or use email.'};
  if(q.get('url')||q.get('session_id')||q.get('checkout')||q.get('login'))history.replaceState({},'',location.pathname);
  try{await loadMe()}catch(e){return fatal(e)}
  if(!me.user)return route();
  const session=store.get('af_session');
  if(session){
    screen('<div class="panel" role="status"><div class="work"><span class="spin" aria-hidden="true"></span><div><b>Confirming your payment…</b></div></div></div>');
    try{await api('/api/billing/confirm',{method:'POST',body:{session_id:session}});await loadMe();
      flash=active()?{text:'You are subscribed. 10 videos a month.'}:{text:'Payment received. Your plan can take a minute to show; refresh this page.'};store.del('af_session')}
    catch(e){flash={bad:true,text:e.message+' If you were charged, refresh this page or email '+HELP+'.'};
      if(e.code==='not_yours')store.del('af_session')} /* anything else (no connection, not paid yet) is tried again */
    return go('/create',true);
  }
  const fromGoogle=store.get('af_google'),intent=store.get('af_intent');store.del('af_google');
  if(fromGoogle&&intent)return start(intent);
  return route();
}
$('#mine').onclick=()=>go('/create');
$('#logout').onclick=async()=>{try{await api('/api/auth/logout',{method:'POST'})}catch(e){flash={bad:true,text:e.message};return route()}
  store.del('af_intent');store.del('af_pending');store.del('af_session');clips.clear();await loadMe().catch(()=>{});go('/login')};
addEventListener('popstate',()=>{if(me)route()});
addEventListener('beforeunload',e=>{if(exporting)e.preventDefault()});
boot();
})();
