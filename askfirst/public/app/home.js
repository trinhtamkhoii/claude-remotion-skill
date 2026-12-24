(function(){
"use strict";
const $=s=>document.querySelector(s);
const {OPENINGS,openingOf,STORIES,TEMPLATES,storyBrand,lookOf,hookFor,openTile,api,readLink,brandFrom,normalise,host,demo,inApp,outNote}=window.AFC;
const player=window.AFFilm.player($('#view'),{playButton:$('#play'),soundButton:$('#sound')});
const calm=matchMedia('(prefers-reduced-motion: reduce)');
let brand=demo(),link='',reqId=0,shown=0,tale=TEMPLATES.includes('story-mess')?'story-mess':TEMPLATES[0];
const smooth=()=>calm.matches?'auto':'smooth';
/* came from a reel: answer its "comment FREE" */
if(['ig','igl','igp','fb','yt'].includes(new URLSearchParams(location.search).get('s')))$('#hook').hidden=false;
if(inApp)$('#out').innerHTML=outNote(location.href);
/* the gallery: one key per style, in the order shown. Words for openings and stories are in common.js, where a story is also switched on. */
const GALLERY=['open:button','story-mess','open:drop','open:marbles','story-button','open:domino','open:wheel','story-feature','open:wall','3d','2d'];
const MOTION={'3d':{name:'3D motion',line:'Your page, filmed in 3D',tags:'3d'},'2d':{name:'2D motion',line:'Your page, in crisp 2D',tags:'2d'}};
function card(k){
  const o=openingOf(k.slice(5)),s=STORIES.find(s=>s.id===k),x=o||s||MOTION[k];if(s&&!s.on||k==='2d'&&TEMPLATES.length)return''; /* with stories on, "2d" is the story animation */
  const media=o?'open-'+o.id:s?k:'tool'+k;
  return`<figure class="open" data-tags="${x.tags}"><button type="button" class="see" aria-label="Pause or play: ${x.name}"><video muted loop playsinline preload="none" aria-hidden="true" data-src="/app/media/${media}.mp4" poster="/app/media/${media}.jpg"></video></button><figcaption><b>${x.name}</b><small>${x.line}</small></figcaption><button type="button" class="use" data-use="${s?'2d':k}"${s?` data-story="${k}"`:''} aria-label="Use this style: ${x.name}">Use this style</button></figure>`;
}
$('.opens').innerHTML=GALLERY.map(card).join('');
/* the picker, drawn live in the visitor's own brand. A story gives three versions to choose from after sign-up, so it is one choice here */
const PICKS=OPENINGS.map(o=>['open:'+o.id,o.name]);PICKS.splice(TEMPLATES.length?0:1,0,['2d',TEMPLATES.length?'Story animation':'2D motion']);PICKS.push(['3d','3D motion']);
const storyOf=(b,id)=>storyBrand(b,{hook:hookFor(id,b)},{template:id});
$('#styles').innerHTML=PICKS.map(([v,n],i)=>`<label class="tile"><input type="radio" name="style" value="${v}"${i?'':' checked'}><canvas width="216" height="384" aria-hidden="true"></canvas><b>${n}</b></label>`).join('');
let live=[];
async function repaint(b){
  live.forEach(h=>h.dispose());live=[];
  for(const l of document.querySelectorAll('.tile')){const v=l.querySelector('input').value,c=l.querySelector('canvas'),o=lookOf(v);
    if(o.opening){live.push(openTile(c,o.opening,Promise.resolve(b),' '));continue}
    try{const x=o.style==='2d'?await storyOf(b,tale):b,e=window.AFEngine.create(c);if(o.style==='3d')await e.load3d();if(await e.setBrand(x))e.seek(4.6,o.style);e.dispose()}catch(e){console.warn('preview',e)}
    if(b!==brand)return}
}
const style=()=>document.querySelector('input[name=style]:checked').value;
const goal=()=>document.querySelector('input[name=goal]:checked').value;
function say(text,bad){const s=$('#status');s.textContent=text;s.classList.toggle('err',!!bad)}
function cta(){
  const o=lookOf(style()),q={url:link,style:o.style,goal:goal()};if(o.opening)q.opening=o.opening;$('#get').href='/create?'+new URLSearchParams(q);
  const c=$('.copylink');if(c&&link)c.dataset.url=$('#get').href; /* the other browser starts from their choice */
}
async function show(keepTime){
  const o=lookOf(style()),my=++shown,b=o.style==='2d'?await storyOf(brand,tale):brand;if(my!==shown)return;
  await player.set({brand:b,style:o.style,opening:o.opening,hook:o.opening?hookFor(o.opening,brand):b.hook||'',clip:null},{keepTime});
  if(link)$('#badge').textContent=o.opening&&!player.spec.opening?'This device cannot draw the 3D opening':'Your preview';
  cta();
}
$('#styles').onchange=()=>show(false);
document.querySelectorAll('input[name=goal]').forEach(r=>r.onchange=cta);
$('#form').onsubmit=async ev=>{
  ev.preventDefault();
  const raw=$('#url').value,u=normalise(raw),field=$('.field');
  if(!u){field.classList.add('bad');$('#url').setAttribute('aria-invalid','true');say('That does not look like a link. Try something like yourapp.com',true);$('#url').focus();return}
  field.classList.remove('bad');$('#url').removeAttribute('aria-invalid');u.input=raw.trim();
  const id=++reqId,domain=host(u);
  $('.stage').hidden=false;document.body.classList.add('made');
  player.reading(domain);
  $('#badge').textContent='';$('#pick').hidden=true;$('#go').disabled=true;say('Reading '+domain+'…');
  $('#url').blur();if(innerWidth<700)$('.stage').scrollIntoView({behavior:smooth(),block:'start'});
  const started=performance.now();let data=null,err='';
  try{data=await readLink(u.href)}catch(e){err=e.code==='network'||e.status?e.message:''}
  await new Promise(res=>setTimeout(res,Math.max(0,(calm.matches?0:1500)-(performance.now()-started))));if(id!==reqId)return;
  const next=await brandFrom(data||{},domain,!!data);if(id!==reqId)return;
  brand=next;link=u.href;repaint(brand);
  await show(false);if(id!==reqId)return;
  $('#go').disabled=false;$('#pick').hidden=false;
  if(data)say('');else say((err?err+' ':'We could not read that link. ')+'You can still make the video and type your own words.',true);
  if(innerWidth<700)setTimeout(()=>$('.stage').scrollIntoView({behavior:smooth(),block:'start'}),60);
};
const toLink=()=>{scrollTo({top:0,behavior:smooth()});$('#url').focus({preventScroll:true})};
/* "Use this style" under a demo: pick it, then ask for the link or show it at once */
document.querySelectorAll('.use').forEach(b=>b.onclick=()=>{
  const i=document.querySelector(`input[name=style][value="${b.dataset.use}"]`);i.checked=true;if(b.dataset.story)tale=b.dataset.story;
  if(link){show(false);$('.stage').scrollIntoView({behavior:smooth(),block:'start'});return}
  say(`${b.closest('figure').querySelector('b').textContent} picked. Paste your link to see it with your brand.`);toLink();
});
$('#try').onclick=e=>{e.preventDefault();toLink()};
document.querySelectorAll('.goal').forEach(b=>b.onclick=()=>{
  document.querySelector(`input[name=goal][value=${b.dataset.goal}]`).checked=true;cta();
  say(`${b.dataset.name}: made as ${b.dataset.goal==='ad'?'an ad':'an organic post'}. Paste your link, then edit any line.`);toLink();
});
api('/api/me').then(me=>{$('#test').hidden=!me.test;
  if(me.user){$('#account').textContent='My videos';$('#account').href='/create';
  /* don't promise "free" to someone who has had it */
  if(me.freeLeft===0||(me.plan&&me.plan.active)){$('#get').textContent='Make this video';$('#free').textContent='You will see it on your account.'}}}).catch(()=>{});
window.AF={player,get brand(){return brand},show(t){player.show(t)}};

/* moving work: the still is there before you reach it, the clip loads only once half of it is on screen; it stops when it leaves */
const still=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){const v=e.target;if(!v.poster)v.poster=v.dataset.poster;still.unobserve(v)}}),{rootMargin:'800px 0px'});
const near=new IntersectionObserver(es=>es.forEach(e=>{
  const v=e.target;v.seen=e.isIntersecting;
  if(!v.seen){v.pause();return}
  if(e.intersectionRatio>=.5&&!calm.matches&&!v.held)play(v);
}),{threshold:[.01,.5]});
function play(v){if(!v.src)v.src=v.dataset.src;v.play().catch(()=>{})}
document.querySelectorAll('video[data-src]').forEach(v=>{v.muted=true;still.observe(v);near.observe(v)});
/* tap to pause or play (and the only way to start one when motion is reduced) */
document.querySelectorAll('.clip button,.demo button,.see').forEach(b=>b.onclick=()=>{const v=b.firstElementChild;v.held=!v.paused;v.held?v.pause():play(v)});
$('.filters').onclick=e=>{const b=e.target.closest('button');if(!b)return;
  document.querySelectorAll('.filters button').forEach(x=>x.setAttribute('aria-pressed',x===b));
  document.querySelectorAll('.open').forEach(c=>c.hidden=!!b.dataset.f&&!c.dataset.tags.split(' ').includes(b.dataset.f));
};
})();
