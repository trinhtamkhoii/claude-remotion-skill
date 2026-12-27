/* The private page (/my): each video's place in the queue, the video itself, and the plan. */
import{$,about,esc,api,site,host,scenes,wa,OFFER,offer,per,price,firstMonth,two}from'./common.js';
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
  if(o.step>2)return'We are checking your video. '+by;
  if(o.hand||queue.machine==null)return by;
  if(!queue.machine)return'Our drawing computer is off right now. Your place is kept. '+by;
  return queue.minutes?`About ${queue.minutes*(o.place||1)} minutes, from our last videos. Then we check it.`:by;
}
const idea=o=>o.idea.scenes.length?`<details><summary>The idea</summary>${scenes(o.idea)}</details>`:'';
const unhappy=o=>o.change&&!o.counted?'':`<p class="talk">${o.change?'Still not happy? Tell us and it won’t count.':'Not happy with it?'} ${wa('ready',`Hi, AskFirst video ${o.id}, ${host(o.url)}: ${o.change?'still not happy after the redraw: ':"I'd like a change: "}`)}</p>`;
/* the posting plan: one a day, in the order they were made */
const dayOf=o=>orders.filter(x=>x.step>3&&x.created<=o.created).length;
const words=(o,open)=>o.post?`<details${open?' open':''}><summary>Text to post</summary><p class="post">${esc(o.post)}</p></details>`:'';
/* We Run It: nothing is posted without their yes to that video and its words */
const runs=()=>me.plan?.sub?.n>=60,asks=o=>runs()&&o.step>3&&!o.posted&&!o.ok&&!o.no;
const verdict=o=>o.posted?'<p class="say"><b>Posted on your accounts.</b></p>':`<div class="verdict" data-id="${esc(o.id)}">${o.ok?'<p class="say"><b>You said yes. We post it on your accounts.</b></p>':`${o.no?`<p class="say"><b>We won’t post this one.</b> ${wa('ready',`Hi, AskFirst video ${o.id}, ${host(o.url)}: still not happy after the redraw: `)}</p>`:'<p class="say">We post nothing without your yes.</p>'}<button type="button" class="btn" data-yes>Yes, post it</button>`}
  ${o.no?'':`<button type="button" class="btn light" data-change>Change it</button><form novalidate hidden><label class="f">${o.change?'Your free redraw is used. What is wrong? We won’t post it.':'What should we change? This is your free redraw.'}<input class="in" name="what" maxlength="300"></label><button class="btn light">Send</button></form>`}
  <p class="err" role="alert"></p>${!queue.setup?.consent?'<p class="fine">We also need your written consent: tick it under “What we need to run it”.</p>':''}</div>`;
const done=(o,play)=>`${video(o,play)}${runs()?words(o,asks(o)):!me.plan?'':`<p class="say"><b>Posting plan: day ${dayOf(o)}.</b> One a day.</p>`}${runs()?verdict(o):`${words(o)}${unhappy(o)}`}${o.change?`<p class="fine">Your change: “${esc(o.change)}”</p>`:''}${idea(o)}`;
const from=o=>`<p class="fine">${esc(host(o.url))}${o.opening?` · opening ${o.opening}`:''}</p>`;
const card=(o,play)=>{if(o.step===0)return`<article class="card">${from(o)}<h2>${esc(o.idea.title)}</h2><p class="say">${o.refused?'You didn’t like this one':'We couldn’t make this one'}, so it isn’t counted.</p>${me.plan?'':'<a class="btn light" href="/">Get 3 new ideas</a>'}</article>`;const n=at(o);return`<article class="card">${from(o)}<h2>${esc(o.idea.title)}</h2>
  ${n>4?done(o,play):`<div class="job"><div class="tile" aria-hidden="true"><b>${n?STEPS[n]:o.place||'…'}</b><span>${n?'now':'in line'}</span></div>
  <ol class="steps">${STEPS.map((s,i)=>`<li class="${i<n?'done':i===n?'now':''}"${i===n?' aria-current="step"':''}>${i||n||!o.place?s:o.place===1?'Next in line':nth(o.place)+' in line'}</li>`).join('')}</ol></div>
  <p class="say">${esc(when(o))} You can close this page and come back.</p>${o.change?video(o):''}${idea(o)}`}</article>`};
/* the ones being made, the newest finished one and any waiting for their yes are open, earlier ones are one line each */
function list(){const newest=orders.findIndex(o=>o.step>3);
  const early=orders.filter((o,i)=>o.step>3&&i>newest&&!asks(o));
  return orders.filter(o=>!early.includes(o)).map(o=>card(o,o===orders[newest])).join('')+(early.length?`<h2 class="early">Earlier videos</h2>${early.map(o=>`<details class="card"><summary>${esc(o.idea.title)}</summary>${done(o)}</details>`).join('')}`:'')}

