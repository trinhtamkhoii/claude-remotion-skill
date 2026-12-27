import{$,about,esc,api,offer,per,price,firstMonth,two,site,store,wa}from'./common.js';
import{makeFlow}from'./flow.js';
const main=$('main'),form=$('#form'),box=$('#flow'),err=$('#err');
let me=null;

const picking=on=>{main.classList.toggle('picking',on);form.hidden=on;if(!on)box.innerHTML='';scrollTo(0,0)};
const bad=(el,text)=>{err.textContent=text;el.setAttribute('aria-invalid','true');el.focus()};
const flow=makeFlow(box,{
  needEmail:()=>!me?.user,
  two:()=>two(me?.plan),
  done:key=>{location.href='/my'+(key?'#'+key:'')},
  back:e=>{picking(false);if(!e)return;
    if(e.code==='cant_read'){$('#aboutRow').hidden=false;bad(form.about,e.message)}else bad(form.url,e.message)}});

const talk=()=>{$('#talk').innerHTML='Rather WhatsApp? '+wa('home',about(site(form.url.value)?.href,form.about.value.trim()))};
form.addEventListener('input',e=>{e.target.removeAttribute('aria-invalid');err.textContent='';talk()});talk();
form.onsubmit=e=>{e.preventDefault();
  const u=site(form.url.value);
  if(!u)return bad(form.url,'Type your website, like yourapp.com.');
  picking(true);flow.ask(u.href,form.about.value.trim());
};

/* every film: a film loads only when it plays. Silent on screen, one at a time; a tap starts it again with sound.
   On a phone the film in the middle plays; with a mouse the first one, then the one under the pointer */
const light=matchMedia('(prefers-reduced-motion: reduce)').matches||navigator.connection?.saveData,mouse=matchMedia('(hover:hover)').matches;
const films=[...document.querySelectorAll('.play')].map(b=>({b,v:$('video',b),label:$('span',b)}));
const say=f=>{f.label.textContent=f.v.muted?'▶ Sound on':'Sound off'};
const stop=f=>{f.v.pause();if(!f.v.muted){f.v.muted=true;say(f)}};
const play=f=>{films.forEach(x=>x!==f&&stop(x));if(!f.v.src)f.v.src=f.v.dataset.src;f.v.play().catch(()=>{})};
const quiet=()=>films.every(f=>f.v.muted);
/* only the first plays by itself; the others on a tap, or under the mouse */
films.forEach((f,i)=>{
  new IntersectionObserver(es=>{if(es.at(-1).intersectionRatio<.59)stop(f);else if(!light&&quiet()&&!i)play(f)},{threshold:.6}).observe(f.v);
  if(mouse&&!light)f.b.onmouseenter=()=>{if(f.v.paused&&quiet())play(f)};
  f.b.onclick=()=>{f.v.muted=!f.v.muted;say(f);if(!f.v.muted)f.v.currentTime=0;play(f)}});
/* the last button leads back to the form */
$('.cta').onclick=e=>{e.preventDefault();form.url.focus({preventScroll:true});scrollTo(0,0)};
/* one visit per tab, a plain count. Our own devices open /?team=1 once and are never counted */
try{const q=new URLSearchParams(location.search),s=q.get('s');if(q.has('team'))localStorage.setItem('af_team','1');
  if(!localStorage.getItem('af_team')&&!sessionStorage.getItem('af_v')){sessionStorage.setItem('af_v','1');navigator.sendBeacon('/api/event',JSON.stringify({e:'visit',s:/^[a-z0-9-]{1,12}$/.test(s||'')?s:'direct'}))}}catch(e){}

const bundles=offer().catch(()=>null);
me=await api('/api/me').catch(()=>null);
/* the cards, from plans.json: one price and one button each. A card's button: signed in, straight to Stripe.
   New here: Starter and Growth ask for their email and go to Stripe; We Run It starts with the free video */
const NOW=['pack10','m30'];
const payNow=(b,id)=>{const card=b.closest('.card');b.hidden=true;
  b.insertAdjacentHTML('beforebegin',`<form novalidate><label class="f">Your email, for your videos<input class="in" name="email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="254" placeholder="you@yourapp.com"></label><p class="err" role="alert"></p><button class="btn">Continue to payment</button><p class="fine">Next: pay on Stripe, then tell us your website. By continuing you agree to the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.</p></form>`);
  const f=$('form',card),go=$('.btn',f);
  f.oninput=()=>{$('.err',f).textContent=''};
  f.onsubmit=async e=>{e.preventDefault();const email=f.email.value.trim();
    if(!/^\S+@\S+\.\S+$/.test(email)){$('.err',f).textContent='Type your email, so the videos are yours.';f.email.focus();return}
    $('.err',f).textContent='';go.disabled=true;
    try{location.assign((await api('/api/billing/subscribe',{plan:id,email})).url)}catch(x){$('.err',f).textContent=x.message;go.disabled=false}};
  f.email.focus({preventScroll:true});card.scrollIntoView({block:'nearest'})};
