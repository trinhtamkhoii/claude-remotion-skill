/* The order: 3 ideas, pick one or say what to change, done. Used on the home page and on the private page.
   Every way it can fail ends in something the visitor can still do. */
import{$,about as hi,esc,api,store,host,wa,scenes}from'./common.js';
const EMAIL=`<label class="f">Your email, for your video<input class="in" name="email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="254" placeholder="you@yourapp.com"></label>`;
const AGREE=' By continuing you agree to the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.';

/* opts: needEmail() · two() · done(key) after an order · back(error?) to the website box */
export function makeFlow(box,{needEmail,two=()=>null,done,back}){
  const err=()=>$('.err',box);
  async function ask(url,about,change='',before=''){
    box.innerHTML=`<p class="card wait" role="status">Reading ${esc(host(url))} and writing 3 ideas. About 10 seconds.</p>`;
    try{
      const r=await api('/api/ideas',{url,about,...(change&&{change,prev:before})});
      const s={url,about,id:r.id,ideas:r.ideas,pick:0};store.set(s);show(s);
    }catch(e){
      if(e.code==='cant_read'||e.code==='bad_url')back(e);
      else if(e.code==='refused')refused(e.message,url);
      else byHand(url,about,e.message);
    }
  }
  /* one order, from a tap on the form's button */
  async function send(form,body){
    const email=form.email?.value.trim(),b=$('.btn:not([type=button])',form),was=b.textContent;
    if(form.email&&!/^\S+@\S+\.\S+$/.test(email)){err().textContent='Type your email, so the video is yours.';form.email.focus();return}
    err().textContent='';b.disabled=true;b.textContent='Sending…';
    try{const r=await api('/api/orders',{...body,email});store.clear();try{sessionStorage.setItem('af_new','1')}catch(e){}done(r.key)}
    catch(e){
      b.disabled=false;b.textContent=was;
      const more=e.code==='need_plan'?(needEmail()?' Ordered before? <a href="/my">Open your videos</a>. Or <a href="/?buy=pack10">buy Starter now</a>.':' <a href="/my?plan">See prices</a>')
        :e.code==='slow_down'?' Your ideas are saved on this device. Try again tomorrow.'
        :e.code==='stale'?' Press “New ideas”.':' Please try again.';
      err().innerHTML=esc(e.message)+more;
    }
  }
  function show(s){
    const t=needEmail()?null:two();
    box.innerHTML=`<div class="head"><h2>3 ideas for ${esc(host(s.url))}</h2><button type="button" class="link" data-back>Start over</button></div>
      <form novalidate><div class="ideas">${s.ideas.map((i,n)=>`<label class="idea"><input type="radio" name="pick" value="${n}"${n==s.pick?' checked':''}><span><b>${esc(i.title)}</b>${scenes(i)}</span></label>`).join('')}</div>
      <div class="card send">
        ${needEmail()?EMAIL:''}${t?`<label class="two-up"><input type="checkbox" name="two"${t.on?' checked':''}> Two openings to test (uses 2 videos)</label>`:''}<p class="err" role="alert"></p>
        <button class="btn">${needEmail()?'Make my free video':'Make this video'}</button>
        <p class="fine">${needEmail()?'Free, no card. ':''}Ready in about 3 days.${needEmail()?AGREE:''}</p>
        <label class="f change">Want something different?<span class="row"><input class="in" name="change" maxlength="200" placeholder="Make it funnier"><button type="button" class="btn light" data-new>New ideas</button></span></label>
        <p class="talk"></p>
      </div></form>`;
    const form=$('form',box),talk=()=>{$('.talk',box).innerHTML='Rather talk on WhatsApp? '+wa('ideas',hi(s.url,s.ideas[s.pick]?.title))};talk();
    form.onchange=e=>{if(e.target.name==='pick'){s.pick=+e.target.value;store.set(s);talk()}};
    $('[data-new]',box).onclick=()=>ask(s.url,s.about,form.change.value.trim()||'Something clearly different.',s.id);
    $('[data-back]',box).onclick=()=>{store.clear();back()};
    form.change.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('[data-new]',box).click()}};
    form.onsubmit=e=>{e.preventDefault();send(form,{brief:s.id,pick:s.pick,change:form.change.value.trim(),two:form.two?.checked})};
  }
  /* the AI is down or today's ideas are used up: we take the website and write the idea when we make the video */
  function byHand(url,about,why){
    box.innerHTML=`<form class="card" novalidate><h2>We’ll write your idea for you</h2><p class="say"><b>${esc(host(url))}</b>: ${esc(why)} ${needEmail()?'Leave your email and':'Send it and'} we’ll write the idea and make your video with AI tools.</p>
      ${needEmail()?EMAIL:''}<p class="err" role="alert"></p><button class="btn">Send my website</button><p class="fine">${needEmail()?'Your first video is free.'+AGREE:''}</p>
      <p class="two"><button type="button" class="link" data-again>Try again</button><button type="button" class="link" data-back>Start over</button></p><p class="talk">Rather talk on WhatsApp? ${wa('byhand',hi(url,about))}</p></form>`;
    const form=$('form',box);
    $('[data-again]',box).onclick=()=>ask(url,about);
    $('[data-back]',box).onclick=()=>back();
    form.onsubmit=e=>{e.preventDefault();send(form,{url,about})};
  }
  function refused(why,url){
    box.innerHTML=`<div class="card"><h2>${esc(why)}</h2><p class="say">Think that’s wrong? ${wa('refused',hi(url,'please look at my website'))}</p><button type="button" class="btn" data-back>Try another website</button></div>`;
    $('[data-back]',box).onclick=()=>back();
  }
  return{ask,show};
}
