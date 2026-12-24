import{$,esc,api,brief,scenes,ideaHtml}from'./common.js';
const app=$('#app'),HELP='askfirsthelp@gmail.com',q=new URLSearchParams(location.search);
const STEPS=['Order received','Animating your video','Final check','Ready'];
const day=t=>new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
const host=u=>new URL(u).hostname.replace(/^www\./,'');
const picked=()=>{const b=brief.get();return b&&b.idea?b:null};
let me,msg='';
const said=()=>{const m=msg;msg='';return m?`<p class="box" role="status">${esc(m)}</p>`:''};
const post=async(b,label,path,body)=>{ /* one button, one call; the error shows under it */
  const was=b.textContent,err=$('#err');b.disabled=true;b.textContent=label;if(err)err.textContent='';
  try{return await api(path,body)}
  catch(e){b.disabled=false;b.textContent=was;if(e.code==='login'){await load();return}if(err)err.textContent=e.message;throw e}
};
const got=o=>`Order received. Ready by ${day(o.due)}. We’ll email you.`;
const quiet=p=>p.catch(()=>{});

const NOTE=`<label class="f">Anything we must use? (optional)<textarea class="in" id="note" rows="3" maxlength="300" placeholder="Links to your logo, mascot or screenshots. What do customers joke about?"></textarea></label>`;
function auth(signup=location.pathname!=='/login'){
  const b=picked();
  app.innerHTML=`${said()}<h1>${signup?b?'Where do we send it?':'Create your account':'Log in'}</h1>
    <p class="sub">${b?`Your idea is saved: <b>${esc(b.idea.title)}</b>`:'See your videos and where they are.'}${signup?'<br>First video free. No card.':''}</p>
    ${me.google&&!/Instagram|FBAN|FBAV/.test(navigator.userAgent)?'<a class="btn light" href="/api/auth/google?next=%2Fcreate">Continue with Google</a><p class="or">or with email</p>':''}
    <form id="auth" novalidate>
      <label class="f">Email<input class="in" name="email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="254"></label>
      <label class="f">Password${signup?' (8 characters or more)':''}<input class="in" name="password" type="password" autocomplete="${signup?'new':'current'}-password" maxlength="200"></label>
      ${signup&&b?NOTE:''}<p class="err" id="err" role="alert"></p>
      <button class="btn" id="send">${signup?b?'Make my free video':'Sign up free':'Log in'}</button>
    </form>
    ${signup?'<p class="note">By signing up you agree to the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.</p>':''}
    <p><button type="button" class="link" id="swap">${signup?'Have an account? Log in':'New here? Sign up'}</button></p>${signup?'':`<p class="note">Forgot your password? Email ${HELP} from your account address.</p>`}`;
  $('#swap').onclick=()=>auth(!signup);
  $('#auth').onsubmit=e=>{e.preventDefault();const f=e.target,email=f.email.value.trim(),password=f.password.value;
    if(!/^\S+@\S+\.\S+$/.test(email)||password.length<8){$('#err').textContent='Type your email, and a password of 8 characters or more.';return}
    const note=$('#note')?.value;
    quiet(post($('#send'),'One moment…',signup?'/api/auth/signup':'/api/auth/login',{email,password}).then(async()=>{
      if(signup&&b)await api('/api/orders',{...b,ideas:undefined,note}).then(r=>{brief.clear();msg=got(r.order)},e=>{msg=e.message});
      await load();if(!me.user){msg='This browser did not keep you logged in. Allow cookies and try again.';auth(false)}}))};
}

const planBox=()=>{const p=me.plan;
  if(!p)return`<section class="price"><strong>US$99</strong> a month<p>10 videos a month, each ready in about 3 days with one free change. Cancel any time. Full refund if you don’t like your first month.</p><button type="button" class="btn" id="buy"${me.billing?'':' disabled'}>Get 10 videos a month</button>${me.billing?'':`<p class="note">Payments are not open yet. Email ${HELP}.</p>`}<p class="note">Secure payment by Stripe. Renews monthly until you cancel.</p></section>`;
  if(!p.active)return`<section class="price"><h2>Your payment did not go through</h2>${/^https:/.test(p.invoiceUrl||'')?`<a class="btn" href="${esc(p.invoiceUrl)}" rel="noopener">Pay the open invoice</a>`:''}<button type="button" class="link" id="cancel">Cancel plan</button></section>`;
  return`<section class="price"><h2>${p.limit-p.used} of ${p.limit} videos left this month</h2><p>${p.cancelAtEnd?'Cancelled. Ends':'US$99 a month. Renews'} ${esc(day(p.renews))}.</p><button type="button" class="link" id="${p.cancelAtEnd?'resume':'cancel'}">${p.cancelAtEnd?'Resume plan':'Cancel plan'}</button></section>`};
