/* Shared by the two pages. */
export const $=(s,r=document)=>r.querySelector(s);
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* returns JSON or throws {message, code} */
export async function api(path,body){
  let r;
  try{r=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(60000),...(body&&{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})})}
  catch(e){throw Object.assign(new Error('No connection. Check your internet and try again.'),{code:'network'})}
  const j=await r.json().catch(()=>null);
  if(!r.ok||!j)throw Object.assign(new Error((j&&j.error)||'Something went wrong on our side. Please try again.'),{code:j&&j.code});
  return j;
}
/* what they chose, kept in this tab until it is ordered */
export const brief={
  get(){try{return JSON.parse(sessionStorage.getItem('af_brief'))}catch(e){return null}},
  set(b){try{sessionStorage.setItem('af_brief',JSON.stringify(b))}catch(e){}},
  clear(){try{sessionStorage.removeItem('af_brief')}catch(e){}}};
export const site=v=>{v=v.trim();try{const u=new URL(/^https?:\/\//i.test(v)?v:'https://'+v);return/\.[^.\s]{2,}$/.test(u.hostname)&&!u.username?u:null}catch(e){return null}};
export const scenes=i=>`<ol>${i.scenes.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`;
export const ideaHtml=i=>`<h2>${esc(i.title)}</h2>${scenes(i)}`;