const all=await bundles;
if(all){
  $('#founding').textContent=all.foundingLine;$('#founding').hidden=!me?.founding;
  const C=all.contract;
  $('.plans').innerHTML=Object.entries(all.plans).filter(([id])=>id!=='one').map(([id,p])=>{const first=firstMonth(id,me?.founding,me?.credit);const full=me?.full?.includes(id);return`<div class="card ${p.look||''}" data-plan="${id}">${p.tag?`<p class="tag">${esc(p.tag)}</p>`:''}<h3>${esc(p.name)}</h3><p class="cost">${price(id,me?.founding)}${per(p)}</p><ul>${p.lines.map(l=>`<li>${esc(l)}</li>`).join('')}</ul>${first?`<p class="off">${first}: your Starter comes off</p>`:''}<button type="button" class="btn${p.look==='main'?'':' light'}" ${full?'data-wait':'data-pick'}="${id}">${full?'Join the waiting list':esc(p.button)}</button></div>`}).join('')
    +`<div class="card" data-plan="contract"><h3>${esc(C.name)}</h3><p class="cost">${esc(C.price).replace(/^(From )?(US\$[\d,]+)/,'<span class="from">$1</span><b>$2</b>')}</p><p class="made">${esc(C.line)}</p>${wa('contract',C.message,esc(C.button),'btn light')}</div>`;
  $('#details').innerHTML=all.details.map(l=>`<li>${esc(l)}</li>`).join('');
  /* one more video: only after their free one, and the price is the server's */
  if(me?.one)$('#more1').innerHTML=`<button type="button" class="link" data-pick="one">Just want one more? US$${all.plans.one.founding/100} a video</button>`;
}
const picks=document.querySelectorAll('[data-pick]');
picks.forEach(b=>b.onclick=async()=>{const id=b.dataset.pick,p=all.plans[id],say=$('#pickerr');say.textContent='';
  if(!me?.user){if(me?.billing&&NOW.includes(id))return payNow(b,id);$('#picked').textContent=`${p.name}: get your free video first, then buy from your page.`;form.url.focus({preventScroll:true});scrollTo(0,0);return}
  if(!me.billing){say.textContent='Payments are not open yet.';return}
  b.disabled=true;
  try{location.assign((await api('/api/billing/subscribe',{plan:id})).url)}catch(e){say.textContent=e.message;b.disabled=false}});
addEventListener('pageshow',()=>document.querySelectorAll('[data-pick],.plans form .btn').forEach(b=>b.disabled=false));
/* a full bundle: signed in, one tap; new here, their email */
document.querySelectorAll('[data-wait]').forEach(b=>b.onclick=async()=>{const id=b.dataset.wait,card=b.closest('.card');
  if(!me?.user&&!$('form',card)){b.insertAdjacentHTML('beforebegin','<form novalidate><label class="f">Your email<input class="in" name="email" type="email" autocomplete="email" maxlength="254"></label><p class="err" role="alert"></p></form>');
    const f=$('form',card);f.oninput=()=>{$('.err',f).textContent=''};f.onsubmit=e=>{e.preventDefault();b.click()};f.email.focus();return}
  const say=$('.err',card)||$('#pickerr');say.textContent='';b.disabled=true;
  try{await api('/api/waitlist',{plan:id,email:$('input',card)?.value.trim()});b.textContent='You are on the waiting list ✓';$('form',card)?.remove()}
  catch(e){say.textContent=e.message;b.disabled=false}});
if(me){$('#test').hidden=!me.test;if(me.user){$('#account').textContent='My videos';$('#account').href='/my'}}
/* the phone reloaded the tab, or they came back tomorrow: the ideas are still here */
const was=store.get();
/* a link we send in a chat or email, /?buy=pack10 or /?buy=m30, opens that card */
const want=new URLSearchParams(location.search).get('buy'),linked=NOW.includes(want)&&$(`[data-pick="${want}"]`);
if(linked){linked.closest('.card').scrollIntoView({block:'center'});if(!me?.user)linked.click()}
else if(was?.ideas&&!form.url.value){form.url.value=was.url;form.about.value=was.about;talk();picking(true);flow.show(was)}
