/* The private page (/my): each video's place in the queue, the video itself, and the plan. */
import{$,about,esc,api,site,host,scenes,wa}from'./common.js';
import{makeFlow}from'./flow.js';
const app=$('#app'),q=new URLSearchParams(location.search);
const STEPS=['In line','Writing','Voice','Drawing','Final check','Ready'],MAKING={write:1,voice:2,draw:3};
const day=t=>new Date(t).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
let me,msg='',help='',queue={orders:[]},orders=[];
const said=()=>{const m=msg,h=help;msg=help='';return m?`<p class="card good" role="status">${esc(m)}${h}</p>`:''};
/* one button, one call; the error shows beside it */
async function post(b,label,path,body,err){
  const was=b.textContent;b.disabled=true;b.textContent=label;if(err)err.textContent='';
  try{return await api(path,body)}
  catch(e){b.disabled=false;b.textContent=was;if(e.code==='login'){await load();return}if(err)err.textContent=e.message;throw e}
}
const quiet=p=>p.catch(()=>{});

/* the queue: only what is true right now. An estimate in minutes appears only once real jobs were measured */
const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
const video=(o,play)=>!/^https:/.test(o.video||'')?'':/\.(mp4|webm)(\?|$)/i.test(o.video)?`<video class="result" controls loop playsinline preload="metadata"${play&&!still?' autoplay muted':''} src="${esc(o.video)}"></video><a class="btn" href="${esc(o.video)}" download>Download video</a>`:`<a class="btn" href="${esc(o.video)}" target="_blank" rel="noopener">Watch your video</a>`;
const at=o=>o.step>3?5:o.step>2?4:o.step<2?0:MAKING[o.stage]??3;
const nth=n=>n+(['th','st','nd','rd'][n%100>10&&n%100<14?0:n%10]||'th');
function when(o){
  const by='Ready by '+day(o.due)+'.';
  if(o.change)return'We are drawing your change. '+by;
  if(o.step>2)return'A person is checking your video. '+by;
  if(o.hand||queue.machine==null)return by;
  if(!queue.machine)return'Our drawing computer is off right now. Your place is kept. '+by;
  return queue.minutes?`About ${queue.minutes*(o.place||1)} minutes, from our last videos. Then a person checks it.`:by;
}
const idea=o=>o.idea.scenes.length?`<details><summary>The idea</summary>${scenes(o.idea)}</details>`:'';
const unhappy=o=>`<p class="talk">Not happy with it? ${wa('ready',`Hi, AskFirst video ${o.id}, ${host(o.url)}: I'd like a change: `)}</p>`;
const done=(o,play)=>`${video(o,play)}${unhappy(o)}${o.change?`<p class="fine">Your change: “${esc(o.change)}”</p>`:''}${idea(o)}`;
const card=o=>{if(o.step===0)return`<article class="card"><p class="fine">${esc(host(o.url))}</p><h2>${esc(o.idea.title)}</h2><p class="say">We couldn’t make this one, so it isn’t counted.</p>${me.plan?'':'<a class="btn light" href="/">Get 3 new ideas</a>'}</article>`;const n=at(o);return`<article class="card"><p class="fine">${esc(host(o.url))}</p><h2>${esc(o.idea.title)}</h2>
  ${n>4?done(o,true):`<div class="job"><div class="tile" aria-hidden="true"><b>${n?STEPS[n]:o.place||'…'}</b><span>${n?'now':'in line'}</span></div>
  <ol class="steps">${STEPS.map((s,i)=>`<li class="${i<n?'done':i===n?'now':''}"${i===n?' aria-current="step"':''}>${i||n||!o.place?s:o.place===1?'Next in line':nth(o.place)+' in line'}</li>`).join('')}</ol></div>
  <p class="say">${esc(when(o))} You can close this page and come back.</p>${o.change?video(o):''}${idea(o)}`}</article>`};
/* the ones being made and the newest finished one are open, earlier ones are one line each */
function list(){const newest=orders.findIndex(o=>o.step>3);
  const early=orders.filter((o,i)=>o.step>3&&i>newest);
  return orders.filter((o,i)=>o.step<4||i===newest).map(card).join('')+(early.length?`<h2 class="early">Earlier videos</h2>${early.map(o=>`<details class="card"><summary>${esc(o.idea.title)}</summary>${done(o)}</details>`).join('')}`:'')}

