(function(){
"use strict";
const $=s=>document.querySelector(s);
const {STYLES,styleOf,chips,api,readLink,brandFrom,normalise,host,demo}=window.AFC;
const player=window.AFFilm.player($('#view'),{playButton:$('#play'),soundButton:$('#sound')});
const calm=matchMedia('(prefers-reduced-motion: reduce)');
let brand=demo(),link='',reqId=0;
$('#styles').innerHTML=chips('style','2d');
const style=()=>document.querySelector('input[name=style]:checked').value;
const goal=()=>document.querySelector('input[name=goal]:checked').value;
function say(text,bad){const s=$('#status');s.textContent=text;s.classList.toggle('err',!!bad)}
function cta(){
  $('#get').href='/create?'+new URLSearchParams({url:link,style:style(),goal:goal()});
}
async function show(keepTime){
  const s=styleOf(style());
  await player.set({brand,style:s.id==='3d'?'3d':'2d',clip:null},{keepTime});
  $('#stylenote').textContent=s.ai?`${s.label}: an AI-generated 5 s opening clip is made after you sign up. The preview shows the product film that follows it.`:'';
  if(link)$('#badge').textContent=s.ai?'Preview: the product film only':'Preview of your video';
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
  player.reading(domain);
  $('#badge').textContent='';$('#pick').hidden=true;$('#go').disabled=true;say('Reading '+domain+'…');
  $('#url').blur();if(innerWidth<900)$('.stage').scrollIntoView({behavior:calm.matches?'auto':'smooth',block:'start'});
  const started=performance.now();let data=null,err='';
  try{data=await readLink(u.href)}catch(e){err=e.code==='network'||e.status?e.message:''}
  await new Promise(res=>setTimeout(res,Math.max(0,(calm.matches?0:1500)-(performance.now()-started))));if(id!==reqId)return;
  const next=await brandFrom(data||{},domain,!!data);if(id!==reqId)return;
  brand=next;link=u.href;document.body.classList.add('made');
  await show(false);if(id!==reqId)return;
  $('#go').disabled=false;$('#pick').hidden=false;
  if(data)say('');else say((err?err+' ':'We could not read that link. ')+'You can still make the video and type your own words.',true);
  if(innerWidth<900)setTimeout(()=>$('.stage').scrollIntoView({behavior:calm.matches?'auto':'smooth',block:'start'}),60);
};
$('#try').onclick=e=>{e.preventDefault();scrollTo({top:0,behavior:calm.matches?'auto':'smooth'});$('#url').focus({preventScroll:true})};
api('/api/me').then(me=>{$('#test').hidden=!me.test;if(me.user){$('#account').textContent='My videos';$('#account').href='/create';
  /* don't promise "free" to someone who has had it */
  if(me.freeLeft===0||(me.plan&&me.plan.active)){$('#get').textContent='Make this video';$('#pick .note.center').textContent='You will see it on your account.'}}}).catch(()=>{});
const back=new URLSearchParams(location.search).get('login');
if(back){say('Google sign-in did not work. Use email instead: tap Log in.',true);history.replaceState({},'','/')}
window.AF={player,get brand(){return brand},show(t){player.show(t)}};
player.set({brand,style:'2d',clip:null}).then(()=>{if(calm.matches)player.show(1.3)});
})();
