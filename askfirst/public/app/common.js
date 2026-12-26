/* Shared by the two pages. */
export const $=(s,r=document)=>r.querySelector(s);
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* returns JSON or throws {message, code} */
export async function api(path,body){
  let r;
  try{r=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(60000),...(body&&{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})})}
  catch(e){throw Object.assign(new Error('No connection. Check your internet and try again.'),{code:'network'})}
  const j=await r.json().catch(()=>null);
  if(!r.ok||!j)throw Object.assign(new Error((j&&j.error)||'Something went wrong on our side.'),{code:j&&j.code});
  return j;
}
/* the ideas they were shown stay on this device until they order */
export const store={
  get(){try{return JSON.parse(localStorage.getItem('af_ideas'))}catch(e){return null}},
  set(v){try{localStorage.setItem('af_ideas',JSON.stringify(v))}catch(e){}},
  clear(){try{localStorage.removeItem('af_ideas')}catch(e){}}};
export const site=v=>{v=v.trim();try{const u=new URL(/^https?:\/\//i.test(v)?v:'https://'+v);return/\.[^.\s]{2,}$/.test(u.hostname)&&!u.username?u:null}catch(e){return null}};
export const host=u=>new URL(u).hostname.replace(/^www\./,'');
/* the quick way to reach us: WhatsApp. The text always starts with "Hi, AskFirst video" so we can find it. Never put an email in it */
export const WA='61420979331';
export const about=(url,rest='')=>`Hi, AskFirst video${url?' for '+host(url):''}: ${rest}`;
export const wa=(place,text,words='Message our CEO',look='wa')=>`<a class="${look}" data-wa="${place}" href="https://wa.me/${WA}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${words}</a>`;
addEventListener('click',e=>{const a=e.target.closest?.('[data-wa]');
  try{if(a&&!localStorage.getItem('af_team'))navigator.sendBeacon('/api/event',JSON.stringify({e:'wa',s:a.dataset.wa}))}catch(x){}});
/* every official way to reach us, at the bottom of each page */
const icon=d=>`<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const us=$('#us');
if(us)us.innerHTML=wa('footer',about(),icon('<path d="M3.5 20.5l1.3-4.3a8.5 8.5 0 1 1 3.1 3z"/><path d="M9.3 8c-.9 3.1 3.5 7.5 6.7 6.7l.3-1.7-2-1-.9.8a5.5 5.5 0 0 1-2.2-2.2l.8-.9-1-2z"/>')+'WhatsApp')+[
  ['https://www.instagram.com/askfirst.now/','Instagram','<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M16.9 7.1h.01"/>'],
  ['https://www.facebook.com/profile.php?id=61597162693036','Facebook','<path d="M14 21v-7.5h2.8l.5-3.3H14V8.3c0-1 .5-1.7 1.7-1.7h1.7V3.7c-3.9-.8-6.9.6-6.9 4.2v2.3H7.7v3.3h2.8V21z"/>'],
  ['https://www.youtube.com/@askfirstnow','YouTube','<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10.3 9.3v5.4l4.6-2.7z"/>'],
  ['mailto:askfirsthelp@gmail.com','Email','<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M4 7l8 6 8-6"/>'],
].map(([u,n,d])=>`<a href="${u}"${u.startsWith('http')?' target="_blank" rel="noopener"':''}>${icon(d)}${n}</a>`).join('');
/* the bundles (plans.json): call offer() once before using OFFER, price() or firstMonth(). founding and credit = /api/me */
export let OFFER;
export const offer=async()=>OFFER||=await fetch('/app/plans.json').then(r=>{if(!r.ok)throw new Error('Something went wrong on our side.');return r.json()});
export const per=p=>p.monthly?' a month':' once';
export const price=(id,founding)=>{const p=OFFER.plans[id];return founding?`<s>US$${p.regular/100}</s> <b>US$${p.founding/100}</b>`:`<b>US$${p.regular/100}</b>`};
/* what a monthly plan costs today when a bought pack comes off it */
export const firstMonth=(id,founding,credit)=>{const p=OFFER.plans[id];return credit&&p.monthly?`US$${((founding?p.founding:p.regular)-credit.off)/100} the first month`:''};
/* two openings to test come with the monthly plans; on by default with 60 a month */
export const two=p=>p?.sub&&p.left>1?{on:p.sub.n>=60}:null;
export const scenes=i=>`<ol>${i.scenes.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`;
