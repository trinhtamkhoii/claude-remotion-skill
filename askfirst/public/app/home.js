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
    if(e.code==='cant_read'){$('#aboutLabel').textContent='What does your product do?';form.about.placeholder='It reminds clients to pay';bad(form.about,e.message)}else bad(form.url,e.message)}});

const talk=()=>{$('#talk').innerHTML='Rather WhatsApp? '+wa('home',about(site(form.url.value)?.href,form.about.value.trim()))};
form.addEventListener('input',e=>{e.target.removeAttribute('aria-invalid');err.textContent='';talk()});talk();
form.onsubmit=e=>{e.preventDefault();
  const u=site(form.url.value);
  if(!u)return bad(form.url,'Type your website, like yourapp.com.');
  picking(true);flow.ask(u.href,form.about.value.trim());
};

/* every film: covers load when the row is near, a film only when it plays. Silent on screen, one at a time; a tap starts it again with sound.
   On a phone the film in the middle plays; with a mouse the first one, then the one under the pointer */
const light=matchMedia('(prefers-reduced-motion: reduce)').matches||navigator.connection?.saveData,mouse=matchMedia('(hover:hover)').matches;
const films=[...document.querySelectorAll('.play')].map(b=>({b,v:$('video',b),label:$('span',b),row:!!b.closest('.reel')}));
const say=f=>{f.label.textContent=f.v.muted?'▶ Sound on':'Sound off'};
const stop=f=>{f.v.pause();if(!f.v.muted){f.v.muted=true;say(f)}};
const play=f=>{films.forEach(x=>x!==f&&stop(x));if(!f.v.src)f.v.src=f.v.dataset.src;f.v.play().catch(()=>{})};
const quiet=()=>films.every(f=>f.v.muted);
new IntersectionObserver((es,o)=>{if(es.some(e=>e.isIntersecting)){films.forEach(f=>{if(f.row)f.v.poster=f.v.dataset.poster});o.disconnect()}},{rootMargin:'400px'}).observe($('.reel'));
films.forEach((f,i)=>{const part=f.row?.6:.4;
  new IntersectionObserver(es=>{if(es.at(-1).intersectionRatio<part-.01)stop(f);else if(!light&&quiet()&&!(mouse&&i>1))play(f)},{threshold:part}).observe(f.v);
  if(mouse&&f.row&&!light)f.b.onmouseenter=()=>{if(f.v.paused&&quiet())play(f)};
  f.b.onclick=()=>{f.v.muted=!f.v.muted;say(f);if(!f.v.muted)f.v.currentTime=0;play(f)}});
/* every "get my video" button leads back to the form; on a phone one stays at the bottom while neither the form nor another of these is on screen */
document.querySelectorAll('.cta').forEach(a=>a.onclick=e=>{e.preventDefault();form.url.focus({preventScroll:true});scrollTo(0,0)});
const inView=new Set(),away=new IntersectionObserver(es=>{es.forEach(e=>e.isIntersecting?inView.add(e.target):inView.delete(e.target));$('#sticky').hidden=inView.size>0});
[form,...document.querySelectorAll('.cta:not(.sticky)')].forEach(x=>away.observe(x));

/* one visit per tab, a plain count. Our own devices open /?team=1 once and are never counted */
try{const q=new URLSearchParams(location.search),s=q.get('s');if(q.has('team'))localStorage.setItem('af_team','1');
  if(!localStorage.getItem('af_team')&&!sessionStorage.getItem('af_v')){sessionStorage.setItem('af_v','1');navigator.sendBeacon('/api/event',JSON.stringify({e:'visit',s:/^[a-z0-9-]{1,12}$/.test(s||'')?s:'direct'}))}}catch(e){}

const bundles=offer().catch(()=>null);
me=await api('/api/me').catch(()=>null);
/* the bundle cards, from plans.json. A card's button: signed in, straight to Stripe; new here, the free video comes first */
const all=await bundles;
if(all){
  $('#founding').textContent=all.foundingLine;$('#founding').hidden=!me?.founding;
  $('.plans').innerHTML=Object.entries(all.plans).map(([id,p])=>{const first=firstMonth(id,me?.founding,me?.credit);const full=me?.full?.includes(id);return`<div class="card ${p.look||''}" data-plan="${id}">${p.tag?`<p class="tag">${esc(p.tag)}</p>`:''}<h3>${esc(p.name)}</h3><p class="cost">${price(id,me?.founding)}${per(p)}</p><ul>${p.lines.map(l=>`<li>${esc(l)}</li>`).join('')}</ul>${first?`<p class="off">${first}: your Starter comes off</p>`:''}<button type="button" class="btn${p.look==='main'?'':' light'}" ${full?'data-wait':'data-pick'}="${id}">${full?'Join the waiting list':esc(p.button)}</button></div>`}).join('');
  $('#details').innerHTML=all.details.map(l=>`<li>${esc(l)}</li>`).join('');
}
const picks=document.querySelectorAll('[data-pick]');
picks.forEach(b=>b.onclick=async()=>{const id=b.dataset.pick,p=all.plans[id],say=$('#pickerr');say.textContent='';
  if(!me?.user){$('#picked').textContent=`${p.name}: get your free video first, then buy from your page.`;form.url.focus({preventScroll:true});scrollTo(0,0);return}
  if(!me.billing){say.textContent='Payments are not open yet.';return}
  b.disabled=true;
  try{location.assign((await api('/api/billing/subscribe',{plan:id})).url)}catch(e){say.textContent=e.message;b.disabled=false}});
addEventListener('pageshow',()=>picks.forEach(b=>b.disabled=false));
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
if(was?.ideas&&!form.url.value){form.url.value=was.url;form.about.value=was.about;talk();picking(true);flow.show(was)}
