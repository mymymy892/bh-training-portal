/* "Need help?" button for every family page. The message goes to Benevolent House and shows on the Staff Dashboard.
   Works signed in, or from a reference or questionnaire link (the link's token identifies who is asking). */
(function(){
if(window.__bhHelp)return;window.__bhHelp=1;
const css=`@media print{.bhh-btn,.bhh-back{display:none!important}}.bhh-btn{position:fixed;right:16px;bottom:16px;z-index:60;background:#2E7D4F;color:#fff;border:2px solid #1F5C39;border-radius:999px;padding:10px 16px;font:700 15px Arial,Helvetica,sans-serif;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.18)}
@media(max-width:760px){.bhh-btn{bottom:78px;right:12px;padding:9px 14px}}
.bhh-back{position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:70;display:flex;align-items:flex-end;justify-content:flex-end;padding:16px}
.bhh-box{background:#fff;border-radius:16px;max-width:420px;width:100%;padding:18px 20px;font:16px/1.5 Arial,Helvetica,sans-serif;color:#2B2320;box-shadow:0 10px 30px rgba(0,0,0,.25)}
.bhh-box h2{margin:0 0 6px;color:#5E3920;font-size:1.2rem}.bhh-box textarea,.bhh-box input{width:100%;box-sizing:border-box;font:inherit;padding:10px;border:1px solid #c9c2b4;border-radius:9px;margin:6px 0}
.bhh-box textarea{min-height:110px}.bhh-row{display:flex;gap:8px;justify-content:flex-end;margin-top:8px}.bhh-row button{font:700 15px Arial;border-radius:9px;padding:9px 16px;cursor:pointer;border:2px solid #2E7D4F}
.bhh-go{background:#2E7D4F;color:#fff}.bhh-x{background:#fff;color:#226040}.bhh-err{color:#B23A3A;font-size:.9rem}.bhh-small{font-size:.88rem;color:#6B5F58}`;
const st=document.createElement("style");st.textContent=css;document.head.appendChild(st);
const b=document.createElement("button");b.className="bhh-btn";b.type="button";b.textContent="Need help?";b.setAttribute("aria-haspopup","dialog");
const token=(new URLSearchParams(location.search).get("t")||"").toLowerCase();
b.onclick=async()=>{let signed=false;try{signed=!!(window.BHC&&BHC.available()&&await BHC.session())}catch(e){}
 const back=document.createElement("div");back.className="bhh-back";back.innerHTML=`<div class="bhh-box" role="dialog" aria-modal="true" aria-labelledby="bhhT"><h2 id="bhhT">How can we help?</h2>
 <p class="bhh-small" style="margin:0 0 6px">Tell us what you need, or what is not working. It goes straight to Benevolent House, and we will get back to you. For anything urgent, call (214) 774-4871, answered 24 hours a day.</p>
 ${signed?"":`<input id="bhhN" placeholder="Your name" autocomplete="name"><input id="bhhE" type="email" placeholder="Your email" autocomplete="email">`}
 <textarea id="bhhM" placeholder="For example: the video will not play, or I am not sure what to upload here"></textarea><div class="bhh-err" id="bhhR" role="alert"></div>
 <div class="bhh-row"><button class="bhh-x" type="button" id="bhhC">Cancel</button><button class="bhh-go" type="button" id="bhhS">Send</button></div></div>`;
 document.body.appendChild(back);const m=back.querySelector("#bhhM");m.focus();
 const close=()=>back.remove();back.querySelector("#bhhC").onclick=close;back.onclick=e=>{if(e.target===back)close()};back.onkeydown=e=>{if(e.key==="Escape")close()};
 back.querySelector("#bhhS").onclick=async()=>{const er=back.querySelector("#bhhR");er.textContent="";const msg=m.value.trim();if(msg.length<3){er.textContent="Please tell us what you need help with.";return}
  const nm=back.querySelector("#bhhN"),em=back.querySelector("#bhhE");if(!signed&&!token&&(!em||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em.value.trim()))){er.textContent="Please add your email so we can answer you.";return}
  const s=back.querySelector("#bhhS");s.disabled=true;s.textContent="Sending…";
  try{const{error}=await BHC.client().rpc("help_submit",{p_message:msg,p_page:(location.pathname+location.hash).slice(0,300),p_browser:navigator.userAgent.slice(0,300),p_name:nm?nm.value.trim()||null:null,p_email:em?em.value.trim()||null:null,p_token:token||null});if(error)throw error;
   back.querySelector(".bhh-box").innerHTML=`<h2>Thank you</h2><p>We received your message and will get back to you soon. For anything urgent, call (214) 774-4871.</p><div class="bhh-row"><button class="bhh-go" type="button">Close</button></div>`;back.querySelector(".bhh-go").onclick=close}
  catch(x){s.disabled=false;s.textContent="Send";er.textContent=(x.message||"That did not send.")+" You can also call (214) 774-4871."}}};
const add=()=>document.body.appendChild(b);document.readyState==="loading"?document.addEventListener("DOMContentLoaded",add):add();
})();
