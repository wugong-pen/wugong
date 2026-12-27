import {registerTranslation,getLanguage,localize} from './i18n.js';
for(const [zh,en] of Object.entries({
 '貨到通知我':'Notify me when available','正在送出…':'Sending…','已登記貨到通知':'Restock request received',
 '貨到通知':'Restock notification','留下聯絡方式，商品到貨時我們會以 Email 通知您。':'Leave your contact details and we will email you when this item is back in stock.',
 '姓名':'Name','電子郵件':'Email','送出登記':'Submit request','取消':'Cancel','隱私權說明':'Privacy notice',
 '我同意提供以上資料，供貨到通知使用。':'I agree to provide these details for the restock notification.',
 '已有會員？登入後可直接登記':'Already a member? Sign in to request with one click',
 '暫時無法登記，請稍後再試，或以 LINE／Email 聯絡我們。':'Unable to submit right now. Please try again later or contact us by LINE or email.',
 '此商品目前可以訂購，請重新整理頁面。':'This item is available now. Please refresh the page.',
 '請確認姓名與電子郵件。':'Please check your name and email.','嘗試次數過多，請於 15 分鐘後再試':'Too many attempts. Please try again in 15 minutes.'
}))registerTranslation(zh,en);
const node=(tag,text='')=>{const e=document.createElement(tag);e.textContent=text;return e;},requested=new Set();
let member;
// Signed-in members request with one click; everyone else leaves a name and email first.
async function currentMember(){
 if(member===undefined){const r=await fetch('/api/member',{cache:'no-store'});if(!r.ok)throw Error();member=(await r.json()).member||null;}
 return member;
}
async function send(sku,fields){
 let r,d;try{r=await fetch('/api/restock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sku,language:getLanguage(),...fields})});d=await r.json();}catch{}
 if(!r?.ok||!d?.success){const known=[400,409,429].includes(r?.status)&&d?.error;throw Object.assign(Error(known||'暫時無法登記，請稍後再試，或以 LINE／Email 聯絡我們。'),{status:r?.status});}
}
function openForm(product,done){
 const dialog=node('dialog'),form=node('form');dialog.className='restock-dialog';
 const input=(label,name,type,max,auto)=>{const l=node('label',label),i=node('input');i.name=name;i.type=type;i.required=true;i.maxLength=max;i.autocomplete=auto;l.append(i);return l;};
 const title=node('h2','貨到通知');title.id='restock-title';dialog.setAttribute('aria-labelledby',title.id);
 const agree=node('label'),box=node('input'),privacy=node('a','隱私權說明');agree.className='restock-consent';box.type='checkbox';box.required=true;privacy.href='/privacy.html';privacy.target='_blank';privacy.rel='noopener';
 agree.append(box,node('span','我同意提供以上資料，供貨到通知使用。'),privacy);
 const trap=node('input');trap.name='website';trap.hidden=true;trap.tabIndex=-1;trap.autocomplete='off';
 const status=node('p');status.setAttribute('role','status');const actions=node('div'),submit=node('button','送出登記'),cancel=node('button','取消');actions.className='restock-actions';submit.type='submit';cancel.type='button';cancel.className='restock-cancel';actions.append(submit,cancel);
 const login=node('a','已有會員？登入後可直接登記');login.href='/member.html';
 const name=node('p',product.name);name.className='restock-product';
 form.append(title,name,node('p','留下聯絡方式，商品到貨時我們會以 Email 通知您。'),input('姓名','name','text',100,'name'),input('電子郵件','email','email',254,'email'),trap,agree,status,actions,login);dialog.append(form);document.body.append(dialog);
 cancel.onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();
 form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;status.textContent='正在送出…';
  try{const f=new FormData(form);await send(product.sku,{name:f.get('name'),email:f.get('email'),website:f.get('website'),consent:box.checked});done();dialog.close();}
  catch(error){status.textContent=error.message;submit.disabled=false;}localize(status);};
 dialog.showModal();
}
export function restockButton(product){
 const wrap=node('div'),button=node('button','貨到通知我'),status=node('p');wrap.className='restock';button.type='button';status.setAttribute('role','status');wrap.append(button,status);
 const done=()=>{requested.add(product.sku);button.disabled=true;button.textContent='已登記貨到通知';status.textContent='';};
 if(requested.has(product.sku))done();
 button.onclick=async()=>{button.disabled=true;status.textContent='';
  try{
   if(!await currentMember()){button.disabled=false;openForm(product,done);return;}
   button.textContent='正在送出…';await send(product.sku,{});done();
  }catch(error){
   button.disabled=false;button.textContent='貨到通知我';
   // The sign-in expired after the page loaded: fall back to the guest form.
   if(member&&error.status===400){member=null;openForm(product,done);return;}
   status.textContent=error.message||'暫時無法登記，請稍後再試，或以 LINE／Email 聯絡我們。';
  }};
 return wrap;
}