function plan(){
  const p=me.plan;
  if(p&&!p.active)return`<section class="card plan"><h2>Your payment did not go through</h2>${/^https:/.test(p.invoiceUrl||'')?`<a class="btn" href="${esc(p.invoiceUrl)}" rel="noopener">Pay the open invoice</a><p class="fine">You can pay with a different card there.</p>`:''}<button type="button" class="link" id="cancel">Cancel plan</button><p class="err" id="planerr" role="alert"></p></section>`;
  if(p){const left=p.limit-p.used;return`<section class="card plan"><h2>${left} of ${p.limit} videos left this month</h2><p class="dots" aria-hidden="true">${'<i class="used"></i>'.repeat(p.used)}${'<i></i>'.repeat(left)}</p>${left?'<button type="button" class="btn" id="more">Plan my next video</button>':''}<p class="fine">${p.cancelAtEnd?'Cancelled. Ends':'US$99 a month. Renews'} ${esc(day(p.renews))}. ${p.cancelAtEnd&&me.key?`To resume, ${wa('resume',about('','I want to resume my plan'))}`:`<button type="button" class="link" id="${p.cancelAtEnd?'resume':'cancel'}">${p.cancelAtEnd?'Resume plan':'Cancel plan'}</button>`}</p><p class="err" id="planerr" role="alert"></p></section>`}
  if(!q.has('plan')&&!orders.some(o=>o.step>3||o.change))return orders.some(o=>o.step)?'<p class="fine">When your free video is ready, you can get 10 videos a month for US$99 here.</p>':'';
  return`<section class="card plan"><h2>Want 10 more?</h2><p class="say"><b>US$99 a month</b> for 10 videos, each with one free change. Cancel any time. Full refund if you don’t like your first month.</p>
    <button type="button" class="btn" id="buy"${me.billing?'':' disabled'}>Get 10 videos a month</button><p class="err" id="planerr" role="alert"></p><p class="fine">${me.billing?'Secure payment by Stripe. Renews monthly until you cancel.':'Payments are not open yet.'}</p></section>`;
}

/* a subscriber's next video: the same 3 ideas, without the email */
function next(){
  const box=$('#next'),last=orders[0]?.url;
  const form=()=>{box.innerHTML=`<form class="card" novalidate><label class="f">Your website<input class="in" name="url" inputmode="url" autocapitalize="off" spellcheck="false" maxlength="300" value="${esc(last?host(last):'')}" placeholder="yourapp.com"></label><label class="f">Your idea (optional)<input class="in" name="about" maxlength="300" placeholder="What should people get?"></label><p class="err" role="alert"></p><button class="btn">Show me 3 ideas</button></form>`;
    $('form',box).onsubmit=e=>{e.preventDefault();const f=e.target,u=site(f.url.value);if(!u){$('.err',f).textContent='Type your website, like yourapp.com.';return}flow.ask(u.href,f.about.value.trim())}};
  const flow=makeFlow(box,{needEmail:()=>false,done:()=>{msg='Order received.';scrollTo(0,0);load()},
    back:e=>{form();if(e)$('.err',box).textContent=e.message}});
  form();box.scrollIntoView({block:'start'});
}

async function mine(){
  queue=await api('/api/orders');orders=queue.orders;
  if(me.key)history.replaceState(null,'','/my#'+me.key); /* so a bookmark opens it again */
  let fresh=false;try{fresh=sessionStorage.getItem('af_new');sessionStorage.removeItem('af_new')}catch(e){}
  app.innerHTML=`${said()}<h1>${fresh?'We got it.':'Your videos'}</h1>
    <div id="list">${list()||'<p class="sub">Nothing here yet.</p><a class="btn" href="/">Get 3 ideas</a>'}</div>
    ${me.key?`<div class="card save"><button type="button" class="btn light" id="copy">Copy my private link</button><p><b>Save this page.</b> It’s your private way back.${me.mail?' We also emailed you the link, and we’ll email you when a video is ready.':''}</p>${me.mail?'':`<p class="self"><a href="mailto:${encodeURIComponent(me.user.email)}?subject=My%20AskFirst%20video&body=${encodeURIComponent('My private page: '+location.origin+'/my#'+me.key)}">Email it to myself</a></p>`}</div>`:''}
    ${plan()}<div id="next"></div>
    ${orders[0]?.step>3?'':`<p class="talk">Rather talk on WhatsApp? ${wa('page',orders[0]?`Hi, AskFirst video ${orders[0].id}, ${host(orders[0].url)}: `:about())}</p>`}
    <p class="fine">${esc(me.user.email)}</p>`;
  const on=(id,fn)=>{const x=$(id);if(x)x.onclick=()=>fn(x)};
  on('#copy',async x=>{const link=location.origin+'/my#'+me.key;
    try{await navigator.clipboard.writeText(link);x.textContent='Copied ✓'}catch(e){x.outerHTML=`<input class="in" readonly value="${esc(link)}" aria-label="Your private link">`}});
  on('#more',x=>{x.hidden=true;next()});
  on('#buy',x=>quiet(post(x,'Opening checkout…','/api/billing/subscribe',{},$('#planerr')).then(r=>{if(r)location.assign(r.url)})));
  on('#resume',x=>quiet(post(x,'One moment…','/api/billing/cancel',{resume:true},$('#planerr')).then(load)));
  on('#cancel',x=>{if(x.dataset.sure)return quiet(post(x,'Cancelling…','/api/billing/cancel',{},$('#planerr')).then(load));x.dataset.sure=1;x.textContent='Tap again to cancel the plan'});
}