const orderBox=o=>`<article class="box"><p class="note">${esc(host(o.url))} · ${esc(o.concept)} · ${o.step<4&&o.due?'ready by '+esc(day(o.due)):esc(day(o.created))}</p><h2>${esc(o.idea.title)}</h2>
  <ol class="steps">${STEPS.map((s,i)=>`<li class="${i+1<o.step||o.step>3?'done':i+1===o.step?'now':''}">${s}</li>`).join('')}</ol>
  ${o.step>3&&/^https:/.test(o.video||'')?`<a class="btn" href="${esc(o.video)}" target="_blank" rel="noopener">Watch your video</a><p class="note">Not right? <a href="mailto:${HELP}?subject=${encodeURIComponent('Change my video '+o.id)}">Ask for your free change</a>.</p>`:''}<details><summary>The idea</summary>${scenes(o.idea)}</details></article>`;

async function mine(){
  const{orders}=await api('/api/orders'),b=picked(),p=me.plan,can=p?p.active&&p.used<p.limit:me.freeLeft>0;
  app.innerHTML=`${said()}${b?`<h1>Your order</h1><section class="box">${ideaHtml(b.idea)}</section>
      ${can?`<div style="height:18px"></div>${NOTE}
      <p class="err" id="err" role="alert"></p><button type="button" class="btn" id="order">Make my video</button><p class="note">${p?`Uses 1 of your ${p.limit-p.used} videos left this month.`:'Free. No card.'} Ready in about 3 days. We email you when it is done.</p>`:`<p class="err" id="err" role="alert"></p><p>${p?'You have no videos left this month.':'Your free video is used.'} Your idea stays here.</p>${planBox()}`}
      <p><a href="/">Change the idea</a></p>`
    :`<h1>Your videos</h1>${orders.length?'':'<p class="sub">Nothing here yet.</p>'}<a class="btn" href="/">${orders.length?'Plan a new video':'Plan my first video'}</a>`}
    ${orders.map(orderBox).join('')}${!b&&(p||!can)?planBox():b&&can&&p?planBox():''}${b?'':'<p class="err" id="err" role="alert"></p>'}
    <p class="note">Signed in as ${esc(me.user.email)}. Questions? ${HELP}</p>`;
  const on=(id,fn)=>{const x=$(id);if(x)x.onclick=()=>quiet(fn(x))};
  on('#order',x=>post(x,'Sending…','/api/orders',{...b,ideas:undefined,note:$('#note').value}).then(r=>{if(r){brief.clear();msg=got(r.order);scrollTo(0,0);return load()}}));
  on('#buy',x=>post(x,'Opening checkout…','/api/billing/subscribe',{}).then(r=>{if(r)location.assign(r.url)}));
  on('#resume',x=>post(x,'One moment…','/api/billing/cancel',{resume:true}).then(load));
  const c=$('#cancel');if(c)c.onclick=()=>{if(c.dataset.sure)return quiet(post(c,'Cancelling…','/api/billing/cancel',{}).then(load));c.dataset.sure=1;c.textContent='Tap again to cancel the plan'};
}
async function load(){
  try{me=await api('/api/me');$('#test').hidden=!me.test;$('#logout').hidden=!me.user;await(me.user?mine():auth())}
  catch(e){app.innerHTML=`<p class="box" role="alert">${esc(e.message)}</p><button class="btn" id="again">Try again</button>`;$('#again').onclick=load}
}
$('#logout').onclick=async()=>{await quiet(api('/api/auth/logout',{}));brief.clear();location.href='/'};

/* back from Stripe or Google */
if(q.get('checkout')==='cancel')msg='No payment was made.';
if(q.get('login'))msg='Google sign-in did not work. Use email, or try again.';
const paid=q.get('session_id');
if(location.search)history.replaceState({},'',location.pathname);
if(paid)await api('/api/billing/confirm',{session_id:paid}).then(()=>{msg='You are subscribed. 10 videos a month.'},e=>{msg=e.message+' If you were charged, do not pay again. Email '+HELP+'.'});
load();
addEventListener('pageshow',e=>{if(e.persisted)load()});
