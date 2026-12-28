import {conversationPanel} from './order-conversation.js';
import {loadItemTranslations,registerTranslation,translateText} from './i18n.js';
import {countryOptions} from './countries.js';
const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const next=params.get('next')==='checkout';
const loginResult=params.get('login');
if(loginResult){params.delete('login');history.replaceState(null,'',location.pathname+(params.size?'?'+params:'')+location.hash);}
$('loginNext').value=next?'checkout':'';
// Remember only the email address, explicitly opted in on this browser.
const COOKIE_LOST='帳號密碼驗證成功，但瀏覽器未保留登入狀態。若使用 Facebook 或 LINE 內建瀏覽器，請點右上角選單，選擇以 Chrome 或 Safari 開啟後重新登入。';
const loginForm=$('loginForm'),rememberLoginEmail=$('rememberLoginEmail');
if(rememberLoginEmail){
  const loginEmail=loginForm.elements.email,key='wugong.member.rememberEmail';
  try{
    const saved=localStorage.getItem(key);
    if(saved){loginEmail.value=saved;rememberLoginEmail.checked=true;}
  }catch{}
  function syncRememberedEmail(){
    try{
      const value=loginEmail.value.trim();
      if(rememberLoginEmail.checked&&value&&loginEmail.validity.valid)localStorage.setItem(key,value);
      else localStorage.removeItem(key);
    }catch{}
  }
  rememberLoginEmail.addEventListener('change',syncRememberedEmail);
  loginEmail.addEventListener('input',syncRememberedEmail);
  loginForm.addEventListener('submit',syncRememberedEmail);
}
let page=1,member=null,emailAvailable=false,authGeneration=0;
const emailLink=new URLSearchParams(location.hash.slice(1));
let emailAction=['verify','reset'].includes(emailLink.get('action'))?emailLink.get('action'):null;
const emailToken=emailLink.get('token');
if(emailAction)history.replaceState(null,'',location.pathname+location.search);
function message(value,error=false){$('message').textContent=value;$('message').classList.toggle('error',error);}
async function api(path,method='GET',data){
  const generation=authGeneration;
  const response=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined});
  const result=await response.json();
  if(!response.ok){if(response.status===401&&member&&generation===authGeneration){member=null;showAuth();}throw new Error(result.error||'暫時無法完成，請稍後再試');}return result;
}
function tab(register){$('forgotPasswordForm').hidden=true;$('loginForm').hidden=register;$('registerForm').hidden=!register;$('loginTab').setAttribute('aria-pressed',String(!register));$('registerTab').setAttribute('aria-pressed',String(register));message('');}
const announce=name=>document.dispatchEvent(new CustomEvent('memberchange',{detail:name}));
function showAuth(){authGeneration++;member=null;announce('');$('auth').hidden=false;$('account').hidden=true;$('checkoutNotice').hidden=!next;$('orders').replaceChildren();$('memberCouponList').replaceChildren();$('memberCouponStatus').textContent='';$('profileForm').reset();$('passwordForm').reset();}
async function showAccount(m){authGeneration++;member=m;announce(m.name);$('auth').hidden=true;$('account').hidden=false;$('welcome').textContent=`${m.name}，您好`;$('accountEmail').textContent=m.email;$('profileEmail').value=m.email;void loadNewsletter();void loadCoupons();void loadPhysicalCard(m.id);if(location.hash==='#memberCoupons')$('memberCoupons').scrollIntoView();$('emailStatus').textContent=m.emailVerified?'電子郵件已驗證':emailAvailable?'電子郵件尚未驗證，請查看信箱中的驗證信。':'電子郵件尚未驗證；寄信服務準備中。';$('resendVerification').hidden=m.emailVerified||!emailAvailable;$('continueCheckout').hidden=!next;for(const key of ['name','birthday','country','phone','address'])$('profileForm').elements[key].value=m[key]||'';await loadOrders(true);}
async function loadPhysicalCard(id){const status=$('physical-card-status');status.textContent='正在查詢會員卡…';try{const {card}=await api('/api/member/physical-card');if(member?.id!==id)return;$('physical-card-claim').hidden=!!card;status.textContent=card?card.card_number+'｜'+({pending:'待管理員核對',prepared:'已登錄，待隨貨寄出',active:'會員卡已啟用'})[card.state]:'目前尚未持有吾鋼會員卡';}catch(e){if(member?.id===id)status.textContent=e.message;}}
submit($('physical-card-claim'),async d=>{await api('/api/member/physical-card','POST',d);await loadPhysicalCard(member.id);message('會員卡編號已送出，待管理員核對。');});
function data(form){return Object.fromEntries(new FormData(form));}
function submit(form,action){form.addEventListener('submit',async event=>{event.preventDefault();const button=form.querySelector('button[type=submit]');button.disabled=true;message('處理中…');try{await action(data(form));}catch(error){message(error.message||'連線失敗，請稍後再試',true);}finally{button.disabled=false;}});}
function confirmPassword(d){if(d.password!==d.confirmPassword)throw new Error('兩次輸入的密碼不一致');}
for(const select of document.querySelectorAll('select[name=country]'))countryOptions(select);
for(const input of document.querySelectorAll('input[type=date]'))input.max=new Date().toISOString().slice(0,10);
$('loginTab').addEventListener('click',()=>tab(false));$('registerTab').addEventListener('click',()=>tab(true));
// Confirms that the browser sends the login cookie back. If it does not (some Facebook and LINE in-app
// browsers), signs in again with a session kept in this tab, so members can stay and shop where they are.
async function keepLogin(credentials){
  if((await api('/api/member')).member)return;
  const {sessionToken}=await api('/api/member/login','POST',{email:credentials.email,password:credentials.password,cookieless:true});
  if(window.wugongTabSession)window.wugongTabSession.set(sessionToken);
  if(!(await api('/api/member')).member)throw new Error(COOKIE_LOST);
}
submit(loginForm,async d=>{
  window.wugongTabSession?.clear();
  const result=await api('/api/member/login','POST',{email:d.email,password:d.password});emailAvailable=result.emailAvailable;
  await keepLogin(d);loginForm.elements.password.value='';
  if(next){location.assign('/checkout.html');return;}
  message('登入成功');await showAccount(result.member);
});
for(const [id,path]of [['registerForm','register']])submit($(id),async d=>{if(path==='register'){confirmPassword(d);d.newsletterConsent=d.newsletterConsent==='on';}window.wugongTabSession?.clear();const result=await api(`/api/member/${path}`,'POST',d);emailAvailable=result.emailAvailable;await keepLogin(d);$(id).reset();if(next){location.assign('/checkout.html');return;}message(path==='register'?(result.verificationSent?'帳號已建立，驗證信已寄出。請查看收件匣與垃圾郵件。':'帳號已建立，歡迎加入 WUGONG。'):'登入成功');await showAccount(result.member);});
$('forgotPassword').addEventListener('click',()=>{tab(false);$('loginForm').hidden=true;$('forgotPasswordForm').hidden=false;$('sendReset').disabled=!emailAvailable;$('mailSetupNotice').hidden=emailAvailable;});
$('backToLogin').addEventListener('click',()=>tab(false));
submit($('forgotPasswordForm'),async d=>{const result=await api('/api/member/forgot-password','POST',d);message(result.message);});
$('resendVerification').addEventListener('click',async()=>{const button=$('resendVerification');button.disabled=true;try{await api('/api/member/resend-verification','POST',{});message('驗證信已寄出，請查看收件匣與垃圾郵件。');}catch(e){message(e.message,true);}finally{button.disabled=false;}});
submit($('verifyEmailForm'),async()=>{await api('/api/member/verify-email','POST',{token:emailToken});emailAction=null;$('emailAction').hidden=true;await initialize();message('電子郵件驗證完成。');});
submit($('resetPasswordForm'),async d=>{confirmPassword(d);await api('/api/member/reset-password','POST',{token:emailToken,password:d.password});$('resetPasswordForm').reset();emailAction=null;$('emailAction').hidden=true;showAuth();tab(false);message('密碼已重設，請使用新密碼登入。');});
submit($('profileForm'),async d=>{const result=await api('/api/member','PATCH',d);member=result.member;announce(member.name);$('welcome').textContent=`${member.name}，您好`;message('會員資料已儲存');});
submit($('passwordForm'),async d=>{confirmPassword(d);await api('/api/member/password','POST',d);showAuth();tab(false);message('密碼已更新，請重新登入。');});
$('logout').addEventListener('click',async()=>{try{await api('/api/member/logout','POST',{});showAuth();tab(false);message('已安全登出');}catch(e){message(e.message,true);}});
const states={expired:'付款期限已過，庫存已釋放',test_paid:'測試付款成功（未實際收款）',payment_failed:'測試付款失敗',pending:'待確認',confirmed:'已確認',paid:'已付款',shipped:'已出貨',completed:'已完成',cancelled:'已取消'};
const payments={paypal_invoice:'海外 PayPal 人工帳單',ecpay:'綠界信用卡',ecpay_twqr:'歐付寶 TWQR',bank:'銀行轉帳',card:'信用卡',linepay:'吾鋼 LINE Pay'};
function node(tag,text,className){const el=document.createElement(tag);el.textContent=text;if(className)el.className=className;return el;}
let couponLoad=0;
async function loadCoupons(){
 const accountId=member?.id,load=++couponLoad,status=$('memberCouponStatus'),list=$('memberCouponList'),button=$('refreshCoupons');
 const current=()=>member?.id===accountId&&load===couponLoad;
 button.disabled=true;
 list.replaceChildren();
 status.textContent='正在載入優惠券…';
 try{
  const {state,automatic,offers,birthdayCoupons=[]}=await api('/api/member/coupons');
  if(!current())return;
  status.textContent='';
  const stateLabel=s=>({available:'可使用',reserved:'訂單保留中',used:'已使用',ineligible:'已有購買紀錄，不適用'})[s];
  for(const coupon of birthdayCoupons){
   const item=node('li','');const expires=new Date(coupon.ends).toLocaleString(document.documentElement.lang==='en'?'en-US':'zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
   item.append(node('strong','生日專屬優惠券｜8 折'),node('span','吾鋼與藏娥全品項，不限金額；旅鼠宅工坊與運費不適用。'),node('span',coupon.code,'birthday-coupon-code'),node('span','有效期限（台灣時間）：'+expires,'hint'),node('span',({available:'可使用',reserved:'訂單保留中',used:'已使用',expired:'已到期',inactive:'已停用'})[coupon.state],'hint'));
   if(coupon.state==='available'){const copy=node('button','複製優惠碼');copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(coupon.code);copy.textContent='已複製';}catch{copy.textContent='請手動輸入優惠碼';}};item.append(copy);}
   list.append(item);
  }
  const open=offers.filter(o=>o.active),gift=node('li',''),places=(open.length?open:offers).map(o=>[o.region==='TW'?'台灣收件':'海外收件',o.description]);
  const gifts=places.map(p=>p.join('：')).join('｜');
  registerTranslation(gifts,translateText(gifts)!==gifts?translateText(gifts):places.map(([place,item])=>translateText(place)+': '+translateText(item)).join(' | '));
  gift.append(node('strong',offers[0].title),node('span','首次購買吾鋼或藏娥商品，兩品牌合計滿 NT$500，即贈首購禮一份。'),node('span',gifts),node('span',open.length?stateLabel(state):'活動暫停','hint'));
  list.append(gift);
  for(const o of automatic){
   registerTranslation(o.title,o.english);registerTranslation(o.description,o.englishDescription);
   const places=[...(o.region==='overseas'?[]:['台灣收件：免運費']),...(o.region==='TW'?[]:['海外收件：運費折抵 NT$'+o.overseasAmount])].join('｜');
   const item=node('li','');item.append(node('strong',o.title),node('span',o.description),node('span',o.kind==='shipping'?places:o.kind==='gift'?o.gift:o.kind==='percent'?'折抵 '+o.amount+'%':'折抵 NT$'+o.amount.toLocaleString()),node('span',stateLabel(o.state),'hint'));list.append(item);
  }
 }catch{if(current())status.textContent='無法載入優惠券，請重新整理。';}
 finally{if(load===couponLoad)button.disabled=false;}
}
$('refreshCoupons').addEventListener('click',loadCoupons);
function orderCard(order){
  const card=node('article','','order');
  if(order.payment==='paypal_invoice'&&order.status==='pending'){card.append(node('p',order.invoice?'帳單已由管理員記錄寄出：'+order.invoice.invoice_number+'；付款期限：'+order.invoice.due_date+'。請查閱 '+order.email+' 的帳單郵件。':'訂單已收到，待確認商品與運費後，另寄 PayPal 帳單至 '+order.email+'。','hint'),node('p','訂單尚未付款；付款狀態須由管理員核對。逾期由管理員確認，不會自動釋出庫存。','hint'));}
  if(order.reservation_state==='held'&&order.payment!=='paypal_invoice')card.append(node('p','商品保留至 '+new Date(order.reserved_until).toLocaleString('zh-TW')+'，請於期限內開始付款。','hint'));
  if(order.reservation_state==='paying')card.append(node('p',order.payment==='linepay'?'請於付款期限內完成 LINE Pay 付款並回報交易序號；等待人工對帳期間保留庫存。':order.payment==='bank'?'匯款須於三天內完成並回報；已回報的訂單會保留庫存等待對帳。':'付款結果確認中，庫存持續保留；若已付款，系統會定期查詢結果，請勿另建訂單重複付款。','hint'));
card.append(node('h3',order.order_number),node('span',states[order.status]||'處理中','status'));
  const date=new Date(order.created_at);card.append(node('p',Number.isFinite(date.getTime())?date.toLocaleString('zh-TW'):'','hint'));
  let items=[];try{items=JSON.parse(order.items);}catch{}void loadItemTranslations(items);const list=document.createElement('ul');
  for(const item of items)list.append(node('li',`${item.product}${item.nib?' · '+item.nib:''} × ${item.quantity}`));
  card.append(list,node('p',`訂單金額 NT$${Number(order.total).toLocaleString('zh-TW')}`));
  const details=document.createElement('details');details.append(node('summary','查看收件與訂單資料'));const dl=document.createElement('dl');
  const region=new Intl.DisplayNames(['zh-Hant'],{type:'region'});
  for(const [label,value]of [['收件人',order.customer_name],['電話',order.phone],['電子郵件',order.email],['收件國家',order.shipping_country==='TW'?'台灣':region.of(order.shipping_country)],['地址',order.address],['配送方式',order.shipping],['付款方式',payments[order.payment]||order.payment],['備註',(order.note||'').includes('\n配送運費：')?'配送運費：'+order.note.split('\n配送運費：').slice(1).join('\n配送運費：'):'無']]){const detail=node('dd',value);if(['收件人','電話','電子郵件','地址','備註','想跟我們說的話'].includes(label))detail.setAttribute('translate','no');dl.append(node('dt',label),detail);}
  details.append(dl);card.append(details,conversationPanel({api,order:order.order_number}));
  if(['bank','ecpay','ecpay_twqr','linepay'].includes(order.payment)&&order.status==='pending'){
   const link=node('a',order.payment==='linepay'?'查看 LINE Pay QR Code／付款回報':order.payment==='bank'?'查看匯款資料／回報':'查看付款狀態／繼續付款');link.href='/payment-return.html?'+new URLSearchParams({order:order.order_number,provider:order.payment});card.append(link);
  }
  if(order.payment==='ecpay'&&order.status==='pending')card.append(node('p','若已完成付款，請稍後按「重新整理」查看結果，請勿重複付款。','hint'));
  const unpaidReleased=['expired','cancelled'].includes(order.status)&&order.reservation_state==='released';
  if(!order.payment_received&&(order.status==='pending'||unpaidReleased)){
    const remove=node('button','刪除訂單 / Delete order');remove.type='button';remove.setAttribute('translate','no');
    remove.onclick=async()=>{
      const en=document.documentElement.lang==='en';
      const reported=order.payment_reported||order.invoice;
      const confirmation=en?'Delete this unpaid order? It will be cancelled immediately, its items will go back on sale and coupon eligibility will be restored. This cannot be undone.'+(reported?' You have reported a payment or received an invoice: if you have paid, do not delete it; contact customer service.':' If you have already paid, do not delete it; contact customer service.'):'確認刪除未付款訂單？訂單將立即取消並從購買紀錄移除，商品會重新上架，優惠券資格也會恢復，刪除後無法復原。'+(reported?'此訂單已回報付款或已寄出帳單，若您已付款，請勿刪除並聯絡客服。':'若已付款，請勿刪除並聯絡客服。');
      if(!confirm(confirmation))return;
      remove.disabled=true;
      try{await api('/api/member/orders/delete','POST',{orderNumber:order.order_number});await loadOrders(true);void loadCoupons();message(en?'Order deleted and cancelled. Please do not pay for it.':'訂單已刪除並取消，請勿再付款。');}
      catch(e){remove.disabled=false;message(e.message,true);}
    };card.append(remove);
  }
  return card;
}
async function loadOrders(reset=false){
  const button=$('moreOrders');button.disabled=true;$('refreshOrders').disabled=true;
  try{if(reset)page=1;const result=await api(`/api/member/orders?page=${page}`);if(reset)$('orders').replaceChildren();for(const order of result.orders)$('orders').append(orderCard(order));if(page===1&&!result.orders.length)$('orders').append(node('p','目前還沒有購買紀錄。登入後建立的訂單會顯示於此。','empty'));button.hidden=!result.hasMore;page++;}
  catch(e){message(e.message,true);}finally{button.disabled=false;$('refreshOrders').disabled=false;}
}
$('moreOrders').addEventListener('click',()=>loadOrders());$('refreshOrders').addEventListener('click',()=>loadOrders(true));
async function initialize(){try{const result=await api('/api/member');emailAvailable=result.emailAvailable;message('');if(emailAction){$('auth').hidden=true;$('account').hidden=true;$('emailAction').hidden=false;$('verifyEmailForm').hidden=emailAction!=='verify';$('resetPasswordForm').hidden=emailAction!=='reset';return;}if(result.member){if(loginResult==='ok'&&next){location.replace('/checkout.html');return;}await showAccount(result.member);if(loginResult==='ok'&&member)message('登入成功');}else{showAuth();if(loginResult==='ok'){message(COOKIE_LOST,true);}else if(loginResult==='invalid')message('電子郵件或密碼不正確',true);else if(loginResult==='limited')message('登入嘗試過多，請稍候 15 分鐘再試',true);else if(loginResult==='error')message('目前無法登入，請稍後再試',true);}}catch(e){message('無法載入會員資料，請重新整理後再試。',true);}}
window.addEventListener('pageshow',e=>{if(e.persisted)initialize();});
initialize();
// Support tool: open /member#cookie-check in the browser with the problem and send us the result.
if(location.hash==='#cookie-check')void(async()=>{
  const yes=v=>v?'OK':'FAIL',storage=name=>{try{window[name].setItem('wugong-check','1');const ok=window[name].getItem('wugong-check')==='1';window[name].removeItem('wugong-check');return ok;}catch{return false;}};
  let result;
  try{
    await api('/api/member/cookie-check');const r=await api('/api/member/cookie-check');
    document.cookie='wugong_js_check=1; path=/; max-age=60';
    result=['navigator.cookieEnabled: '+yes(navigator.cookieEnabled),'Set-Cookie __Host-: '+yes(r.host),'Set-Cookie plain: '+yes(r.plain),'document.cookie: '+yes(document.cookie.includes('wugong_js_check=1')),'sessionStorage: '+yes(storage('sessionStorage')),'localStorage: '+yes(storage('localStorage')),r.origin,r.userAgent].join('\n');
  }catch(e){result='FAIL: '+e.message;}
  const box=document.createElement('pre');box.setAttribute('translate','no');box.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px';box.textContent=result;$('message').after(box);
})();

async function loadNewsletter(){
 $('saveNewsletter').disabled=true;
 try{const d=await api('/api/member/newsletter');$('newsletterEnabled').checked=d.enabled;$('newsletterStatus').textContent=d.enabled?'已選擇訂閱 / Subscribed':'尚未訂閱 / Not subscribed';$('saveNewsletter').disabled=false;}
 catch(e){$('newsletterStatus').textContent='無法載入訂閱設定，請重新整理。 / Unable to load preferences. Please refresh.';}
}
$('newsletterForm').addEventListener('submit',async e=>{
 e.preventDefault();$('saveNewsletter').disabled=true;
 try{const d=await api('/api/member/newsletter','POST',{enabled:$('newsletterEnabled').checked});$('newsletterStatus').textContent=d.enabled?'已儲存訂閱設定 / Subscription saved':'已取消活動電子報 / Unsubscribed from news and events';}
 catch(e){$('newsletterStatus').textContent=e.message;}finally{$('saveNewsletter').disabled=false;}
});
