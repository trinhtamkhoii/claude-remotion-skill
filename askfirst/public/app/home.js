import{$,esc,api,brief,site,ideaHtml}from'./common.js';
const form=$('#form'),rail=$('#rail'),out=$('#ideas'),go=$('#go'),err=$('#err');
const {families,reels}=await fetch('/app/concepts.json').then(r=>r.json());
let concept='',playing=null,timer=0;

/* ---------- the proven reels: a still cover each; the one you stop on loads and plays, and only that one ---------- */
const cover=r=>`<img loading="lazy" decoding="async" width="220" height="391" alt="" src="https://i.ytimg.com/${r.wide?`vi/${r.id}/hqdefault.jpg`:`vi_webp/${r.id}/oardefault.webp`}">`;
rail.innerHTML=reels.map(r=>`<li class="reel" data-id="${r.id}" data-f="${r.family}"><button type="button" class="cover" aria-label="Play ${esc(r.name)}">${cover(r)}</button>
  <b>${esc(r.name)}</b><small>${r.views}M views · <a href="https://www.youtube.com/shorts/${r.id}" target="_blank" rel="noopener">${esc(r.by)}</a></small><button type="button" class="pick" aria-pressed="false">Use this concept</button></li>`).join('');
$('#chips').innerHTML=`<button type="button" aria-pressed="true" data-f="">All ${reels.length}</button>`+Object.entries(families).map(([k,f])=>`<button type="button" aria-pressed="false" data-f="${k}">${esc(f.name)}</button>`).join('');
function stop(){clearTimeout(timer);if(playing){$('.cover',playing).replaceWith(playing.still);playing=null}}
function play(li){
  if(li===playing)return;stop();
  const c=$('.cover',li),f=document.createElement('iframe'),id=li.dataset.id;
  f.src=`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&playsinline=1&loop=1&playlist=${id}&rel=0`;
  f.allow='autoplay; encrypted-media';f.referrerPolicy='strict-origin-when-cross-origin';f.title=$('b',li).textContent;
  f.onload=()=>f.classList.add('on'); /* the cover stays until the player is there */
  li.still=c;const box=document.createElement('div');box.className='cover';box.append($('img',c).cloneNode(),f);c.replaceWith(box);playing=li;
}
const light=matchMedia('(prefers-reduced-motion: reduce)').matches||navigator.connection?.saveData;
let seen=false;
const settle=()=>{clearTimeout(timer);if(!seen||light)return;timer=setTimeout(()=>{
  const left=rail.getBoundingClientRect().left,at=[...rail.children].find(li=>!li.hidden&&li.getBoundingClientRect().left>=left-20);if(at)play(at)},600)};
rail.addEventListener('scroll',settle,{passive:true});
new IntersectionObserver(([e])=>{seen=e.isIntersecting;seen?settle():stop()},{threshold:.6}).observe(rail);
rail.onclick=e=>{const li=e.target.closest('.reel');if(!li)return;
  if(e.target.closest('.pick'))choose(concept===li.dataset.id?'':li.dataset.id);else if(e.target.closest('.cover'))play(li)};
$('#chips').onclick=e=>{const b=e.target.closest('button');if(!b)return;stop();
  for(const x of $('#chips').children)x.setAttribute('aria-pressed',x===b);
  for(const li of rail.children)li.hidden=!!b.dataset.f&&li.dataset.f!==b.dataset.f;
  rail.scrollLeft=0;settle()};

/* ---------- only the style you picked moves, and only while on screen ---------- */
const clips=[...document.querySelectorAll('.style video')];
function move(){for(const v of clips){if(light||!v.seen||!v.previousElementSibling.checked){v.pause();continue}if(!v.src)v.src=v.dataset.src;v.play().catch(()=>{})}}
const onScreen=new IntersectionObserver(es=>{for(const e of es)e.target.seen=e.isIntersecting;move()},{threshold:.3});
clips.forEach(v=>onScreen.observe(v));

/* ---------- the form ---------- */
function choose(id){concept=id;err.textContent=$('#cerr').textContent='';
  for(const b of rail.querySelectorAll('.pick')){const on=b.closest('.reel').dataset.id===id;b.setAttribute('aria-pressed',on);b.textContent=on?'Picked ✓':'Use this concept'}}
const own=()=>form.kind.value==='own';
function kind(){$('#proven').hidden=own();$('#own').hidden=!own();if(own())stop()}
form.addEventListener('change',e=>{if(e.target.name==='kind')kind();else if(e.target.name==='style_')move()});
form.addEventListener('input',e=>{e.target.removeAttribute('aria-invalid');err.textContent=''});
const bad=(el,text)=>{err.textContent=text;if(el){el.setAttribute('aria-invalid','true');el.focus()}};
function show(b,ideas){
  out.innerHTML=ideas.map((i,n)=>`<article class="box">${ideaHtml(i)}<button type="button" class="btn light" data-n="${n}">Make this one</button></article>`).join('');
  out.onclick=e=>{const x=e.target.closest('[data-n]');if(!x)return;brief.set({...b,ideas,idea:ideas[x.dataset.n]});location.href='/create'};
}
form.onsubmit=async e=>{
  e.preventDefault();if(go.disabled)return;
  const u=site(form.url.value),about=form.about.value.trim();
  if(!u)return bad(form.url,'Type your website, like yourapp.com.');
  if(!about)return bad(form.about,'Tell us what the video is about.');
  if(!own()&&!concept){$('#cerr').textContent='Tap “Use this concept” under a video first.';return $('#concept').scrollIntoView({block:'start'})}
  const b={url:u.href,about,style:form.style_.value,concept:own()?'own':concept};
  stop();go.disabled=true;go.textContent='Writing your 3 ideas…';out.innerHTML=`<p class="box wait">Reading ${esc(u.hostname)} and writing your ideas. This can take up to a minute.</p>`;
  try{
    const{ideas}=await api('/api/ideas',b);
    brief.set({...b,ideas});show(b,ideas);
    go.textContent='Write 3 new ideas';out.scrollIntoView({block:'start'});
  }catch(x){out.innerHTML='';go.textContent='Get my 3 ideas';bad(null,x.message)}
  go.disabled=false;
};
/* back from the order page, or the phone reloaded the tab: everything is still here */
const was=brief.get();
if(was){form.url.value=was.url;form.about.value=was.about;form.style_.value=was.style;if(was.concept==='own')form.kind.value='own';else{choose(was.concept);rail.scrollLeft=$('.pick[aria-pressed=true]').closest('.reel').offsetLeft-18}
  show(was,was.ideas)}
kind();
const s=new URLSearchParams(location.search).get('s');
if(['ig','igl','igp','fb','yt'].includes(s))$('#hook').hidden=false;
api('/api/me').then(me=>{$('#test').hidden=!me.test;if(me.user)$('#account').textContent='My videos'}).catch(()=>{});
