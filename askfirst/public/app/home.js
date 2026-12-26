import{$,about,api,site,store,wa}from'./common.js';
import{makeFlow}from'./flow.js';
const main=$('main'),form=$('#form'),box=$('#flow'),err=$('#err');
let me=null;

const picking=on=>{main.classList.toggle('picking',on);form.hidden=on;if(!on)box.innerHTML='';scrollTo(0,0)};
const bad=(el,text)=>{err.textContent=text;el.setAttribute('aria-invalid','true');el.focus()};
const flow=makeFlow(box,{
  needEmail:()=>!me?.user,
  done:key=>{location.href='/my'+(key?'#'+key:'')},
  back:e=>{picking(false);if(!e)return;
    if(e.code==='cant_read'){$('#aboutLabel').textContent='What does your product do?';form.about.placeholder='It reminds clients to pay';bad(form.about,e.message)}else bad(form.url,e.message)}});

const talk=()=>{$('#talk').innerHTML='Rather talk on WhatsApp? '+wa('home',about(site(form.url.value)?.href,form.about.value.trim()))};
form.addEventListener('input',e=>{e.target.removeAttribute('aria-invalid');err.textContent='';talk()});talk();
form.onsubmit=e=>{e.preventDefault();
  const u=site(form.url.value);
  if(!u)return bad(form.url,'Type your website, like yourapp.com.');
  picking(true);flow.ask(u.href,form.about.value.trim());
};

/* our example: moves silently on screen, a tap starts it again with sound */
const demo=$('#demo video'),label=$('#demo span');
const light=matchMedia('(prefers-reduced-motion: reduce)').matches||navigator.connection?.saveData;
if(!light)new IntersectionObserver(([e])=>{if(!e.isIntersecting){demo.pause();return}if(!demo.src)demo.src=demo.dataset.src;demo.play().catch(()=>{})},{threshold:.4}).observe(demo);
$('#demo').onclick=()=>{if(!demo.src)demo.src=demo.dataset.src;demo.muted=!demo.muted;if(!demo.muted)demo.currentTime=0;demo.play().catch(()=>{});label.textContent=demo.muted?'▶ Sound on':'Sound off'};

/* one visit per tab, a plain count. Our own devices open /?team=1 once and are never counted */
try{const q=new URLSearchParams(location.search),s=q.get('s');if(q.has('team'))localStorage.setItem('af_team','1');
  if(!localStorage.getItem('af_team')&&!sessionStorage.getItem('af_v')){sessionStorage.setItem('af_v','1');navigator.sendBeacon('/api/event',JSON.stringify({e:'visit',s:/^[a-z0-9-]{1,12}$/.test(s||'')?s:'direct'}))}}catch(e){}

me=await api('/api/me').catch(()=>null);
if(me){$('#test').hidden=!me.test;if(me.user){$('#account').textContent='My videos';$('#account').href='/my'}}
/* the phone reloaded the tab, or they came back tomorrow: the ideas are still here */
const was=store.get();
if(was?.ideas&&!form.url.value){form.url.value=was.url;form.about.value=was.about;talk();picking(true);flow.show(was)}
