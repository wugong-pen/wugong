import {memberBirthdayCoupons,queueBirthdayGreetings,birthdayUnsubscribe} from './birthday-coupons.js';
import {queueInquiry,listInquiries,queueRestock} from './order-notifications.js';
import {manageLogistics,logisticsNotify} from './logistics.js';
import {liveEnabled,liveSchema,reportBank,confirmBank,reportLinePay,confirmLinePay} from './live-payments.js';
import {newsletterSchema,newsletterPreferenceStatement,memberNewsletter,manageNewsletters,prepareNewsletterDeliveries,newsletterUnsubscribe} from './newsletter-store.js';
import {listGuides,manageGuides} from './nib-guide-store.js';
import {orderConversation,memberDeletePayload,annualUnsubscribe,queueNewYearGreetings,queueNewYearPreview,memberEmailPayload,queueBuyerEmailPreviews,factoryDateForOrder,buyerNotificationStatement,shipmentNotification,notificationSchema,notificationStatement,drainNotifications,notificationStatus,queueTestNotification} from './order-notifications.js';
import {readInvoice,manageInvoice} from './manual-invoice.js';
import {shippingRegions,shippingQuote,shippingStatements,startStoreMap,storeMapReturn,selectedStore,storeStatements} from './shipping.js';
import {firstOffers,publicOffers,appliedOffers,offerNote,firstOfferStatements,firstGiftQuote,firstGiftDetails,firstGiftKey,firstGiftStatements,firstSchema,giftPhone,giftNotice,memberFirstGifts} from './first-purchase.js';
import {readHomepage,manageHomepage,retireHomepageCollections,readSocialPage,manageSocialPage} from './homepage-store.js';
import {publicHomepage} from './homepage-config.js';
import {publicContent,manageContent} from './content-store.js';
import {recommendedBenefit,discountQuote,memberSelectableCoupons,couponStatements,memberCardSchema,normalizeCardNumber,cardRegistrationStatement,readMemberCard,savePhysicalCard,memberCardQuote,memberCardOrderStatements,physicalCardOrder,memberCardShipment} from './modules.js';
import {expireReservations,checkStock,reserveStatements} from './inventory.js';
import {bankConfig,methods,start,confirm,reconcilePayments} from './payments.js';
import {quote,paymentForm,notify,sandbox,reconcileEcpay,queryEcpay} from './ecpay.js';
import { scrypt, timingSafeEqual } from 'node:crypto';
import { COUNTRY_CODES } from './countries.js';
import {catalogQuote,catalogGuards,publicCommerce,manageCommerce} from './commerce.js';
import {listingOpen} from './product-bundles.js';
import {SITE,pagePath,pages,staticMeta,productMeta,articleMeta,headTags,sitemapXml} from './seo.js';
import {productTranslations} from './product-translations.js';
const COOKIE = '__Host-wugong_session', TTL = 604800, MEMBER_IDLE_TTL = 21600;
const ADMIN_COOKIE = '__Host-wugong_admin', ADMIN_TTL = 3600;
const adminCookie = (token,age=ADMIN_TTL) => `${ADMIN_COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${age}`;
const now = () => Math.floor(Date.now()/1000);
const hex = bytes => Array.from(new Uint8Array(bytes), x=>x.toString(16).padStart(2,'0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async value => hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
class HttpError extends Error { constructor(status,message) { super(message); this.status=status; } }
const fail = (status,message) => {throw new HttpError(status,message);};
const json = (data,status=200,headers={}) => Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}});
const publicMember = m => ({id:m.id,email:m.email,name:m.name,birthday:m.birthday,country:m.country,phone:m.phone,address:m.address,createdAt:m.created_at,emailVerified:!!m.email_verified});
const cookie = (token,age=TTL) => `${COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`;
function text(value,max,label,required=true) {
  if(typeof value!=='string'||value.trim().length>max||(required&&!value.trim())) fail(400,`請確認${label}`);
  return value.trim();
}
function email(value) {
  const result=text(value,254,'電子郵件').toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) fail(400,'請輸入有效的電子郵件');
  return result;
}
function password(value) {
  if(typeof value!=='string'||[...value].length<8||value.length>128||!/[A-Za-z]/.test(value)||!/[0-9]/.test(value)) fail(400,'密碼請使用 8 至 128 個字元，至少包含一個英文字母與數字');
  return value;
}
function profile(data) {
  const name=text(data.name,100,'姓名'), birthday=text(data.birthday,10,'生日');
  const date=new Date(`${birthday}T00:00:00Z`);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(birthday)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==birthday||birthday<'1900-01-01'||birthday>new Date().toISOString().slice(0,10)) fail(400,'請輸入有效的生日，不能是未來日期');
  if(!COUNTRY_CODES.includes(data.country)) fail(400,'請選擇國家／地區');
  return {name,birthday,country:data.country,phone:text(data.phone??'',40,'電話',false),address:text(data.address??'',500,'地址',false)};
}
async function hashPassword(value,salt=random()) {
  // OWASP scrypt profile using 16 MiB, supported by native Workers crypto.
  const hash=await new Promise((resolve,reject)=>scrypt(value,salt,32,{N:16384,r:8,p:5,maxmem:33554432},(error,key)=>error?reject(error):resolve(key)));
  return `scrypt$16384$8$5$${salt}$${hex(hash)}`;
}
async function verifyPassword(value,stored) {
  const expected=stored||`scrypt$16384$8$5$${'0'.repeat(64)}$${'0'.repeat(64)}`;
  if(!/^scrypt\$16384\$8\$5\$[a-f0-9]{64}\$[a-f0-9]{64}$/.test(expected))return false;
  const actual=await hashPassword(value,expected.split('$')[4]);
  const a=new TextEncoder().encode(actual),b=new TextEncoder().encode(expected);
  return a.length===b.length&&timingSafeEqual(a,b);
}
async function body(request) {
  if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json')) fail(415,'請使用 JSON 格式');
  const bodyLimit=new URL(request.url).pathname==='/api/admin/newsletters'?65536:32768;
  if(Number(request.headers.get('Content-Length'))>bodyLimit) fail(413,'資料過長');
  const reader=request.body?.getReader(); if(!reader) fail(400,'缺少資料');
  const chunks=[];let size=0;
  for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>bodyLimit){await reader.cancel();fail(413,'資料過長');}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  try{const data=JSON.parse(new TextDecoder().decode(bytes));if(!data||typeof data!=='object'||Array.isArray(data))throw new Error();return data;}catch{fail(400,'資料格式不正確');}
}
async function rate(env,key,limit) {
  const time=now();
  const row=await env.DB.prepare(`INSERT INTO member_rate_limits(key,attempts,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN expires_at<=? THEN 1 ELSE attempts+1 END, expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING attempts`).bind(await digest(key),time+900,time,time).first();
  if(row.attempts>limit) fail(429,'嘗試次數過多，請於 15 分鐘後再試');
}
// Some in-app browsers (Facebook, LINE) do not return cookies. Only after that is confirmed does the
// login page ask for a session it keeps in the tab and sends in this header; every other browser uses the cookie.
const SESSION_HEADER='X-Wugong-Session',readCookie=(request,name)=>(request.headers.get('Cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1);
const sessionToken=request=>request.headers.get(SESSION_HEADER)||readCookie(request,COOKIE);
async function session(request,env,required=true) {
  const token=sessionToken(request);
  const member=token&&/^[a-f0-9]{64}$/.test(token)?await env.DB.prepare('SELECT m.*,s.token_hash,s.expires_at AS session_expires_at,EXISTS(SELECT 1 FROM member_email_verified v WHERE v.member_id=m.id) AS email_verified FROM member_sessions s JOIN members m ON m.id=s.member_id WHERE s.token_hash=? AND s.expires_at>? AND m.active=1').bind(await digest(token),now()).first():null;
  if(!member&&required) fail(401,'請先登入會員');return member;
}
async function memberActivity(request,env){
  const token=sessionToken(request);
  const key=token&&/^[a-f0-9]{64}$/.test(token)?await digest('member-idle:'+token):null;
  let m=await session(request,env,false);
  if(m&&request.method==='POST'){
    const time=now();
    const changed=await env.DB.prepare('UPDATE member_sessions SET expires_at=? WHERE token_hash=? AND expires_at>?').bind(time+MEMBER_IDLE_TTL,m.token_hash,time).run();
    m=changed.meta.changes?await session(request,env,false):null;
  }
  // A heartbeat or legacy expiry request must never replace or clear a newer login cookie.
  if(m)return json({active:true,remaining:Math.max(0,m.session_expires_at-now()),key});
  return json({active:false,expired:!!key,key});
}

// Storefront only: form fields keep their menu so customers can still paste.
function contextMenuGuard() {
  document.addEventListener('contextmenu',event=>{
    const target=event.target;
    if(target instanceof Element&&target.closest('input,textarea,select,[contenteditable="true"]'))return;
    event.preventDefault();
  });
  // Page text cannot be selected or copied, member and payment pages included.
  const editable='input,textarea,select,[contenteditable="true"]';
  const style=document.createElement('style');
  style.textContent='html,body,body *{-webkit-user-select:none;user-select:none}body :is(input,textarea,select),body [contenteditable="true"],body [contenteditable="true"] *{-webkit-user-select:text;user-select:text}';
  (document.head||document.documentElement).append(style);
  for(const type of ['selectstart','copy','cut'])document.addEventListener(type,event=>{
    const node=event.target,target=node instanceof Element?node:node?.parentElement;
    if(!target?.closest(editable))event.preventDefault();
  });
}

function idleClient() {
  // Session for in-app browsers without cookies: kept in this tab only and sent to this site's own API only.
  const nativeFetch=window.fetch.bind(window),tabKey='wugong-tab-session';
  let tabSession=null;try{tabSession=sessionStorage.getItem(tabKey);}catch{}
  function setTabSession(token){tabSession=token||null;try{if(token)sessionStorage.setItem(tabKey,token);else sessionStorage.removeItem(tabKey);}catch{}}
  window.wugongTabSession={set:setTabSession,clear:()=>setTabSession(null)};
  function request(input,options){
    if(tabSession)try{
      const url=new URL(typeof input==='string'?input:input.url||input,location.href);
      if(url.origin===location.origin&&url.pathname.startsWith('/api/')&&!url.pathname.startsWith('/api/admin')){
        const headers=new Headers(options?.headers||(input instanceof Request?input.headers:undefined));headers.set('X-Wugong-Session',tabSession);
        return nativeFetch(input,{...options,headers});
      }
    }catch{}
    return nativeFetch(input,options);
  }
  // The server marks checkout pages requested without a session cookie.
  if(document.querySelector('meta[name="wugong-login-required"]')&&!tabSession){location.replace('/member.html?next=checkout');return;}
  const path='/api/member/activity',ackKey='wugong-idle-ack',authKey='wugong-auth-change';
  let expires=0,known=false,busy=false,pending=null,alarm=0,trail=0,grace=0,lastPing=0,warning=null,generation=0,authPending=0,expiredKey=null,ackMemory=null;
  const visible=()=>document.visibilityState==='visible';
  function stored(k){try{return localStorage.getItem(k);}catch{try{return sessionStorage.getItem(k);}catch{return null;}}}
  function save(k,v){try{localStorage.setItem(k,v);}catch{try{sessionStorage.setItem(k,v);}catch{}}}
  function dismiss(){clearTimeout(grace);grace=0;expiredKey=null;if(warning){warning.remove();warning=null;}}
  function invalidate(){generation++;busy=false;pending=null;known=false;clearTimeout(alarm);clearTimeout(trail);dismiss();lastPing=0;}
  function schedule(){clearTimeout(alarm);if(known&&visible()&&!warning)alarm=setTimeout(()=>sync(false),Math.max(100,expires-Date.now()+100));}
  function update(data){
    if(data.active){dismiss();known=true;expires=Date.now()+Math.max(0,data.remaining)*1000;schedule();}
    else{known=false;clearTimeout(alarm);clearTimeout(trail);if(data.expired&&data.key&&data.key!==ackMemory&&data.key!==stored(ackKey)&&visible())expire(data.key);else dismiss();}
  }
  async function sync(extend){
    if(!visible()||authPending||warning)return;
    if(busy){pending=!!(pending||extend);return;}
    const epoch=generation;busy=true;if(extend)lastPing=Date.now();
    try{const r=await request(path,{method:extend?'POST':'GET',credentials:'same-origin',cache:'no-store'});if(!r.ok)throw Error('session status');const data=await r.json();if(epoch===generation&&visible()&&!authPending)update(data);}
    catch{if(epoch===generation&&visible()&&!authPending){clearTimeout(alarm);alarm=setTimeout(()=>sync(false),10000);}}
    finally{if(epoch===generation){busy=false;if(pending!==null){const next=pending;pending=null;if(!warning)sync(next);}}}
  }
  function activity(){
    if(!known||warning||authPending||!visible())return;
    const wait=Math.max(0,10000-(Date.now()-lastPing));clearTimeout(trail);
    if(!wait)sync(true);else trail=setTimeout(()=>{if(visible()&&known&&!warning)sync(true);},wait);
  }
  // Shared dialog for sign-out notices, in the language the page is showing.
  function notice(zh,english){
    const [heading,text]=document.documentElement.lang.toLowerCase().startsWith('en')||stored('wugongLanguage')==='en'?english:zh;
    const overlay=document.createElement('div');overlay.setAttribute('role','alertdialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-labelledby','wugong-expiry-title');overlay.tabIndex=-1;
    overlay.style.cssText='position:fixed;inset:0;z-index:2147483647;background:rgba(22,18,12,.55);display:grid;place-items:center;padding:20px;box-sizing:border-box';
    const panel=document.createElement('div');panel.style.cssText='max-width:420px;width:100%;box-sizing:border-box;background:#fffdf7;color:#30291e;border:1px solid #b79b65;border-radius:8px;padding:30px;text-align:center;box-shadow:0 12px 50px #0004;font-family:inherit';
    const title=document.createElement('h2');title.id='wugong-expiry-title';title.textContent=heading;title.style.cssText='font-size:24px;margin:0 0 14px;color:#30291e';
    const message=document.createElement('p');message.textContent=text;message.style.cssText='font-size:16px;line-height:1.8;margin:0;color:#30291e';
    panel.append(title,message);overlay.append(panel);document.body.append(overlay);overlay.focus();return overlay;
  }
  function expire(key){
    if(warning||!visible()||authPending)return;
    expiredKey=key;const epoch=generation;
    warning=notice(['登入已逾期','您已超過 6 小時未操作網站，系統將於 2 秒後自動登出會員帳號，並返回首頁。'],['Session expired','You have been inactive for 6 hours. You will be signed out and returned to the homepage in 2 seconds.']);
    grace=setTimeout(async()=>{
      if(epoch!==generation||expiredKey!==key||!visible()||authPending)return;
      try{
        const r=await request(path,{method:'GET',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(4000)});
        if(!r.ok)throw Error('session status');const data=await r.json();
        if(epoch!==generation||expiredKey!==key||!visible()||authPending)return;
        if(data.active||!data.expired||data.key!==key){dismiss();update(data);return;}
        ackMemory=key;save(ackKey,key);setTabSession(null);dismiss();location.replace('/');
      }catch{if(epoch===generation&&expiredKey===key){dismiss();sync(false);}}
    },2000);
  }
  function resume(){invalidate();if(visible()&&!authPending)sync(true);}
  for(const event of ['pointerdown','pointermove','keydown','input','scroll','touchstart'])window.addEventListener(event,e=>{if(e.isTrusted)activity();},{passive:true,capture:true});
  window.addEventListener('pageshow',resume);
  window.addEventListener('pagehide',invalidate);
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('storage',e=>{if(e.key===authKey||e.key===ackKey)resume();});
  window.fetch=function(input,options){
    let auth=false,signOut=false,revoked=false;
    try{const url=new URL(typeof input==='string'?input:input.url||input,location.href);auth=url.origin===location.origin&&/^\/api\/member\/(login|register|logout|password|reset-password)$/.test(url.pathname)&&(options?.method||input?.method||'GET').toUpperCase()==='POST';signOut=auth&&url.pathname==='/api/member/logout';revoked=auth&&/(logout|password)$/.test(url.pathname);}catch{}
    if(auth){authPending++;invalidate();}
    const result=request(input,options);
    if(auth){result.then(r=>{if(r.ok){if(revoked)setTabSession(null);save(authKey,String(Date.now())+'-'+Math.random());if(signOut){notice(['已登出會員','您已安全登出會員帳號，將於 2 秒後返回首頁。'],['Signed out','You have been signed out securely. You will be returned to the homepage in 2 seconds.']);setTimeout(()=>location.replace('/'),2000);}}},()=>{}).finally(()=>{authPending--;invalidate();if(visible()&&!authPending)sync(false);});}
    return result;
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>sync(visible()),{once:true});else sync(visible());
}
async function issueSession(env,member,request,extra={},cookieless=false) {
  const token=random(),previous=await session(request,env,false);
  const statements=[env.DB.prepare('INSERT INTO member_sessions(token_hash,member_id,expires_at) VALUES (?,?,?)').bind(await digest(token),member.id,now()+MEMBER_IDLE_TTL),env.DB.prepare('DELETE FROM member_sessions WHERE expires_at<=?').bind(now()),env.DB.prepare('DELETE FROM member_rate_limits WHERE expires_at<=?').bind(now())];
  if(previous) statements.push(env.DB.prepare('DELETE FROM member_sessions WHERE token_hash=?').bind(previous.token_hash));
  await env.DB.batch(statements);
  return json({success:true,member:publicMember(member),emailAvailable:mailAvailable(env,new URL(request.url)),...extra,...(cookieless?{sessionToken:token}:{})},200,cookieless?{}:{'Set-Cookie':cookie(token)});
}
async function authenticateMember(request,env,data) {
    await rate(env,`login-ip:${request.headers.get('CF-Connecting-IP')||'local'}`,30);
    const address=email(data.email);
    if(typeof data.password!=='string'||data.password.length>128) fail(400,'請確認密碼');
    await rate(env,`login-email:${address}`,10);
    const m=await env.DB.prepare('SELECT m.*,EXISTS(SELECT 1 FROM member_email_verified v WHERE v.member_id=m.id) AS email_verified FROM members m WHERE email=?').bind(address).first();
    const valid=await verifyPassword(data.password,m?.password_hash);
    if(!valid||!m?.active) fail(401,'電子郵件或密碼不正確');
    if(data.cookieless===true)console.log('Member login without cookies',(request.headers.get('User-Agent')||'').slice(0,300));
    return issueSession(env,m,request,{},data.cookieless===true);

}
async function loginPage(request,env) {
  // Use a first-party document navigation for mobile embedded browsers.
  // The same password check, rate limits and HttpOnly cookie are used as for API login.
  let next=false;
  const redirect=(state,sessionCookie)=>new Response(null,{status:303,headers:{
    Location:'/member?'+new URLSearchParams({... (next?{next:'checkout'}:{}),login:state}),
    'Cache-Control':'no-store',...(sessionCookie?{'Set-Cookie':sessionCookie}:{})
  }});
  try{
    if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/x-www-form-urlencoded'))fail(415,'Invalid form');
    const reader=request.body?.getReader();if(!reader)fail(400,'Invalid form');
    let size=0;const chunks=[];
    for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();fail(413,'Invalid form');}chunks.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    const d=new URLSearchParams(new TextDecoder().decode(bytes));next=d.get('next')==='checkout';
    const result=await authenticateMember(request,env,{email:d.get('email'),password:d.get('password')});
    const sessionCookie=result.headers.get('Set-Cookie');if(!sessionCookie)throw Error('Member cookie missing');
    return redirect('ok',sessionCookie);
  }catch(e){
    if(!(e instanceof HttpError))console.error('Member navigation login failed',e.name);
    return redirect(e.status===429?'limited':e.status===401||e.status===400?'invalid':'error');
  }
}
async function adminSession(request,env,required=true) {
  const token=(request.headers.get('Cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(`${ADMIN_COOKIE}=`))?.slice(ADMIN_COOKIE.length+1);
  const m=token&&/^[a-f0-9]{64}$/.test(token)?await env.DB.prepare('SELECT m.id,m.email,m.name,s.token_hash FROM admin_sessions s JOIN members m ON m.id=s.member_id JOIN admin_members a ON a.member_id=m.id WHERE s.token_hash=? AND s.expires_at>? AND m.active=1 AND a.active=1 AND s.password_snapshot=m.password_hash').bind(await digest(token),now()).first():null;
  if(!m&&required)fail(403,'請使用有權限的管理員帳號登入');
  return m;
}
async function cancelUnpaidOrder(env,actor,number,{admin=false,bankUnpaidConfirmed=false,invoiceCancelled=false,ecpayUnpaidConfirmed=false}={}){
  await firstSchema(env);
  await readInvoice(env,number);
  let creditVerified=false;
  if(admin&&ecpayUnpaidConfirmed){const o=await env.DB.prepare("SELECT o.*,r.expires_at,r.state AS reservation_state FROM orders o JOIN checkout_reservations r ON r.order_number=o.order_number WHERE o.order_number=? AND o.payment IN ('ecpay','ecpay_twqr') AND o.status='pending'").bind(number).first();if(o?.reservation_state==='paying'&&Date.parse(o.expires_at)<Date.now()-40*60000)creditVerified=true;}
  const id=crypto.randomUUID(),owner=admin?'1=1':'EXISTS(SELECT 1 FROM member_orders mo WHERE mo.order_number=o.order_number AND mo.member_id=?)';
  const eligible="SELECT 1 FROM orders o LEFT JOIN checkout_reservations r ON r.order_number=o.order_number WHERE o.order_number=? AND o.status='pending' AND "+owner+" AND (r.state='held' OR (r.state='paying' AND o.payment='bank')"+(admin&&bankUnpaidConfirmed?" OR (r.state='paying' AND o.payment='linepay' AND EXISTS(SELECT 1 FROM payment_attempts p WHERE p.order_number=o.order_number AND p.provider='linepay' AND p.bank_details='linepay-qr-v1'))":"")+(creditVerified?" OR (r.state='paying' AND o.payment IN ('ecpay','ecpay_twqr') AND julianday(r.expires_at)<=julianday('now','-40 minutes'))":"")+(admin?" OR r.state='released' OR (r.state IS NULL AND o.payment IN ('bank','paypal_invoice'))":"")+") AND NOT EXISTS(SELECT 1 FROM payment_receipts p WHERE p.order_number=o.order_number) AND (o.payment<>'paypal_invoice' OR "+(admin&&invoiceCancelled?"1=1":"NOT EXISTS(SELECT 1 FROM manual_invoices i WHERE i.order_number=o.order_number)")+") AND ("+(admin&&bankUnpaidConfirmed?"o.payment IN ('bank','linepay') OR ":"")+"NOT EXISTS(SELECT 1 FROM payment_attempts p WHERE p.order_number=o.order_number AND p.reported_at IS NOT NULL))"+(admin?" AND (r.state IS NOT NULL OR NOT EXISTS(SELECT 1 FROM payment_attempts p WHERE p.order_number=o.order_number AND p.provider<>'bank'))":"");
  const owns='EXISTS(SELECT 1 FROM admin_audit WHERE id=?)';
  const result=await env.DB.batch([
    env.DB.prepare('INSERT INTO admin_audit(id,member_id,action,order_number,previous_status,next_status,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS('+eligible+')').bind(id,actor.id,creditVerified?'order.cancel.ecpay_verified':admin?'order.cancel':'member.order.cancel',number,'pending','cancelled',new Date().toISOString(),number,...(admin?[]:[actor.id])),
    env.DB.prepare("UPDATE inventory SET available=available+COALESCE((SELECT quantity FROM checkout_lines WHERE sku=inventory.sku AND order_number=?),0) WHERE EXISTS(SELECT 1 FROM checkout_reservations WHERE order_number=? AND state IN ('held','paying')) AND "+owns).bind(number,number,id),
    env.DB.prepare("UPDATE checkout_reservations SET state='released' WHERE order_number=? AND state IN ('held','paying') AND "+owns).bind(number,id),
    env.DB.prepare('DELETE FROM promotion_claims WHERE order_number=? AND '+owns).bind(number,id),
    env.DB.prepare("UPDATE orders SET status='cancelled' WHERE order_number=? AND "+owns).bind(number,id)
  ]);
  if(!result[0].meta.changes)fail(409,'訂單無法取消：已付款、已回報匯款、帳單已寄出、付款確認中或訂單狀態已變更。請先核對付款狀態。');
}

async function memberHiddenOrdersSchema(env){
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS member_hidden_orders(order_number TEXT NOT NULL,member_id TEXT NOT NULL,hidden_at TEXT NOT NULL,PRIMARY KEY(order_number,member_id))").run();
}
// A buyer deletion cancels an unpaid order at once and restocks it, without administrator review.
// Verified payments always win: the receipt check and stock release share one transaction.
async function deleteMemberUnpaidOrder(env,member,number){
  await memberHiddenOrdersSchema(env);
  await firstSchema(env);
  await liveSchema(env);
  await expireReservations(env);
  await readInvoice(env,number);
  const find=()=>env.DB.prepare("SELECT o.*,r.state AS reservation_state,EXISTS(SELECT 1 FROM payment_attempts p WHERE p.order_number=o.order_number AND p.reported_at IS NOT NULL) AS payment_reported,EXISTS(SELECT 1 FROM manual_invoices i WHERE i.order_number=o.order_number) AS invoice_sent FROM orders o JOIN member_orders mo ON mo.order_number=o.order_number LEFT JOIN checkout_reservations r ON r.order_number=o.order_number WHERE o.order_number=? AND mo.member_id=?").bind(number,member.id).first();
  let order=await find();
  if(!order)fail(404,'找不到訂單');
  if(order.status==='pending'&&order.reservation_state==='paying'&&['ecpay','ecpay_twqr'].includes(order.payment)&&liveEnabled(env)){
    // Settle a completed card payment first. No answer means no confirmed payment; late notices alert the owner.
    try{await queryEcpay(env,order);}catch{console.error('ECPay check before deletion unavailable',number);}
    order=await find();
  }
  if(order.status==='pending'){
    const id=crypto.randomUUID(),stamp=new Date().toISOString(),owns='EXISTS(SELECT 1 FROM admin_audit WHERE id=?)';
    const eligible="SELECT 1 FROM orders o JOIN member_orders mo ON mo.order_number=o.order_number LEFT JOIN checkout_reservations r ON r.order_number=o.order_number WHERE o.order_number=? AND mo.member_id=? AND o.status='pending' AND COALESCE(r.state,'')<>'sold' AND NOT EXISTS(SELECT 1 FROM payment_receipts p WHERE p.order_number=o.order_number)";
    const statements=[
      env.DB.prepare("INSERT INTO admin_audit(id,member_id,action,order_number,previous_status,next_status,created_at) SELECT ?,?,'member.order.delete',?,'pending','cancelled',? WHERE EXISTS("+eligible+")").bind(id,member.id,number,stamp,number,member.id),
      env.DB.prepare("UPDATE inventory SET available=available+COALESCE((SELECT quantity FROM checkout_lines WHERE sku=inventory.sku AND order_number=?),0) WHERE EXISTS(SELECT 1 FROM checkout_reservations WHERE order_number=? AND state IN ('held','paying')) AND "+owns).bind(number,number,id),
      env.DB.prepare("UPDATE checkout_reservations SET state='released' WHERE order_number=? AND state IN ('held','paying') AND "+owns).bind(number,id),
      env.DB.prepare('DELETE FROM promotion_claims WHERE order_number=? AND '+owns).bind(number,id),
      env.DB.prepare("UPDATE orders SET status='cancelled' WHERE order_number=? AND "+owns).bind(number,id)
    ];
    if(order.payment_reported||order.invoice_sent)statements.push(env.DB.prepare('INSERT OR IGNORE INTO order_notifications(id,payload,created_at) SELECT ?,?,? WHERE '+owns).bind('member-delete/'+number,JSON.stringify(memberDeletePayload(env,order)),stamp,id));
    const result=await env.DB.batch(statements);
    if(!result[0].meta.changes)fail(409,'此訂單已付款或狀態已變更，無法刪除。請重新整理，必要時請聯絡客服。');
  }
  const hidden=await env.DB.prepare("INSERT OR IGNORE INTO member_hidden_orders(order_number,member_id,hidden_at) SELECT o.order_number,mo.member_id,? FROM orders o JOIN member_orders mo ON mo.order_number=o.order_number WHERE o.order_number=? AND mo.member_id=? AND o.status IN ('cancelled','expired') AND NOT EXISTS(SELECT 1 FROM payment_receipts p WHERE p.order_number=o.order_number)").bind(new Date().toISOString(),number,member.id).run();
  if(!hidden.meta.changes&&!await env.DB.prepare("SELECT 1 FROM member_hidden_orders h JOIN orders o ON o.order_number=h.order_number WHERE h.order_number=? AND h.member_id=? AND o.status IN ('cancelled','expired')").bind(number,member.id).first())fail(409,'此訂單已付款或狀態已變更，無法刪除。請重新整理，必要時請聯絡客服。');
  return {};
}

async function adminApi(request,env,url,ctx) {
  const path=url.pathname,method=request.method;
  if(path==='/api/admin/login'&&method==='POST') {
    await rate(env,`admin-login-ip:${request.headers.get('CF-Connecting-IP')||'local'}`,20);
    const data=await body(request),address=email(data.email);
    await rate(env,`admin-login-email:${address}`,8);
    if(typeof data.password!=='string'||data.password.length>128)fail(400,'請確認密碼');
    const m=await env.DB.prepare('SELECT m.* FROM members m JOIN admin_members a ON a.member_id=m.id WHERE m.email=? AND a.active=1').bind(address).first();
    if(!await verifyPassword(data.password,m?.password_hash)||!m?.active)fail(401,'帳號、密碼或管理員權限不正確');
    const token=random(),old=await adminSession(request,env,false);
    const statements=[env.DB.prepare('INSERT INTO admin_sessions(token_hash,member_id,password_snapshot,expires_at) VALUES (?,?,?,?)').bind(await digest(token),m.id,m.password_hash,now()+ADMIN_TTL),env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at<=?').bind(now()),env.DB.prepare('INSERT INTO admin_audit(id,member_id,action,created_at) VALUES (?,?,?,?)').bind(crypto.randomUUID(),m.id,'login',new Date().toISOString())];
    if(old)statements.push(env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash=?').bind(old.token_hash));
    await env.DB.batch(statements);
    return json({success:true,admin:{name:m.name,email:m.email}},200,{'Set-Cookie':adminCookie(token)});
  }
  if(path==='/api/admin/logout'&&method==='POST') {
    const m=await adminSession(request,env,false);
    if(m)await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash=?').bind(m.token_hash).run();
    return json({success:true},200,{'Set-Cookie':adminCookie('',0)});
  }
  const m=await adminSession(request,env);
  if(path==='/api/admin/physical-card'&&method==='GET')return json({success:true,card:await readMemberCard(env,text(url.searchParams.get('member'),100,'會員'))});
  if(path==='/api/admin/physical-card'&&method==='POST'){await rate(env,'physical-card-admin:'+m.id,60);return json({success:true,card:await savePhysicalCard(env,m,await body(request))});}
  if(path==='/api/admin/inquiries'&&method==='GET')return json({success:true,...await listInquiries(env,Number(url.searchParams.get('page')||1))});
  if(path==='/api/admin/order-messages'){if(method!=='GET')await rate(env,'admin-message:'+m.id,60);const result=await orderConversation(request,env,url,m,true,body);if(result.queued){const task=drainNotifications(env).catch(()=>console.error('Conversation email deferred'));if(ctx?.waitUntil)ctx.waitUntil(task);else await task;}return json(result);}
  if(path==='/api/admin/logistics'){if(method!=='GET')await rate(env,`admin-logistics:${m.id}`,40);return json({success:true,...await manageLogistics(request,env,url,m,body)});}
  if(path==='/api/admin/newsletters'){if(method!=='GET')await rate(env,`admin-newsletter:${m.id}`,30);const result=await manageNewsletters(request,env,url,m,body);if(result.queued){const delivery=prepareNewsletterDeliveries(env).then(()=>drainNotifications(env)).catch(()=>console.error('Newsletter delivery deferred'));if(ctx?.waitUntil)ctx.waitUntil(delivery);else await delivery;}return json({success:true,...result});}
  if(path==='/api/admin/official-social'){if(method!=='GET')await rate(env,`admin-social:${m.id}`,60);return json({success:true,...await manageSocialPage(request,env,m,body)});}
  if(path==='/api/admin/nib-guides'){if(method!=='GET')await rate(env,`admin-guide:${m.id}`,120);return json({success:true,...await manageGuides(request,env,url,m,body)});}
  if(['/api/admin/content','/api/admin/content-entry'].includes(path)){if(method!=='GET')await rate(env,`admin-content:${m.id}`,120);return json({success:true,...await manageContent(request,env,url,m,body)});}
  if(path==='/api/admin/homepage'){if(method!=='GET')await rate(env,`admin-homepage:${m.id}`,60);return json({success:true,...await manageHomepage(request,env,m,body)});}
  if(path.startsWith('/api/admin/')&&!['/api/admin/session','/api/admin/orders','/api/admin/order/status'].includes(path)&&!path.startsWith('/api/admin/orders/')) {
    if(method!=='GET')await rate(env,`admin-commerce:${m.id}`,120);
    const result=await manageCommerce(request,env,url,m,body);if(result!==null)return json({success:true,...result});
  }
  if(path==='/api/admin/order-notifications'){
    if(method==='GET')return json({success:true,...await notificationStatus(env,url.searchParams.get('order'))});
    if(method==='POST'){const d=await body(request);if(d.kind==='newyear-preview'){await rate(env,`newyear-preview:${m.id}`,3);await queueNewYearPreview(env,d.email,d.key,m.id);await drainNotifications(env);return json({success:true,...await notificationStatus(env)});}if(d.kind==='buyer-preview'){await rate(env,`buyer-preview:${m.id}`,3);await queueBuyerEmailPreviews(env,d.email,d.key,m.id);await drainNotifications(env);return json({success:true,...await notificationStatus(env)});}await rate(env,`notification-test:${m.id}`,3);await queueTestNotification(env);await drainNotifications(env);return json({success:true,...await notificationStatus(env)});}
  }
  if(path==='/api/admin/linepay/confirm'&&method==='POST'){await rate(env,'linepay-confirm:'+m.id,60);await confirmLinePay(env,m,await body(request));await drainNotifications(env);return json({success:true});}
  if(path==='/api/admin/bank/confirm'&&method==='POST'){await rate(env,`bank-confirm:${m.id}`,60);await confirmBank(env,m,await body(request));await drainNotifications(env);return json({success:true});}
  if(path==='/api/admin/manual-invoice'){
    if(method==='GET')return json({success:true,invoice:await readInvoice(env,text(url.searchParams.get('order'),60,'訂單編號'))});
    if(method==='POST'){await rate(env,`invoice:${m.id}`,60);await manageInvoice(env,m,await body(request));await drainNotifications(env);return json({success:true});}
  }
  if(path==='/api/admin/session'&&method==='GET')return json({success:true,admin:{name:m.name,email:m.email}});
  await memberHiddenOrdersSchema(env);
  const base="SELECT o.order_number,o.customer_name,o.phone,o.email,o.address,o.shipping,o.payment,o.note,o.items,o.total,o.status,o.created_at,mo.shipping_country,EXISTS(SELECT 1 FROM member_hidden_orders h WHERE h.order_number=o.order_number AND h.member_id=mo.member_id AND o.status='pending') AS member_delete_requested FROM orders o LEFT JOIN member_orders mo ON mo.order_number=o.order_number";
  if((path==='/api/admin/orders'||path==='/api/orders')&&method==='GET') {
    const page=Number(url.searchParams.get('page')||1);
    if(!Number.isSafeInteger(page)||page<1||page>100000)fail(400,'頁碼不正確');
    const search=text(url.searchParams.get('q')||'',100,'搜尋',false),state=text(url.searchParams.get('status')||'',30,'狀態',false);
    const rows=await env.DB.prepare(base+" WHERE (?='' OR instr(o.order_number,?)>0 OR instr(o.customer_name,?)>0 OR instr(o.email,?)>0) AND (?='' OR o.status=?) ORDER BY o.created_at DESC,o.order_number DESC LIMIT 21 OFFSET ?").bind(search,search,search,search,state,state,(page-1)*20).all();
    return json({success:true,orders:rows.results.slice(0,20),hasMore:rows.results.length>20});
  }
  if(path.startsWith('/api/admin/orders/')&&method==='GET') {
    let number;try{number=decodeURIComponent(path.slice('/api/admin/orders/'.length));}catch{fail(400,'訂單編號不正確');}
    const order=await env.DB.prepare(base+' WHERE o.order_number=?').bind(text(number,60,'訂單編號')).first();
    if(!order)fail(404,'找不到此訂單');return json({success:true,order:{...order,live_mode:liveEnabled(env),factory_date:await factoryDateForOrder(env,order.order_number),physicalCard:await physicalCardOrder(env,order.order_number),invoice:order.payment==='paypal_invoice'?await readInvoice(env,order.order_number):null}});
  }
  if((path==='/api/admin/order/status'||path==='/api/order/status')&&method==='POST') {
    await rate(env,`admin-update:${m.id}`,100);
    const data=await body(request),number=text(data.orderNumber,60,'訂單編號');
    // Payment/stock transitions belong exclusively to verified payment workflows.
    if(!Object.keys(data).every(k=>['orderNumber','status','expectedStatus','invoiceCancelled','bankUnpaidConfirmed','ecpayUnpaidConfirmed','factoryDate'].includes(k)))fail(400,'不支援的訂單欄位');
    const transitions={paid:'shipped',shipped:'completed',...(env.APP_ENV==='staging'&&!liveEnabled(env)?{test_paid:'shipped'}:{})};
    await firstSchema(env);
    if(data.expectedStatus==='pending'&&data.status==='cancelled'){
      await cancelUnpaidOrder(env,m,number,{admin:true,bankUnpaidConfirmed:data.bankUnpaidConfirmed===true,invoiceCancelled:data.invoiceCancelled===true,ecpayUnpaidConfirmed:data.ecpayUnpaidConfirmed===true});
      return json({success:true});
    }
    if(!Object.hasOwn(transitions,data.expectedStatus)||transitions[data.expectedStatus]!==data.status)fail(409,'只能將已付款訂單標記出貨，或將已出貨訂單標記完成');
    const id=crypto.randomUUID();
    const shipment=data.status==='shipped'?await shipmentNotification(env,number,id,data.factoryDate):[];
    const cardShipment=data.status==='shipped'&&data.expectedStatus==='paid'?await memberCardShipment(env,number):[];
    const results=await env.DB.batch([
      env.DB.prepare('INSERT INTO admin_audit(id,member_id,action,order_number,previous_status,next_status,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM orders WHERE order_number=? AND status=?)').bind(id,m.id,'order.status',number,data.expectedStatus,data.status,new Date().toISOString(),number,data.expectedStatus),
      env.DB.prepare('UPDATE orders SET status=? WHERE order_number=? AND status=? AND EXISTS(SELECT 1 FROM admin_audit WHERE id=?)').bind(data.status,number,data.expectedStatus,id),
      ...cardShipment,...shipment
    ]);
    if(!results[1].meta.changes)fail(409,'訂單狀態已變更或訂單不存在，請重新整理');
    if(shipment.length){const delivery=drainNotifications(env).catch(()=>console.error('Buyer notification delivery deferred'));if(ctx?.waitUntil)ctx.waitUntil(delivery);else await delivery;}
    return json({success:true});
  }
  fail(404,'找不到此功能');
}
function mailAvailable(env,url) {
  return !!(env.RESEND_API_KEY&&env.MAIL_FROM&&env.MAIL_ORIGIN===url.origin&&url.protocol==='https:');
}
async function sendMemberEmail(env,m,purpose,url) {
  if(!mailAvailable(env,url))fail(503,'寄信服務準備中，請稍後再試');
  const token=random(),tokenHash=await digest(token),minutes=purpose==='reset'?30:1440;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM member_email_tokens WHERE expires_at<=?').bind(now()),
    env.DB.prepare('INSERT INTO member_email_tokens(token_hash,member_id,purpose,password_snapshot,expires_at) VALUES (?,?,?,?,?)').bind(tokenHash,m.id,purpose,m.password_hash,now()+minutes*60)
  ]);
  const link=`${env.MAIL_ORIGIN}/member#${new URLSearchParams({action:purpose,token})}`;
  try {
    const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':tokenHash},body:JSON.stringify(memberEmailPayload(env,m.email,purpose,link)),signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw new Error(`Mail provider status ${response.status}`);
    const result=await response.json();if(!result.id)throw new Error('Missing mail receipt');
  }catch{
    await env.DB.prepare('DELETE FROM member_email_tokens WHERE token_hash=?').bind(tokenHash).run();
    fail(503,'暫時無法寄信，請稍後再試');
  }
}
async function consumeEmailToken(request,env,purpose) {
  await rate(env,`email-token:${request.headers.get('CF-Connecting-IP')||'local'}`,30);
  const data=await body(request);
  if(typeof data.token!=='string'||!/^[a-f0-9]{64}$/.test(data.token))fail(400,'連結無效或已過期，請重新申請');
  const tokenHash=await digest(data.token);
  const row=await env.DB.prepare('SELECT t.*,m.password_hash FROM member_email_tokens t JOIN members m ON m.id=t.member_id WHERE t.token_hash=? AND t.purpose=? AND t.expires_at>? AND t.consumed_by IS NULL AND m.active=1 AND m.password_hash=t.password_snapshot').bind(tokenHash,purpose,now()).first();
  if(!row)fail(400,'連結無效或已過期，請重新申請');
  const newHash=purpose==='reset'?await hashPassword(password(data.password)):null;
  const claim=random();
  const owns='EXISTS(SELECT 1 FROM member_email_tokens WHERE token_hash=? AND consumed_by=?)';
  const statements=[env.DB.prepare('UPDATE member_email_tokens SET consumed_by=? WHERE token_hash=? AND consumed_by IS NULL AND expires_at>? AND EXISTS(SELECT 1 FROM members WHERE id=member_email_tokens.member_id AND active=1 AND password_hash=member_email_tokens.password_snapshot)').bind(claim,tokenHash,now())];
  if(purpose==='reset')statements.push(
    env.DB.prepare(`UPDATE members SET password_hash=?,updated_at=? WHERE id=? AND ${owns}`).bind(newHash,new Date().toISOString(),row.member_id,tokenHash,claim),
    env.DB.prepare(`DELETE FROM member_sessions WHERE member_id=? AND ${owns}`).bind(row.member_id,tokenHash,claim)
  );
  statements.push(env.DB.prepare(`INSERT OR IGNORE INTO member_email_verified(member_id,verified_at) SELECT ?,? WHERE ${owns}`).bind(row.member_id,now(),tokenHash,claim));
  statements.push(env.DB.prepare(`DELETE FROM member_email_tokens WHERE member_id=? AND token_hash<>? AND ${owns}`).bind(row.member_id,tokenHash,tokenHash,claim));
  const results=await env.DB.batch(statements);
  if(!results[0].meta.changes)fail(400,'連結無效或已過期，請重新申請');
  return json({success:true},200,purpose==='reset'?{'Set-Cookie':cookie('',0)}:{});
}
async function api(request,env,url,ctx) {
  const path=url.pathname,method=request.method;
  if(path==='/api/official-social'&&method==='GET')return json({success:true,...await readSocialPage(env)});
  if(path==='/api/nib-guides'&&method==='GET')return json({success:true,...await listGuides(env,url)});
  if(['/api/content','/api/content-entry'].includes(path)&&method==='GET')return json({success:true,...await publicContent(env,url)});
  if(path==='/api/homepage'&&method==='GET')return json({success:true,...publicHomepage(await readHomepage(env))});
  if(['/api/catalog','/api/categories'].includes(path)&&method==='GET')return json({success:true,...await publicCommerce(request,env,url)});
  if(path==='/api/payments/ecpay/notify')return notify(request,env);
  if(!['GET','HEAD'].includes(method)&&(request.headers.get('Origin')!==url.origin||request.headers.get('Sec-Fetch-Site')==='cross-site')) fail(403,'請從本站頁面操作');
  if(path==='/api/inquiries'&&method==='POST'){await rate(env,'inquiry-ip:'+(request.headers.get('CF-Connecting-IP')||'local'),5);const result=await queueInquiry(env,await body(request));const task=drainNotifications(env).catch(()=>console.error('Inquiry email deferred'));if(ctx?.waitUntil)ctx.waitUntil(task);else await task;return json({success:true,...result});}
  if(path==='/api/restock'&&method==='POST'){
    await rate(env,'restock-ip:'+(request.headers.get('CF-Connecting-IP')||'local'),15);
    const m=await session(request,env,false),d=await body(request);
    if(typeof d.sku!=='string'||!d.sku||d.sku.length>100)fail(400,'請選擇商品');
    const product=(await siteRead(env,'/api/catalog?'+new URLSearchParams({sku:d.sku}))).products[0];
    if(!product)fail(404,'此商品已下架或不存在。');if(product.available>0)fail(409,'此商品目前可以訂購，請重新整理頁面。');
    await queueRestock(env,product,m,d);
    const task=drainNotifications(env).catch(()=>console.error('Restock email deferred'));if(ctx?.waitUntil)ctx.waitUntil(task);else await task;
    return json({success:true});
  }
  if(path.startsWith('/api/admin/')||path==='/api/orders'||path==='/api/order/status')return adminApi(request,env,url,ctx);
  if(path==='/api/cvs/start'&&method==='POST'){const m=await session(request,env);await rate(env,`cvs:${m.id}`,30);return json({success:true,...await startStoreMap(env,m,await body(request),url.origin)});}
  if(path==='/api/cvs/selection'&&method==='GET'){const m=await session(request,env);return json({success:true,store:await selectedStore(env,m,url.searchParams.get('token'))});}
  if(path==='/api/member/activity'&&['GET','POST','DELETE'].includes(method))return memberActivity(request,env);
  if(path==='/api/member'&&method==='GET') {const m=await session(request,env,false);return json({success:true,member:m?publicMember(m):null,emailAvailable:mailAvailable(env,url)});}
  // Read-only check behind /member#cookie-check: sets two harmless cookies, then reports which came back.
  if(path==='/api/member/cookie-check'&&method==='GET'){
    const response=json({success:true,host:readCookie(request,'__Host-wugong_check')==='1',plain:readCookie(request,'wugong_check')==='1',any:!!request.headers.get('Cookie'),origin:url.origin,userAgent:request.headers.get('User-Agent')||''});
    response.headers.append('Set-Cookie','__Host-wugong_check=1; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600');
    response.headers.append('Set-Cookie','wugong_check=1; Path=/; Max-Age=600');
    return response;
  }
  if(path==='/api/member/physical-card'&&method==='POST'){const m=await session(request,env);await rate(env,'card-claim:'+m.id,5);const number=normalizeCardNumber((await body(request)).cardNumber);if(!number)fail(400,'請填寫吾鋼會員卡編號');if(await readMemberCard(env,m.id))fail(409,'已有會員卡資料，請聯絡客服');try{await cardRegistrationStatement(env,m.id,number).run();}catch(e){if(String(e.message).includes('UNIQUE constraint failed'))fail(409,'已有會員卡資料，請聯絡客服');throw e;}return json({success:true,card:await readMemberCard(env,m.id)});}
  if(path==='/api/member/physical-card'&&method==='GET'){const m=await session(request,env);return json({success:true,card:await readMemberCard(env,m.id)});}
  if(path==='/api/checkout/coupons'&&method==='GET'){const m=await session(request,env);return json({success:true,coupons:await memberSelectableCoupons(env,m.id)});}
  if(path==='/api/member/coupons'&&method==='GET'){
    const m=await session(request,env);
    return json({success:true,...await memberFirstGifts(env,m.id),birthdayCoupons:await memberBirthdayCoupons(env,m.id)});
  }
  if(path==='/api/member/order-messages'){const m=await session(request,env);if(method!=='GET')await rate(env,'buyer-message:'+m.id,30);const result=await orderConversation(request,env,url,m,false,body);if(result.queued){const task=drainNotifications(env).catch(()=>console.error('Conversation email deferred'));if(ctx?.waitUntil)ctx.waitUntil(task);else await task;}return json(result);}
  if(path==='/api/member/newsletter'){const m=await session(request,env);return json({success:true,...await memberNewsletter(request,env,m,method==='POST'?await body(request):null)});}
  if(path==='/api/member/verify-email'&&method==='POST')return consumeEmailToken(request,env,'verify');
  if(path==='/api/member/reset-password'&&method==='POST')return consumeEmailToken(request,env,'reset');
  if(path==='/api/member/resend-verification'&&method==='POST') {
    const m=await session(request,env);if(m.email_verified)return json({success:true,alreadyVerified:true});
    await rate(env,`verify-mail:${m.id}`,3);await sendMemberEmail(env,m,'verify',url);return json({success:true});
  }
  if(path==='/api/member/forgot-password'&&method==='POST') {
    if(!mailAvailable(env,url))fail(503,'寄信服務準備中，請稍後再試');
    await rate(env,`forgot-ip:${request.headers.get('CF-Connecting-IP')||'local'}`,10);
    const address=email((await body(request)).email);await rate(env,`forgot-email:${address}`,3);
    const m=await env.DB.prepare('SELECT * FROM members WHERE email=? AND active=1').bind(address).first();
    if(m){const delivery=sendMemberEmail(env,m,'reset',url).catch(()=>console.error('Password reset email delivery failed'));if(ctx?.waitUntil)ctx.waitUntil(delivery);else await delivery;}
    return json({success:true,message:'若此電子郵件已註冊，您會收到重設密碼連結；請查看收件匣與垃圾郵件。若未收到，請稍後再試。'});
  }
  if(path==='/api/member/register'&&method==='POST') {
    await rate(env,`register:${request.headers.get('CF-Connecting-IP')||'local'}`,8);
    const data=await body(request),p=profile(data),address=email(data.email),secret=password(data.password),stamp=new Date().toISOString();
    if(data.newsletterConsent!==undefined&&typeof data.newsletterConsent!=='boolean')fail(400,'請確認電子報訂閱選項');
    const m={id:crypto.randomUUID(),email:address,...p,created_at:stamp};
    m.password_hash=await hashPassword(secret);
    const registration=env.DB.prepare('INSERT OR IGNORE INTO members(id,email,password_hash,name,birthday,country,phone,address,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(m.id,address,m.password_hash,p.name,p.birthday,p.country,p.phone,p.address,stamp,stamp);
    const physicalNumber=normalizeCardNumber(data.physicalCardNumber);const statements=[registration];if(physicalNumber){await memberCardSchema(env);statements.push(cardRegistrationStatement(env,m.id,physicalNumber));}if(data.newsletterConsent){await newsletterSchema(env);statements.push(newsletterPreferenceStatement(env,m,true));}const [result]=await env.DB.batch(statements);
    if(!result.meta.changes) fail(409,'無法使用這個電子郵件註冊；若已有帳號，請登入');
    let verificationSent=false;
    if(mailAvailable(env,url)){try{await sendMemberEmail(env,m,'verify',url);verificationSent=true;}catch{console.error('Registration verification email delivery failed');}}
    return issueSession(env,m,request,{verificationSent});
  }
  if(path==='/api/member/login-page'&&method==='POST')return loginPage(request,env);
  if(path==='/api/member/login'&&method==='POST')return authenticateMember(request,env,await body(request));
  if(path==='/api/member/logout'&&method==='POST') {
    const m=await session(request,env,false);if(m)await env.DB.prepare('DELETE FROM member_sessions WHERE token_hash=?').bind(m.token_hash).run();
    return json({success:true},200,{'Set-Cookie':cookie('',0)});
  }
  if(path==='/api/member'&&method==='PATCH') {
    const m=await session(request,env),p=profile(await body(request));
    await env.DB.prepare('UPDATE members SET name=?,birthday=?,country=?,phone=?,address=?,updated_at=? WHERE id=?').bind(p.name,p.birthday,p.country,p.phone,p.address,new Date().toISOString(),m.id).run();
    return json({success:true,member:publicMember({...m,...p})});
  }
  if(path==='/api/member/password'&&method==='POST') {
    const m=await session(request,env);await rate(env,`password:${m.id}`,8);
    const data=await body(request),secret=password(data.password);
    if(typeof data.currentPassword!=='string'||data.currentPassword.length>128||!await verifyPassword(data.currentPassword,m.password_hash))fail(400,'目前密碼不正確');
    await env.DB.batch([env.DB.prepare('UPDATE members SET password_hash=?,updated_at=? WHERE id=?').bind(await hashPassword(secret),new Date().toISOString(),m.id),env.DB.prepare('DELETE FROM member_sessions WHERE member_id=?').bind(m.id),env.DB.prepare('DELETE FROM member_email_tokens WHERE member_id=?').bind(m.id)]);
    return json({success:true},200,{'Set-Cookie':cookie('',0)});
  }
  if(path==='/api/member/orders/delete'&&method==='POST'){const m=await session(request,env);await rate(env,'member-cancel:'+m.id,30);const d=await body(request);const result=await deleteMemberUnpaidOrder(env,m,text(d.orderNumber,60,'訂單編號'));const delivery=drainNotifications(env).catch(()=>console.error('Deletion notice deferred'));if(ctx?.waitUntil)ctx.waitUntil(delivery);else await delivery;return json({success:true,...result});}
  if(path==='/api/member/orders/cancel'&&method==='POST'){const m=await session(request,env);await rate(env,'member-cancel:'+m.id,30);const d=await body(request);await cancelUnpaidOrder(env,m,text(d.orderNumber,60,'訂單編號'));return json({success:true});}
  if((path==='/api/member/orders'||path.startsWith('/api/member/orders/'))&&method==='GET') {
    const m=await session(request,env);await expireReservations(env);
    const base='SELECT o.order_number,o.customer_name,o.phone,o.email,o.address,o.shipping,o.payment,o.note,o.items,o.total,o.status,o.created_at,mo.shipping_country,EXISTS(SELECT 1 FROM payment_attempts p WHERE p.order_number=o.order_number AND p.reported_at IS NOT NULL) AS payment_reported,EXISTS(SELECT 1 FROM payment_receipts p WHERE p.order_number=o.order_number) AS payment_received,(SELECT state FROM checkout_reservations WHERE order_number=o.order_number) AS reservation_state,(SELECT expires_at FROM checkout_reservations WHERE order_number=o.order_number) AS reserved_until FROM orders o JOIN member_orders mo ON mo.order_number=o.order_number WHERE mo.member_id=?';
    if(path!=='/api/member/orders') {
      const order=await env.DB.prepare(base+' AND o.order_number=?').bind(m.id,decodeURIComponent(path.slice('/api/member/orders/'.length))).first();
      if(!order)fail(404,'找不到此訂單');return json({success:true,order:{...order,live_mode:liveEnabled(env),factory_date:await factoryDateForOrder(env,order.order_number),invoice:order.payment==='paypal_invoice'?await readInvoice(env,order.order_number):null}});
    }
    const page=Math.floor(Math.max(1,Math.min(100000,Number(url.searchParams.get('page'))||1)));
    await memberHiddenOrdersSchema(env);
    const result=await env.DB.prepare(base+" AND NOT ((o.status IN ('cancelled','expired') OR (o.status='pending' AND NOT EXISTS(SELECT 1 FROM payment_receipts p WHERE p.order_number=o.order_number))) AND EXISTS(SELECT 1 FROM member_hidden_orders h WHERE h.order_number=o.order_number AND h.member_id=mo.member_id)) ORDER BY o.id DESC LIMIT 21 OFFSET ?").bind(m.id,(page-1)*20).all();
    return json({success:true,orders:await Promise.all(result.results.slice(0,20).map(async o=>({...o,invoice:o.payment==='paypal_invoice'?await readInvoice(env,o.order_number):null}))),hasMore:result.results.length>20});
  }
  if(path==='/api/shipping'&&method==='GET')return json({success:true,regions:await shippingRegions(env)});
  if(path==='/api/payments/methods'&&method==='GET'){await session(request,env);const country=url.searchParams.get('country'),regions=await shippingRegions(env);return json({success:true,methods:regions.some(r=>r.country===country&&r.fee!==null)?methods(env,country):{ecpay:false,bank:false,linepay:false,paypal:false}});}
  if(['/api/payments/start','/api/payments/confirm','/api/payments/bank/report','/api/payments/linepay/report'].includes(path)&&method==='POST'){
    const m=await session(request,env);sandbox(env);await rate(env,'payments:'+m.id,40);const data=await body(request);
    const order=await env.DB.prepare('SELECT o.*,mo.shipping_country FROM orders o JOIN member_orders mo ON mo.order_number=o.order_number WHERE o.order_number=? AND mo.member_id=?').bind(text(data.orderNumber,60,'訂單編號'),m.id).first();
    if(!order)fail(404,'找不到此訂單');
    if(path==='/api/payments/start'){await memberHiddenOrdersSchema(env);if(await env.DB.prepare('SELECT 1 FROM member_hidden_orders WHERE order_number=? AND member_id=?').bind(order.order_number,m.id).first())fail(409,'此訂單已從購買紀錄移除，請勿繼續付款；如已付款請聯絡客服。');return json({success:true,...await start(order,env)});}
    if(path==='/api/payments/confirm'){await confirm(order,env,data);return json({success:true});}
    if(path==='/api/payments/linepay/report'){await reportLinePay(env,order,data);await drainNotifications(env);return json({success:true,message:'已收到 LINE Pay 付款回報，待人工核對；回報不代表付款完成'});}
    if(liveEnabled(env)){await reportBank(env,order,data);await drainNotifications(env);return json({success:true,message:'已收到回報，待人工核對；回報不代表付款完成'});}
    if(order.payment!=='bank'||order.status!=='pending')fail(409,'此訂單無法回報匯款');
    if(!/^\d{5}$/.test(data.last5||'')||!/^\d{4}-\d{2}-\d{2}$/.test(data.date||''))fail(400,'請輸入匯款帳號末五碼與日期');
    const stamp=Date.parse(data.date+'T00:00:00+08:00');
    if(!Number.isFinite(stamp)||data.date>new Date(Date.now()+8*3600000).toISOString().slice(0,10)||data.date<new Date(Date.parse(order.created_at)+8*3600000).toISOString().slice(0,10))fail(400,'請確認匯款日期');
    const result=await env.DB.prepare("UPDATE payment_attempts SET remittance_last5=?,remittance_date=?,reported_at=? WHERE order_number=? AND provider='bank' AND due_at>? AND EXISTS(SELECT 1 FROM checkout_reservations r WHERE r.order_number=payment_attempts.order_number AND r.state='paying')").bind(data.last5,data.date,new Date().toISOString(),order.order_number,new Date().toISOString()).run();
    if(!result.meta.changes)fail(409,'匯款期限已過或尚未取得匯款資料');
    return json({success:true,message:'已收到回報，待人工核對；回報不代表付款完成'});
  }
  if(path==='/api/checkout/quote'&&method==='POST'){const m=await session(request,env);sandbox(env);await expireReservations(env);const d=await body(request),q=await memberCardQuote(env,await discountQuote(env,await catalogQuote(env,d.items),d.coupon,m.id),m.id);await checkStock(env,q.items);if(d.country&&!COUNTRY_CODES.includes(d.country))fail(400,'請選擇收件國家');if(d.country&&d.country!=='TW'&&q.coupon?.gift_kind==='ink'&&q.coupon?.kind==='gift')fail(400,'墨水贈品僅寄送台灣');const {gift:firstGift,reason:firstGiftReason}=await firstGiftDetails(env,q,m.id,d.country,d.firstCoupon,d.phone),offers=await firstOffers(env,q,m.id,d.country,d.phone);await shippingQuote(env,q,d.country,false,offers);const mellowisle=offers.find(e=>e.offer.id==='mellowisle-shipping');const recommended=await recommendedBenefit(env,q,m.id);return json({success:true,...q,recommended,firstOffers:publicOffers(offers),firstOfferPhone:offers.some(e=>e.applied&&e.reason==='enterPhone'),firstShippingReason:mellowisle?mellowisle.applied&&mellowisle.offer.kind==='shipping'&&q.shippingReady&&!mellowisle.value?'free':mellowisle.reason:'brand',firstGift,firstGiftReason,firstGiftKey:firstGiftKey(firstGift),giftNotice,coupon:q.coupon?.code||null});}
  if(path==='/api/payments/ecpay/start'&&method==='POST'){
    const m=await session(request,env);sandbox(env);const data=await body(request);
    const order=await env.DB.prepare('SELECT o.* FROM orders o JOIN member_orders mo ON mo.order_number=o.order_number WHERE o.order_number=? AND mo.member_id=?').bind(text(data.orderNumber,60,'訂單編號'),m.id).first();
    if(!order)fail(404,'找不到此訂單');await memberHiddenOrdersSchema(env);
    if(await env.DB.prepare('SELECT 1 FROM member_hidden_orders WHERE order_number=? AND member_id=?').bind(order.order_number,m.id).first())fail(409,'此訂單已從購買紀錄移除，請勿繼續付款；如已付款請聯絡客服。');
    return json({success:true,...await paymentForm(order,env)});
  }
  if(path==='/api/order'&&method==='POST') {
    const m=await session(request,env);await rate(env,`orders:${m.id}`,30);
    const order=await body(request),c=order.customer||{},key=request.headers.get('Idempotency-Key');
    if(!key||!/^[a-zA-Z0-9-]{16,80}$/.test(key))fail(400,'請重新整理結帳頁後再試');
    const previous=await env.DB.prepare('SELECT order_number FROM member_orders WHERE member_id=? AND request_key=?').bind(m.id,key).first();
    if(previous)return json({success:true,orderNumber:previous.order_number});
    const manual=order.shipping==='cvs_manual'?order.manualStore:null;
    if(order.shipping==='cvs_manual'&&(!manual||!['UNIMARTC2C','FAMIC2C'].includes(manual.brand)))fail(400,'請填寫人工超商取貨資料');
    const manualBrand=manual?(manual.brand==='UNIMARTC2C'?'7-ELEVEN':'全家'):null;
    const name=text(manual?manual.name:c.name,100,'收件人姓名'),phone=text(manual?manual.phone:c.phone,40,'電話');
    const store=order.shipping==='cvs'?await selectedStore(env,m,order.storeToken):null;
    if((store||manual)&&(c.country!=='TW'||!['bank','ecpay','ecpay_twqr','linepay'].includes(order.payment)))fail(400,'超商取貨限台灣信用卡、歐付寶 TWQR、吾鋼 LINE Pay 或自行匯款');
    if((store||manual)&&!/^09[0-9]{8}$/.test(phone))fail(400,'超商取貨請填寫 09 開頭的十碼手機號碼');
    const address=store?`${store.brand} ${store.name}（門市代碼 ${store.storeId}） ${store.address}`:manual?manualBrand+' '+text(manual.storeName,100,'門市名稱')+'（人工確認門市）':text(c.address,500,'收件地址');
    if(!COUNTRY_CODES.includes(c.country))fail(400,'請選擇收件國家／地區');
    sandbox(env);
    await expireReservations(env);
    const q=await memberCardQuote(env,await discountQuote(env,await catalogQuote(env,order.items),order.coupon,m.id),m.id);
    const offers=await firstOffers(env,q,m.id,c.country,phone);await shippingQuote(env,q,c.country,true,offers);const {items,total}=q,offerNotes=appliedOffers(offers).map(offerNote).join('');
    if(store&&total-q.shippingFee>20000)fail(400,'商品金額超過 NT$20,000，請選擇郵局包裹或聯絡我們安排人工超商取貨');
    if(manual&&total-q.shippingFee<=20000)fail(400,'請使用超商地圖選店');
    if(c.country!=='TW'&&(items.some(i=>i.category==='ink')||q.coupon?.kind==='gift'&&q.coupon.gift_kind==='ink'))fail(400,'墨水（含贈品）僅寄送台灣，請移除墨水商品或更換優惠券後再結帳');
    const firstGift=await firstGiftQuote(env,q,m.id,c.country,order.firstCoupon,phone);if(firstGift?.kind==='ink'&&c.country!=='TW')fail(400,'墨水贈品僅寄送台灣');
    if(order.expectedFirstGift!==undefined&&order.expectedFirstGift!==firstGiftKey(firstGift))fail(409,'首購贈品已變更，請重新確認結帳內容');
    const shipping=store?store.brand+' 超商取貨（已付款後寄出／門市不收款）':manual?manualBrand+' 超商取貨（高額訂單／請聯絡買家確認門市／管理員人工寄出／門市不收款）':c.country==='TW'?(total-q.shippingFee>20000?'郵局包裹':'宅配'):'海外郵寄／快遞',payment=text(order.payment,30,'付款方式'),note=text(order.note??'',1000,'備註',false);
    const saleNote=(items.some(i=>i.originalPrice)?'\n限時優惠：'+items.filter(i=>i.originalPrice).map(i=>i.product+'／'+i.nib+'「'+i.promotion+'」原價 NT$'+i.originalPrice+' → 優惠價 NT$'+i.price).join('；'):'');
    if(methods(env,c.country)[payment]!==true)fail(400,'此付款方式尚未設定或不適用收件國家');
    if(payment==='ecpay_twqr'&&(total<6||total>49999))fail(400,'TWQR 單筆限 NT$6～49,999，請改用其他付款方式');
    if(order.expectedTotal!==total)fail(409,'商品金額或運費已更新，請重新整理後確認');
    await notificationSchema(env);
    const createdAt=new Date().toISOString();
    if(liveEnabled(env))await liveSchema(env);
    const bank=payment==='bank'?bankConfig(env):null,dueAt=bank||payment==='linepay'?new Date(Date.parse(createdAt)+(bank?.days||3)*86400000).toISOString():null;
    const taiwanOffset=8*3600000,dayLength=24*3600000;
    const taiwanDay=new Date(Date.parse(createdAt)+taiwanOffset).toISOString().slice(0,10);
    const dayStart=Date.parse(taiwanDay)-taiwanOffset,prefix=taiwanDay.replaceAll('-','');
    const sequenceQuery=env.DB.prepare(`SELECT MAX(COUNT(*),COALESCE(MAX(CASE WHEN substr(order_number,1,8)=? THEN CAST(substr(order_number,9) AS INTEGER) END),0))+1 AS sequence
      FROM orders WHERE created_at>=? AND created_at<?`).bind(prefix,new Date(dayStart).toISOString(),new Date(dayStart+dayLength).toISOString());
    let number;
    for(let attempt=0;attempt<8;attempt++){
      const {sequence}=await sequenceQuery.first();
      number=prefix+String(sequence).padStart(3,'0');
      try{await env.DB.batch([
      ...catalogGuards(env,items),
      env.DB.prepare('INSERT INTO orders(order_number,customer_name,phone,email,address,shipping,payment,note,items,total,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(number,name,phone,m.email,address,shipping,payment,note+saleNote+'\n吾鋼會員卡折抵：NT$'+q.memberCardDiscount+(q.memberCard.qualifies?'\n符合吾鋼會員卡發卡資格（須隨貨寄出）':'')+'\n配送運費：NT$'+q.shippingFee+offerNotes+(q.gift?'\n優惠券贈品：'+q.gift:'')+(firstGift?'\n首購贈品'+(firstGift.code?'（'+firstGift.code+'）':'')+'：'+firstGift.description+'\n'+giftNotice:''),JSON.stringify(items),total,'pending',createdAt),
      notificationStatement(env,{order_number:number,created_at:createdAt,email:m.email,country:c.country,items,total,payment,shipping,address,note:note+saleNote+(q.memberCard.qualifies?"\n本單符合吾鋼會員卡資格，請於後台登錄實體卡號並隨貨寄出。":"")+(q.memberCardDiscount?"\n會員卡折抵 NT$"+q.memberCardDiscount:"")+offerNotes}),
      buyerNotificationStatement(env,{order_number:number,created_at:createdAt,email:m.email,items,total,payment,bank,dueAt,shipping,address},'confirmed'),
      env.DB.prepare('INSERT INTO member_orders(order_number,member_id,shipping_country,request_key) VALUES (?,?,?,?)').bind(number,m.id,c.country,key),
      ...memberCardOrderStatements(env,q,m.id,number),...storeStatements(env,store,m,number),...shippingStatements(env,q,number),...reserveStatements(env,number,items,payment),
      ...(liveEnabled(env)?[env.DB.prepare('INSERT INTO live_orders(order_number,created_at) VALUES (?,?)').bind(number,createdAt)]:[]),
      ...((bank||payment==='linepay')&&liveEnabled(env)?[env.DB.prepare("INSERT INTO payment_attempts(order_number,provider,state,bank_details,due_at) VALUES (?,?,?,?,?)").bind(number,payment,crypto.randomUUID(),bank?JSON.stringify(bank):'linepay-qr-v1',dueAt),env.DB.prepare("UPDATE checkout_reservations SET state='paying',expires_at=? WHERE order_number=?").bind(dueAt,number)]:[]),...couponStatements(env,q,m.id,number),...firstGiftStatements(env,firstGift,m.id,number,giftPhone(phone,c.country)),...firstOfferStatements(env,offers,m.id,number,giftPhone(phone,c.country))
      ]);break;}catch(error){
        const retry=await env.DB.prepare('SELECT order_number FROM member_orders WHERE member_id=? AND request_key=?').bind(m.id,key).first();
        if(retry)return json({success:true,orderNumber:retry.order_number});
        if(error.message?.includes('CHECK constraint failed: quantity'))fail(409,'商品庫存不足，請調整數量後再試');
        if(!error.message?.includes('UNIQUE constraint failed: orders.order_number'))throw error;
        if(attempt===7)fail(503,'訂單處理中，請稍後再試');
      }
    }
    const delivery=drainNotifications(env).catch(()=>console.error('Order notification delivery deferred'));
    if(ctx?.waitUntil)ctx.waitUntil(delivery);else await delivery;
    return json({success:true,orderNumber:number});
  }
  fail(404,'找不到此功能');
}
const publicSearchSite=url=>url.origin==='https://wugong-pen.com';
const privateSearchPath=url=>/^\/(?:admin(?:[-/.]|$)|api(?:\/|$)|member(?:[./]|$)|cart(?:[./]|$)|checkout(?:[./]|$)|payment-return(?:[./]|$)|logistics(?:\/|$)|cvs(?:\/|$)|newsletter(?:\/|$)|birthday-greetings(?:\/|$)|annual-greetings(?:\/|$)|wugong-linepay-qr\.png$)/i.test(url.pathname)||url.searchParams.has('homepage-preview');
const publicRobots=['User-agent: *','Allow: /','Allow: /member-idle.js',...['payment-return','api/admin','api/member','api/orders','api/order/','api/payments','api/checkout','logistics/','cvs/','newsletter/','birthday-greetings/','annual-greetings/','wugong-linepay-qr.png'].map(path=>'Disallow: /'+path),'Disallow: /*?*homepage-preview=','Sitemap: https://wugong-pen.com/sitemap.xml',''].join('\n');
// Addresses from the previous shop, still listed by Google, move permanently to their current pages.
const oldProducts={34:'product-egypt',35:'product-lushan',36:'product-huangshan',37:'product-fuji',38:'pojun-偃月刀尖',39:'sihuang-brass-偃月刀尖'};
for(const id of [15,19,20,21,22,23,24,25,26,27,29,30,31,32,40])oldProducts[id]='legacy-'+id;
const oldCategories={'世界奇木系列':'wugong-wood','傳統工藝':'wugong-traditional','手工墨水':'wugong-ink','特殊筆款':'wugong-special'};
export function oldShopRedirect(url){
  let path;try{path=decodeURIComponent(url.pathname);}catch{return null;}
  let [route,...extra]=path.split('&');
  const query=new URLSearchParams(extra.join('&'));
  for(const [key,value] of url.searchParams)if(!query.has(key))query.set(key,value);
  if(route==='/index.php')route='/'+(query.get('route')||'');
  route=route.replace(/\/+$/,'')||'/';
  if(route==='/')return path.startsWith('/index.php')?'/':null;
  if(route==='/product/product'){const sku=Object.hasOwn(oldProducts,query.get('product_id'))&&oldProducts[query.get('product_id')];return sku?'/product?sku='+encodeURIComponent(sku):'/shop';}
  if(Object.hasOwn(oldCategories,route.slice(1)))return '/shop?category='+oldCategories[route.slice(1)];
  if(/^\/(?:product\/(?:category|search|latest|special)|latest|special|bestsellers|search)$/.test(route))return '/shop';
  if(/^\/(?:blog(?:\/.*)?|information\/(?:news|notice))$/.test(route))return '/content';
  if(/^\/(?:contact|information\/contact|pages\/聯絡我們)$/.test(route))return '/inquiry';
  if(/^\/(?:account(?:\/.*)?|login|order|guestorder|return)$/.test(route))return '/member';
  if(/^\/(?:pages\/[^/]+|sitemap|common\/home)$/.test(route))return '/';
  return null;
}
// Pages are served without .html, so links go straight there instead of through a redirect.
export const cleanLink=href=>href.replace(/^\/(brands|content|article|shop|product|nib-guide|official-social|shopping-guide|inquiry|privacy|cart|member)\.html(?=$|[?#])/,'/$1');
// Search metadata is optional: a lookup failure must never block the page itself.
const siteRead=(env,path)=>{const url=new URL(path,SITE);return url.pathname.startsWith('/api/content')?publicContent(env,url):publicCommerce(new Request(url),env,url);};
const squash=v=>String(v??'').trim().replace(/\s+/g,' ');
const translated=new Map(Object.entries(productTranslations).map(([source,en])=>[squash(source),en]));
const withEnglish=p=>({...p,english:{...p.english,name:p.english?.name||translated.get(squash(p.name))||'',description:p.english?.description||translated.get(squash(p.description))||''}});
async function pageMeta(env,url){
  const path=pagePath(url.pathname),search=url.searchParams;
  try{
    if(path==='/product'){
      const key=search.get('sku')?'sku':'family',value=search.get(key);if(!value)return {noindex:true};
      let {products}=await siteRead(env,'/api/catalog?'+new URLSearchParams({[key]:value}));
      if(key==='sku'&&products.length)({products}=await siteRead(env,'/api/catalog?'+new URLSearchParams({family:products[0].family})));
      const taiwan=(await shippingRegions(env).catch(()=>[])).find(r=>r.country==='TW');
      return productMeta(products.map(withEnglish),search,taiwan);
    }
    if(path==='/article')return articleMeta((await siteRead(env,'/api/content-entry?'+new URLSearchParams({id:search.get('id')||''}))).entry,search);
    let label='';const category=path==='/shop'?search.get('category'):'';
    if(category){
      const {categories}=await siteRead(env,'/api/categories'),found=categories.find(c=>c.id===category),parent=found&&categories.find(c=>c.id===found.parent);
      label=found?(parent?parent.name+'／'+found.name:found.name+'／全部'):({pen:'手工鋼筆',ink:'手工墨水',craft:'工藝收藏'}[category]||'');
    }
    return staticMeta(path,search,label);
  }catch(error){if(error.status===404)return {noindex:true};console.error('Search metadata skipped',error.message);return null;}
}
const hasPageMeta=url=>{const path=pagePath(url.pathname);return Object.hasOwn(pages,path)||path==='/product'||path==='/article';};
async function publicSitemap(env){
  const all=async(path,key)=>{const items=[];for(let page=1;page<=40;page++){const data=await siteRead(env,path+'?page='+page);items.push(...data[key]);if(!data.hasMore)break;}return items;};
  let products=[],entries=[],categories=[];
  try{products=(await all('/api/catalog','products')).map(withEnglish);}catch(error){console.error('Sitemap products skipped',error.message);}
  try{entries=await all('/api/content','entries');}catch(error){console.error('Sitemap articles skipped',error.message);}
  try{categories=(await env.DB.prepare('SELECT DISTINCT pc.category_id AS id FROM product_categories pc JOIN products p ON p.sku=pc.sku WHERE p.active=1 AND '+listingOpen('p.family')+' ORDER BY id').all()).results.map(c=>c.id);}catch(error){console.error('Sitemap categories skipped',error.message);}
  return sitemapXml(products,entries,categories);
}
export default {
  async scheduled(event,env){await retireHomepageCollections(env).catch(e=>console.error("Collection retirement deferred",e.message));await queueNewYearGreetings(env);await queueBirthdayGreetings(env).catch(e=>console.error('Birthday coupons deferred',e.message));await prepareNewsletterDeliveries(env);await drainNotifications(env);if(env.APP_ENV==='staging'||liveEnabled(env)){await expireReservations(env);await reconcilePayments(env);await reconcileEcpay(env);}},
  async fetch(request,env,ctx) {
    const url=new URL(request.url);
    // Links opened in the Facebook or LINE browser can arrive on plain http, where login cookies are refused
    // and checkout cannot run. Chrome upgrades such links by itself; in-app browsers do not.
    if(url.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname)){
      url.protocol='https:';
      return new Response(null,{status:['GET','HEAD'].includes(request.method)?301:308,headers:{Location:url.href,'Cache-Control':'public, max-age=3600'}});
    }
    try{
      let response;
      if(url.pathname==='/logistics/notify')response=await logisticsNotify(request,env);
      else if(url.pathname==='/cvs/return')response=await storeMapReturn(request,env);
      else if(url.pathname==='/newsletter/unsubscribe')response=await newsletterUnsubscribe(request,env);
      else if(url.pathname==='/birthday-greetings/unsubscribe')response=await birthdayUnsubscribe(request,env);
      else if(url.pathname==='/annual-greetings/unsubscribe')response=await annualUnsubscribe(request,env);
      else if(url.pathname==='/'&&url.searchParams.get('homepage-preview')==='1'&&!await adminSession(request,env,false))response=new Response(null,{status:303,headers:{Location:'/admin-login.html','Cache-Control':'no-store'}});
      else if(url.pathname.startsWith('/media/'))response=await publicCommerce(request,env,url)||new Response(null,{status:404});
      else if(url.pathname==='/member-idle.js')response=new Response('(function(){const __name=(target)=>target;('+idleClient.toString()+')();('+contextMenuGuard.toString()+')();})();',{headers:{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-store'}});
      else if(url.pathname.startsWith('/api/'))response=await api(request,env,url,ctx);
      else if((/^\/admin(?:\/|$)/i.test(url.pathname)||/^\/admin-(?!login(?:\.html)?\/?$)[^/.]+(?:\.html)?\/?$/i.test(url.pathname))&&!await adminSession(request,env,false))response=new Response(null,{status:303,headers:{Location:'/admin-login.html','Cache-Control':'no-store'}});
      else if(url.pathname==='/robots.txt')response=new Response(publicSearchSite(url)?publicRobots:'User-agent: *\nDisallow: /\n',{headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'public, max-age=300'}});
      else if(url.pathname==='/sitemap.xml')response=publicSearchSite(url)?new Response(await publicSitemap(env),{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=300'}}):new Response(null,{status:404});
      else if(/^\/checkout(?:\.html)?\/?$/.test(url.pathname)&&!await session(request,env,false)){
        // A page load cannot carry the tab session, so the page itself sends signed-out visitors to login. Order data stays behind the API.
        const headers=new Headers(request.headers);headers.delete('If-None-Match');headers.delete('If-Modified-Since');
        response=await env.ASSETS.fetch(new Request(request,{headers}));
        if(typeof HTMLRewriter!=='undefined'&&response.headers.get('Content-Type')?.includes('text/html'))response=new HTMLRewriter().on('head',{element(el){el.prepend('<meta name="wugong-login-required" content="1"><script src="/member-idle.js"></script>',{html:true});}}).transform(response);
      }
      else{
        const moved=['GET','HEAD'].includes(request.method)&&oldShopRedirect(url);
        if(moved)return new Response(null,{status:301,headers:{Location:moved,'Cache-Control':'public, max-age=3600'}});
        if(/^\/collection(?:\.html)?\/?$/.test(url.pathname))return new Response(null,{status:302,headers:{Location:'/content','Cache-Control':'no-store'}});
        const workshopPage=url.pathname.match(/^\/(mellowisle-(?:pens|collaborations))(?:\.html)?\/?$/);
        if(workshopPage)return new Response(null,{status:302,headers:{Location:'/shop?category='+workshopPage[1],'Cache-Control':'no-store'}});
        const legacy=url.pathname.match(/^\/product-(egypt|fuji|huangshan|lushan|pojun|sihuang)(?:\.html)?\/?$/);
        if(/^\/category-(craft|special)(?:\.html)?\/?$/.test(url.pathname))return new Response(null,{status:302,headers:{Location:'/shop?category=pen','Cache-Control':'no-store'}});
        if(legacy)return new Response(null,{status:302,headers:{Location:'/product?family='+encodeURIComponent('product-'+legacy[1]),'Cache-Control':'no-store'}});
        const brandPage=url.pathname.match(/^\/(change|mellowisle)(?:\.html)?\/?$/);
        if(brandPage)return new Response(null,{status:302,headers:{Location:'/'+url.search+'#shop-'+brandPage[1],'Cache-Control':'no-store'}});
        const seo=publicSearchSite(url)&&request.method==='GET'&&hasPageMeta(url)&&url.searchParams.get('homepage-preview')!=='1';
        // Page metadata changes without the asset changing, so skip conditional requests here.
        if(seo){const headers=new Headers(request.headers);headers.delete('If-None-Match');headers.delete('If-Modified-Since');response=await env.ASSETS.fetch(new Request(request,{headers}));}
        else response=await env.ASSETS.fetch(request);
        // A page that does not exist sends visitors home; missing files and private or service paths keep their 404.
        if(response.status===404&&['GET','HEAD'].includes(request.method)&&(request.headers.get('Accept')||'').includes('text/html')&&!privateSearchPath(url)&&!/\.(?!html?$)[a-z0-9]+$/i.test(url.pathname))return new Response(null,{status:302,headers:{Location:url.searchParams.get('lang')==='en'?'/?lang=en':'/','Cache-Control':'no-store'}});
        if(seo&&typeof HTMLRewriter!=='undefined'&&response.ok&&response.headers.get('Content-Type')?.includes('text/html')){
          const meta=await pageMeta(env,url);
          if(meta){
            const rewriter=new HTMLRewriter().on('head',{element(el){el.append(headTags(meta),{html:true});}});
            if(meta.title)rewriter.on('title',{element(el){el.setInnerContent(meta.title);}});
            if(meta.description)rewriter.on('meta[name="description"]',{element(el){el.remove();}});
            if(meta.canonical||meta.noindex)rewriter.on('link[rel="canonical"]',{element(el){el.remove();}});
            response=rewriter.transform(response);response=new Response(response.body,response);response.headers.delete('ETag');response.headers.delete('Last-Modified');
          }
        }
        if(typeof HTMLRewriter!=='undefined'&&response.headers.get('Content-Type')?.includes('text/html')&&!url.pathname.startsWith('/admin')&&url.searchParams.get('homepage-preview')!=='1')response=new HTMLRewriter().on('a[href]',{element(el){const href=el.getAttribute('href'),link=cleanLink(href);if(link!==href)el.setAttribute('href',link);}}).on('head',{element(el){el.prepend('<script src="/member-idle.js"></script>',{html:true});}}).transform(response);
        if(env.APP_ENV==='staging'&&!liveEnabled(env)&&response.headers.get('Content-Type')?.includes('text/html')&&!url.pathname.startsWith('/admin'))response=new HTMLRewriter().on('body',{element(el){el.prepend('<aside role="note" style="background:#fff1c2;color:#342300;padding:12px 16px;text-align:center;font:600 16px/1.5 sans-serif">網站建置中｜尚未開放正式收款，請勿匯款。</aside>',{html:true});}}).transform(response);
      }
      const result=new Response(response.body,response);
      if(url.protocol==='https:')result.headers.set('Strict-Transport-Security','max-age=2592000');
      result.headers.set('X-Content-Type-Options','nosniff');result.headers.set('Referrer-Policy','same-origin');result.headers.set('X-Frame-Options','DENY');
      if(/^\/(?:admin|api\/admin)/i.test(url.pathname)||['/api/orders','/api/order/status'].includes(url.pathname)) {
        result.headers.set('Cache-Control','no-store');result.headers.set('X-Robots-Tag','noindex, nofollow, noarchive');
        result.headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-src 'self' https://www.youtube-nocookie.com; base-uri 'none'; form-action 'self' https://logistics.ecpay.com.tw; frame-ancestors 'none'");
      }
      if(!publicSearchSite(url)||privateSearchPath(url))result.headers.set('X-Robots-Tag','noindex, nofollow, noarchive');
      if(url.pathname==='/'&&url.searchParams.get('homepage-preview')==='1'){result.headers.set('X-Frame-Options','SAMEORIGIN');result.headers.set('Content-Security-Policy',"frame-ancestors 'self'");result.headers.set('Cache-Control','no-store');result.headers.set('X-Robots-Tag','noindex, nofollow, noarchive');}
      if(/^\/(member|checkout)(\.html)?\/?$/.test(url.pathname))result.headers.set('Cache-Control','no-store');
      if(/^\/member(\.html)?\/?$/.test(url.pathname))result.headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
      return result;
    }catch(error){if(error.message?.includes('UNIQUE constraint failed: first_offer_claims'))error=new HttpError(409,'首購免運券已由另一筆訂單保留，請重新整理後確認');if(error.message?.includes('UNIQUE constraint failed: first_purchase_claims'))error=new HttpError(409,'首購贈品已由另一筆訂單保留，請重新整理後確認');if(error.message?.includes('CHECK constraint failed: ok'))error=new HttpError(409,'資料已變更，請重新整理後再操作');if(!(error instanceof HttpError)) console.error("Member request failed", error.name, error.message); return json({success:false,error:error instanceof HttpError||[400,404,405,409,503].includes(error.status)?error.message:'服務暫時無法使用，請稍後再試'},error.status||500,env.APP_ENV==='staging'?{'X-Robots-Tag':'noindex, nofollow, noarchive'}:{});}
  }
};