/* what they have left, their monthly plan, and what they can buy */
function buy(ids){
  const cards=ids.map(id=>{const p=OFFER.plans[id],full=me.full?.includes(id),first=firstMonth(id,me.founding,me.credit);
    return`<button type="button" class="btn${p.look==='main'?'':' light'} buy" ${full?`data-wait="${id}"`:`data-buy="${id}"${me.billing?'':' disabled'}`}><span>${esc(p.name)} · ${p.n} videos</span><span>${price(id,me.founding)}${per(p)}</span>${first?`<span>${first}</span>`:''}${p.places?`<span>${full?'Full: join the waiting list':p.places+' places at a time'}</span>`:''}</button>`}).join('');
  return`${me.founding?`<p class="deal">${esc(OFFER.foundingLine)}</p>`:''}${cards}<p class="fine">${me.billing?'One free redraw per video. Unused monthly videos roll over. Cancel any time. Full refund within 14 days of your first payment. Payment by Stripe.':'Payments are not open yet.'}</p>`;
}
/* one more video: only after their free one was delivered */
const one=()=>me.one?`<p class="talk"><button type="button" class="link" data-buy="one"${me.billing?'':' disabled'}>Just want one more? US$${OFFER.plans.one.founding/100} a video</button></p>`:'';
const bundles=()=>Object.keys(OFFER.plans).filter(x=>x!=='one');
function plan(){
  const p=me.plan,s=p?.sub,err='<p class="err" id="planerr" role="alert"></p>';
  if(!p||(!p.left&&!s)){
    /* no order at all: they came to buy (left Stripe before paying), so Starter and Growth are here */
    if(!p&&!q.has('plan')&&orders.length&&!orders.some(o=>o.step>3||o.change))return orders.some(o=>o.step)?'<p class="fine">When your free video is ready, you can get more here. <a href="/my?plan">Or buy now</a></p>':'';
    return`<section class="card plan"><h2>${orders.length?'Want more?':'Pick a plan'}</h2>${buy(orders.length?bundles():['pack10','m30'])}${one()}${err}</section>`;
  }
  const owed=s&&!s.active?`<p class="say"><b>Your payment did not go through.</b></p>${/^https:/.test(s.invoiceUrl||'')?`<a class="btn" href="${esc(s.invoiceUrl)}" rel="noopener">Pay the open invoice</a><p class="fine">You can pay with a different card there.</p>`:''}`:'';
  const month=!s?'':`<p class="fine">${s.n} videos a month${s.price?`, US$${s.price/100}`:''}. ${!s.active?'':s.cancelAtEnd?`Cancelled. Ends ${esc(day(s.renews))}; use your videos before then.`:`Renews ${esc(day(s.renews))}.`} ${s.cancelAtEnd&&me.key?`To resume, ${wa('resume',about('','I want to resume my plan'))}`:`<button type="button" class="link" id="${s.cancelAtEnd?'resume':'cancel'}">${s.cancelAtEnd?'Resume plan':'Cancel plan'}</button>`}</p>`;
  return`<section class="card plan"><h2>${p.left} ${p.left===1?'video':'videos'} left</h2>${owed}${p.left?`<button type="button" class="btn" id="more">${orders.length?'Plan my next video':'Make my first video'}</button>`:''}${month}${!p.left&&!s?.waiting&&!owed?`<details><summary>Get 10 more</summary>${buy(['pack10'])}</details>`:''}${s?'':`<details${me.credit?' open':''}><summary>Go monthly</summary>${me.credit?`<p class="say"><b>US$${me.credit.off/100} off your first month</b> until ${esc(day(me.credit.until))}.</p>`:''}${buy(['m30','m60'])}</details>`}${one()}${err}</section>`;
}

/* what the team needs from a monthly customer. Account names only, never a password */
function team(){
  const s=me.plan?.sub;if(!s)return'';
  const v=queue.setup||{},run=s.n>=60,done=v.character&&(!run||((v.instagram||v.facebook||v.youtube)&&v.competitors?.length&&v.consent));
  const f=(name,label,val,ph)=>`<label class="f">${label}<input class="in" name="${name}" value="${esc(val||'')}" maxlength="200" autocapitalize="off" spellcheck="false" placeholder="${ph}"></label>`;
  return`<details class="card" id="team"${done?'':' open'}><summary>${run?'What we need to run it':'Your character'}</summary><form id="setup" novalidate>
    <label class="f">Your own cartoon character in every video?<select class="in" name="character"><option value="">Choose</option><option value="yes"${v.character==='yes'?' selected':''}>Yes</option><option value="no"${v.character==='no'?' selected':''}>No</option></select></label>
    ${run?`${f('instagram','Instagram account to post on',v.instagram,'@yourapp')}${f('facebook','Facebook Page',v.facebook,'facebook.com/yourapp')}${f('youtube','YouTube channel',v.youtube,'@yourapp')}${[0,1,2].map(i=>f('c'+i,'Competitor '+(i+1),v.competitors?.[i],'their website or account')).join('')}<p class="fine">Account names only. We ask for access through each platform’s own roles. Never send a password.</p><label class="two-up consent"><input type="checkbox" name="consent"${v.consent?' checked':''}><span>${esc(OFFER.consent)}</span></label><p class="fine">Without this tick we post nothing and change nothing. Untick and save to take it back.</p>`:''}
    <p class="err" role="alert"></p><button class="btn light">Save</button></form></details>`;
}