/* the queue moves by itself while the page is open */
setInterval(async()=>{
  if(document.hidden||!$('#list')||!orders.some(o=>o.step&&o.step<4))return;
  const q=await api('/api/orders').catch(()=>null),ready=o=>o.filter(x=>x.step>3).length;
  if(!q||JSON.stringify(q)===JSON.stringify(queue))return;
  if(ready(q.orders)>ready(orders)&&!$('#next').innerHTML)return load();
  queue=q;orders=q.orders;$('#list').innerHTML=list();
},20000);

/* no sign-in on this device */
function login(){
  app.innerHTML=`${said()}<h1>Open your videos</h1>
    <div class="card"><p><b>Ordered with your email?</b> Open the private link you saved.</p>
      ${me.mail?'<form id="lost" novalidate><label class="f">Lost it? We’ll send it again<input class="in" name="email" type="email" autocomplete="email" maxlength="254" placeholder="you@yourapp.com"></label><p class="err" role="alert"></p><button class="btn">Email my link</button></form>'
        :`<p class="say">Lost it? ${wa('lost',about('','I lost my private link'))}. We send it to the email you ordered with.</p>`}</div>
    <details class="card"><summary>I have a password</summary>
      ${me.google&&!/Instagram|FBAN|FBAV/.test(navigator.userAgent)?'<a class="btn light" href="/api/auth/google?next=%2Fcreate">Continue with Google</a>':''}
      <form id="auth" novalidate><label class="f">Email<input class="in" name="email" type="email" autocomplete="email" maxlength="254"></label><label class="f">Password<input class="in" name="password" type="password" autocomplete="current-password" maxlength="200"></label><p class="err" role="alert"></p><button class="btn">Log in</button></form></details>
    <p><a href="/">New here? Get 3 free ideas</a></p>`;
  if(location.pathname==='/login')$('details').open=true;
  const auth=$('#auth'),lost=$('#lost');
  auth.onsubmit=e=>{e.preventDefault();quiet(post($('button',auth),'One moment…','/api/auth/login',{email:auth.email.value.trim(),password:auth.password.value},$('.err',auth)).then(r=>{if(r)return load()}))};
  if(lost)lost.onsubmit=e=>{e.preventDefault();const b=$('button',lost);quiet(post(b,'Sending…','/api/enter',{email:lost.email.value.trim()},$('.err',lost)).then(r=>{if(r)b.textContent='Sent. Check your inbox.'}))};
}

/* a link to a different page than the one signed in here: they choose */
function choose(key,email){
  app.innerHTML=`<div class="card"><h2>This link opens another page</h2><p class="say">On this device you are signed in as ${esc(email)}.</p><button type="button" class="btn" id="stay">Stay here</button><button type="button" class="btn light" id="swap">Open the other page</button><p class="err" role="alert"></p></div>`;
  $('#stay').onclick=()=>{history.replaceState(null,'','/my');load()};
  $('#swap').onclick=()=>quiet(post($('#swap'),'Opening…','/api/enter',{key,switch:true},$('.err',app)).then(r=>{if(r)return load()}));
}

async function load(){
  try{
    const key=location.hash.slice(1);
    if(key){const r=await api('/api/enter',{key}).catch(e=>{if(e.code!=='bad_link')throw e;msg=e.message;history.replaceState(null,'','/my')});if(r?.other)return choose(key,r.other)}
    me=await api('/api/me');$('#test').hidden=!me.test;$('#logout').hidden=!me.user;
    await(me.user?mine():login());
  }catch(e){app.innerHTML=`<p class="card" role="alert">${esc(e.message)}</p><button class="btn" id="again">Try again</button><p class="fine">Still stuck? ${wa('stuck',about('','my page will not open'))}</p>`;$('#again').onclick=load}
}
$('#logout').onclick=async()=>{await quiet(api('/api/auth/logout',{}));location.href='/'};

/* back from Stripe or Google */
if(q.get('checkout')==='cancel')msg='No payment was made.';
if(q.get('login'))msg='Google sign-in did not work. Use your email, or try again.';
const paid=q.get('session_id');
if(paid||q.has('checkout')||q.has('login'))history.replaceState(null,'',location.pathname+location.hash);
if(paid)await api('/api/billing/confirm',{session_id:paid}).then(()=>{msg='You are subscribed. 10 videos a month.'},e=>{msg=e.message+' If you were charged, do not pay again. ';help=wa('payment',about('','I paid but my plan does not show'))});
load();
addEventListener('pageshow',e=>{if(e.persisted)load()});
addEventListener('hashchange',load); /* another private link pasted over this one */
