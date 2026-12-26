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
/* the one other way to reach us: WhatsApp. The text always starts with "Hi, AskFirst video" so we can find it. Never put an email in it */
export const WA='61420979331';
export const about=(url,rest='')=>`Hi, AskFirst video${url?' for '+host(url):''}: ${rest}`;
export const wa=(place,text,words='Message our CEO')=>`<a class="wa" data-wa="${place}" href="https://wa.me/${WA}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${words}</a>`;
addEventListener('click',e=>{const a=e.target.closest?.('[data-wa]');
  try{if(a&&!localStorage.getItem('af_team'))navigator.sendBeacon('/api/event',JSON.stringify({e:'wa',s:a.dataset.wa}))}catch(x){}});
export const scenes=i=>`<ol>${i.scenes.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`;