/* paid videos: their posts, what we read on them, and what we change next */
function numbers(){
  if(!me.plan||me.plan.single)return'';const s=me.plan.sub;
  const{posts=[],note}=queue.learn||{},n=v=>v==null?'–':Number(v).toLocaleString('en-GB');
  return`<section class="card learn"><h2>Your numbers</h2><p class="say">Paste the link of each video you post. We read its public views, likes and comments ${!s?'once, after 10 posts, and write 3 next ideas':s.n>=60?'every day':'every week'}. No passwords, no account access.</p>
    <form id="post" novalidate><label class="f">Link to your post<input class="in" name="url" inputmode="url" autocapitalize="off" spellcheck="false" maxlength="500" placeholder="instagram.com/reel/…"></label><p class="err" role="alert"></p><button class="btn light">Add post</button></form>
    ${posts.length?`<ul class="posts">${posts.slice(0,10).map(p=>`<li><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url.replace(/^https?:\/\/(www\.)?/,''))}</a><span>${p.at?`${n(p.views)} views · ${n(p.likes)} likes · ${n(p.comments)} comments · ${esc(day(p.at))}`:'Not read yet'}</span></li>`).join('')}</ul>`:'<p class="fine">If you don’t post, there is nothing to learn from.</p>'}
    <h3>${s?'What worked, what we change next':'What worked, and 3 next ideas'}</h3><p class="post">${note?esc(note):'Nothing yet. It takes about 10 posts before the numbers mean much.'}</p>
    ${s?.n>=60?`<p class="talk">Priority replies: ${wa('sixty',about('','We Run It: '))}</p>`:''}</section>`;
}

/* a subscriber's next video: the same 3 ideas, without the email */
function next(){
  const box=$('#next'),last=orders[0]?.url;
  const form=()=>{box.innerHTML=`<form class="card" novalidate><label class="f">Your website<input class="in" name="url" inputmode="url" autocapitalize="off" spellcheck="false" maxlength="300" value="${esc(last?host(last):'')}" placeholder="yourapp.com"></label><label class="f">Your idea (optional)<input class="in" name="about" maxlength="300" placeholder="What should people get?"></label><p class="err" role="alert"></p><button class="btn">Show me 3 ideas</button></form>`;
    $('form',box).onsubmit=e=>{e.preventDefault();const f=e.target,u=site(f.url.value);if(!u){$('.err',f).textContent='Type your website, like yourapp.com.';return}flow.ask(u.href,f.about.value.trim())}};
  const flow=makeFlow(box,{needEmail:()=>false,two:()=>two(me.plan),done:()=>{msg='Order received.';scrollTo(0,0);load()},
    back:e=>{form();if(e)$('.err',box).textContent=e.message}});
  form();box.scrollIntoView({block:'start'});
}

async function mine(){
  queue=await api('/api/orders');orders=queue.orders;
  if(me.key)history.replaceState(null,'','/my#'+me.key); /* so a bookmark opens it again */
  let fresh=false;try{fresh=sessionStorage.getItem('af_new');sessionStorage.removeItem('af_new')}catch(e){}
  app.innerHTML=`${said()}<h1>${fresh?'We got it.':'Your videos'}</h1>
    <div id="list">${list()||(me.plan?.left?'<p class="sub">Tell us your website and we start.</p>':'<p class="sub">Nothing here yet.</p><a class="btn" href="/">Get 3 ideas</a>')}</div>
    ${me.key?`<div class="card save"><button type="button" class="btn light" id="copy">Copy my private link</button><p><b>Save this page.</b> It’s your private way back.${me.mail?' We also emailed you the link, and we’ll email you when a video is ready.':''}</p>${me.mail?'':`<p class="self"><a href="mailto:${encodeURIComponent(me.user.email)}?subject=My%20AskFirst%20video&body=${encodeURIComponent('My private page: '+location.origin+'/my#'+me.key)}">Email it to myself</a></p>`}</div>`:''}
    ${plan()}<div id="next"></div>${team()}${numbers()}
    ${orders[0]?.step>3?'':`<p class="talk">Rather talk on WhatsApp? ${wa('page',orders[0]?`Hi, AskFirst video ${orders[0].id}, ${host(orders[0].url)}: `:about())}</p>`}
    <p class="fine">${esc(me.user.email)}</p>`;
  const on=(id,fn)=>{const x=$(id);if(x)x.onclick=()=>fn(x)};
  on('#copy',async x=>{const link=location.origin+'/my#'+me.key;
    try{await navigator.clipboard.writeText(link);x.textContent='Copied ✓'}catch(e){x.outerHTML=`<input class="in" readonly value="${esc(link)}" aria-label="Your private link">`}});
  on('#more',x=>{x.hidden=true;next()});
  /* their yes or no on a ready video; the list redraws itself, so the list is what listens */
  const answer=(b,box,body)=>quiet(post(b,'One moment…','/api/orders/answer',{id:box.dataset.id,...body},$('.err',box)).then(r=>{if(r)return load()}));
  $('#list').onclick=e=>{const b=e.target.closest('[data-yes],[data-change]');if(!b)return;const box=b.closest('.verdict');
    if('change' in b.dataset){const f=$('form',box);f.hidden=false;b.hidden=true;f.what.focus();return}
    const o=orders.find(x=>x.id===box.dataset.id);answer(b,box,{yes:true,video:o.video,post:o.post??''})};
  $('#list').onsubmit=e=>{e.preventDefault();const f=e.target,box=f.closest('.verdict'),change=f.what.value.trim();
    if(!change){$('.err',box).textContent='Say what to change.';return}answer($('button',f),box,{change})};
  const setup=$('#setup');if(setup)setup.onsubmit=e=>{e.preventDefault();const d=Object.fromEntries(new FormData(setup));
    quiet(post($('button',setup),'Saving…','/api/setup',{...d,competitors:[d.c0,d.c1,d.c2].filter(Boolean)},$('.err',setup)).then(r=>{if(r){msg='Saved.';scrollTo(0,0);return load()}}))};
  document.querySelectorAll('[data-wait]').forEach(x=>x.onclick=()=>quiet(post(x,'One moment…','/api/waitlist',{plan:x.dataset.wait},$('#planerr')).then(r=>{if(r)x.textContent='You are on the waiting list ✓'})));
  const add=$('#post');if(add)add.onsubmit=e=>{e.preventDefault();quiet(post($('button',add),'Adding…','/api/posts',{url:add.url.value.trim()},$('.err',add)).then(r=>{if(r)return load()}))};
  document.querySelectorAll('[data-buy]').forEach(x=>x.onclick=()=>quiet(post(x,'Opening checkout…','/api/billing/subscribe',{plan:x.dataset.buy},$('#planerr')).then(r=>{if(r)location.assign(r.url)})));
  on('#resume',x=>quiet(post(x,'One moment…','/api/billing/cancel',{resume:true},$('#planerr')).then(load)));
  on('#cancel',x=>{if(x.dataset.sure)return quiet(post(x,'Cancelling…','/api/billing/cancel',{},$('#planerr')).then(load));x.dataset.sure=1;x.textContent='Tap again to cancel the plan'});
}

/* the queue moves by itself while the page is open */
setInterval(async()=>{
  if(document.hidden||!$('#list')||$('.verdict form:not([hidden])')||!orders.some(o=>o.step&&o.step<4))return;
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
    [me]=await Promise.all([api('/api/me'),offer()]);$('#test').hidden=!me.test;$('#logout').hidden=!me.user;
    await(me.user?mine():login());
  }catch(e){app.innerHTML=`<p class="card" role="alert">${esc(e.message)}</p><button class="btn" id="again">Try again</button><p class="fine">Still stuck? ${wa('stuck',about('','my page will not open'))}</p>`;$('#again').onclick=load}
}
$('#logout').onclick=async()=>{await quiet(api('/api/auth/logout',{}));location.href='/'};

/* back from Stripe or Google */
if(q.get('checkout')==='cancel')msg='No payment was made.';
if(q.get('login'))msg='Google sign-in did not work. Use your email, or try again.';
const paid=q.get('session_id');
if(paid||q.has('checkout')||q.has('login'))history.replaceState(null,'',location.pathname+location.hash);
if(paid)await api('/api/billing/confirm',{session_id:paid}).then(()=>{msg='Payment received. Your videos are here.'},e=>{msg=e.message+' If you were charged, do not pay again. ';help=wa('payment',about('','I paid but my videos do not show'))});
load();
addEventListener('pageshow',e=>{if(e.persisted)load()});
addEventListener('hashchange',load); /* another private link pasted over this one */
