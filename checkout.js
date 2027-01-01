import {setupStore,restoreStore,syncStore,storeToken,setStoreAmount,manualStore,validateManualStore} from './checkout-store.js?v=20261225-coupons';
import {loadItemTranslations,registerTranslation,translateText} from './i18n.js';
import {countryOptions} from './countries.js';
import {priceNodes} from './sale-view.js';
const $=id=>document.getElementById(id);
let member=null,busy=false,expectedTotal=null,pendingOrder=null,pendingPayment=null;
let couponCode='',expectedFirstGift='',shippingReady=false,quoteSequence=0;
const checkoutPhone=()=>manualStore()?.phone??$('phone').value;
function applyQuote(d){$('physicalCardDiscount').textContent='−NT$'+(d.memberCardDiscount||0).toLocaleString();$('physicalCardNotice').textContent=d.memberCard?.qualifies?'本筆符合吾鋼會員卡資格，卡片將隨商品寄出（本筆不適用會員卡折扣）。':'';showRecommendation(d);expectedFirstGift=d.firstGiftKey;setStoreAmount(d.total-(d.shippingFee||0));shippingReady=d.shippingReady===true;expectedTotal=shippingReady?d.total:null;$('subtotal').textContent='NT$'+d.subtotal.toLocaleString();$('total').textContent=shippingReady?'NT$'+d.total.toLocaleString():'待確認運費';$('shippingSummary').textContent=shippingReady?'運費：NT$'+d.shippingFee.toLocaleString()+(d.firstShippingDiscount?'（首購免運券已折抵 NT$'+d.firstShippingDiscount.toLocaleString()+'）':''):d.shippingMessage;showFirstGift(d.firstGift,d.firstGiftReason);showFirstShipping(d);}
const requestKey=crypto.randomUUID();
const message=$('checkoutMessage');
function show(value){message.textContent=value;}
function cart(){try{return JSON.parse(localStorage.getItem('wugongCart'))||[];}catch{return[];}}
function render(){const items=cart();void loadItemTranslations(items);$('orderItems').replaceChildren();if(!items.length){show('購物車目前沒有商品。');return;}
  let total=0;for(const item of items){const row=document.createElement('div');row.className='order-item';const image=document.createElement('img');image.alt='';if(/^(?:\/media\/[a-f0-9]{64}|\/?[\w.-]+\.(?:jpe?g|png|webp))$/i.test(item.image||''))image.src=item.image;const label=document.createElement('div');label.textContent=`${item.product}${item.nib?' · '+item.nib:''} × ${item.quantity}`;const cost=document.createElement('div');const value=Number(item.price)*Number(item.quantity);const original=Number(item.originalPrice)*Number(item.quantity);if(original>value)cost.append(...priceNodes({price:value,sale:{original}}));else cost.textContent=`NT$${value.toLocaleString()}`;total+=value;row.append(image,label,cost);$('orderItems').append(row);}$('subtotal').textContent=$('total').textContent=`NT$${total.toLocaleString()}`;
}

const couponPanel=document.createElement('section');
couponPanel.className='checkout-coupons';
couponPanel.innerHTML='<h3>首購優惠</h3><p id="firstGiftSummary" role="status">正在確認首購優惠…</p><p id="firstShippingSummary" role="status" hidden></p><p id="firstGiftPhone" hidden>請填寫收件電話以確認首購優惠。</p><p><a href="/member.html#memberCoupons">查看我的優惠券</a></p><label for="checkoutCoupon">優惠券折扣碼</label><select id="checkoutCoupon" disabled><option value=""></option></select><button type="button" id="applyCoupon">套用／清除優惠券</button><p id="couponSummary"></p>';
$('orderItems').after(couponPanel);const shippingSummary=document.createElement('p');shippingSummary.id='shippingSummary';shippingSummary.setAttribute('role','status');couponPanel.after(shippingSummary);
let couponPicks=0;
async function loadCoupons(){
 // The menu always exists; it stays blank when nothing can be redeemed or the list is unavailable.
 const select=$('checkoutCoupon'),kept=select.value;let coupons=[];
 try{const r=await fetch('/api/checkout/coupons',{cache:'no-store'}),d=await r.json();if(r.ok&&d.success)coupons=d.coupons;}catch{}
 select.replaceChildren(new Option('',''),...coupons.map(c=>{const option=new Option(couponText(c),c.code);option.dataset.label=option.textContent;if(c.birthday)option.dataset.birthday='1';return option;}));
 select.value=coupons.some(c=>c.code===kept)?kept:'';
}
// Marks the choice that costs least for this cart. The member still decides; the blank choice uses the membership card.
function showRecommendation(d){
 const card='吾鋼會員卡折扣';
 for(const option of $('checkoutCoupon').options){
  const label=option.value?option.dataset.label:d.memberCard?.available>0?card:'';
  const advised=d.recommended&&d.recommended===(option.value||'CARD'),text=advised?label+'（建議）':label;
  if(advised)registerTranslation(text,translateText(label)+' (Recommended)');option.textContent=text;
 }
}
// Brand limits follow the discount, for example "SALE｜折抵 10%｜限 吾鋼 WUGONG、藏娥".
function couponText(c){
 const label=couponLabel(c);if(!c.brands?.length)return label;
 const names=c.brands.join('、'),english=c.brands.map(b=>translateText(b)).join(', '),text=label+'｜限 '+names;
 registerTranslation(text,translateText(label)+' | '+english+' only');registerTranslation('此優惠券僅限以下品牌商品使用：'+names,'This coupon only applies to these brands: '+english);return text;
}
function couponLabel(c){
 if(c.birthday)return '生日專屬優惠券｜8 折';
 return c.code+'｜'+(c.kind==='gift'?'贈品：'+c.gift_text:c.kind==='percent'?'折抵 '+c.amount+'%':'折抵 NT$'+c.amount.toLocaleString())+(c.minimum?'（滿 NT$'+c.minimum.toLocaleString()+' 可用）':'');
}
function showCoupon(d){couponCode=d.coupon||'';$('couponSummary').textContent=couponCode?([...$('checkoutCoupon').options].some(o=>o.value===couponCode&&o.dataset.birthday)?'已套用生日優惠券':'已套用 '+couponCode)+'，折抵 NT$'+d.discount.toLocaleString()+(d.gift?'；贈送商品：'+d.gift:''):$('checkoutCoupon').options.length>1?'未使用優惠券':'';}
async function applyCoupon(){
 if(busy||pendingOrder)return;busy=true;shippingReady=false;const seq=++quoteSequence,pick=++couponPicks;let failed=null;$('submitOrder').disabled=true;$('applyCoupon').disabled=$('checkoutCoupon').disabled=true;
 try{const r=await fetch('/api/checkout/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:cart(),coupon:$('checkoutCoupon').value,country:$('country').value,phone:checkoutPhone()})}),d=await r.json();if(seq!==quoteSequence)return;if(!r.ok)throw Error(d.error);showCoupon(d);applyQuote(d);show('結帳金額已更新。');}catch(e){if(seq===quoteSequence)failed=e;}finally{busy=false;$('applyCoupon').disabled=$('checkoutCoupon').disabled=false;if(shippingReady)await updateMethods();}
 // A coupon that does not fit this cart must not block checkout: clear it and price the order without it.
 if(failed&&pick===couponPicks){$('checkoutCoupon').value='';await refreshFirstGift();$('couponSummary').textContent=failed.message;show(failed.message);}
}
$('applyCoupon').onclick=applyCoupon;
$('checkoutCoupon').addEventListener('change',applyCoupon);

setupStore(()=>member,show);render();$('submitOrder').disabled=true;
async function initialize(){try{const result=await(await fetch('/api/member',{cache:'no-store'})).json();if(!result.success)throw new Error();if(!result.member){location.replace('/member.html?next=checkout');return;}member=result.member;await loadCoupons();const regions=await(await fetch('/api/shipping')).json();if(!regions.success)throw Error(regions.error);countryOptions($('country'),'',regions.regions.map(r=>r.country));for(const key of ['name','phone','email','address','country'])$(key).value=member[key]||'';$('email').readOnly=true;await restoreStore(member.id);const q=await(await fetch('/api/checkout/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:cart(),country:$('country').value,phone:$('phone').value,coupon:$('checkoutCoupon').value})})).json();if(!q.success)throw new Error(q.error);localStorage.setItem('wugongCart',JSON.stringify(q.items.map(i=>({...i,image:cart().find(old=>old.id===i.id&&old.nib===i.nib)?.image}))));render();showCoupon(q);applyQuote(q);await updateMethods();show(`目前登入：${member.email}`);}catch(e){showFirstGift(null,cart().length?'unconfirmed':'brand');show(e.message||'無法確認登入狀態，請重新整理後再試。');}finally{$('checkoutCoupon').disabled=false;}}
$('submitOrder').addEventListener('click',async()=>{
  if(busy||!member||(!pendingOrder&&!shippingReady))return;
  if(pendingOrder){busy=true;try{await startPayment(pendingOrder);}catch(e){show(e.message);}finally{busy=false;}return;}
  if(!$('shipping').value){show('請選擇配送方式。');return;}
  if(!validateManualStore())return;
  if($('shipping').value==='cvs'&&!storeToken()){show('請先透過地圖選擇取貨門市。');return;}
  for(const key of ['name','phone','email','country','address']){if(!$(key).reportValidity())return;}
  const items=cart();if(!items.length){show('請先將商品加入購物車。');return;}
  busy=true;$('submitOrder').disabled=$('checkoutCoupon').disabled=true;show('正在送出訂單…');
  try{const order={customer:{name:$('name').value,phone:$('phone').value,address:$('address').value,country:$('country').value},shipping:$('shipping').value,storeToken:storeToken(),manualStore:manualStore(),payment:document.querySelector('input[name=payment]:checked').value,note:$('note').value,items,expectedTotal,expectedFirstGift,coupon:couponCode};
    const response=await fetch('/api/order',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':requestKey},body:JSON.stringify(order)});const result=await response.json();
    if(response.status===401){location.assign('/member.html?next=checkout');return;}
    if(!response.ok||!result.success)throw new Error(result.error||'訂單送出失敗');
    pendingOrder=result.orderNumber;pendingPayment=order.payment;show('訂單已建立，正在準備付款…');await startPayment(pendingOrder);
  }catch(error){show(error.message||'連線失敗，請稍後再試。');}finally{busy=false;$('checkoutCoupon').disabled=!!pendingOrder;$('submitOrder').disabled=!pendingOrder&&!shippingReady;}
});
window.addEventListener('pageshow',event=>{if(event.persisted)initialize();});initialize();

async function updateMethods(){
 $('submitOrder').disabled=true;
 const country=$('country').value,seq=quoteSequence;$('shipping').options[0].textContent=country==='TW'?'宅配':'海外郵寄／快遞';syncStore();const r=await fetch('/api/payments/methods?country='+encodeURIComponent(country));const data=await r.json();if(seq!==quoteSequence||country!==$('country').value)return;
 if(!r.ok||!data.success)throw new Error(data.error||'無法載入付款方式');
 const inputs=[...document.querySelectorAll('input[name=payment]')];
 for(const input of inputs){input.disabled=!data.methods[input.value]||(input.value==='ecpay_twqr'&&(expectedTotal<6||expectedTotal>49999));input.closest('label').hidden=input.disabled;if(input.disabled)input.checked=false;}
 if(!inputs.some(i=>i.checked)) {const first=inputs.find(i=>!i.disabled);if(first)first.checked=true;}
 $('submitOrder').textContent=country!=='TW'?'送出訂單，等待帳單確認':'送出訂單';
 $('submitOrder').disabled=busy||!shippingReady||!inputs.some(i=>i.checked);
 if(!shippingReady)show('請確認收件地區及運費。');else if(!inputs.some(i=>i.checked))show('此收件國家的付款方式尚未設定完成。');
}
const firstGiftMessages={
 country:'選擇收件國家後，系統會確認適用的首購贈品。',
 brand:'',
 minimum:'首次購買吾鋼、藏娥商品，折扣後合計滿 NT$500 即贈首購禮。',
 phone:'此收件電話已領取首購贈品，或已有訂單保留資格。',
 reserved:'已有訂單保留您的首購贈品資格。',
 used:'您的首購贈品已領取。',
 ineligible:'已有吾鋼或藏娥購買紀錄，首購贈品券不再適用。',
 disabled:'目前收件地區的首購贈品優惠暫停。',
 unconfirmed:'請確認收件資料與優惠券後重新套用。'
};
function showFirstGift(gift,reason){
 $('firstGiftSummary').textContent=gift?(gift.code?'已套用首購券 '+gift.code+'｜':'已自動套用 ')+gift.title+'：'+gift.description:firstGiftMessages[reason]??'此訂單目前無適用的首購贈品。';
 $('firstGiftSummary').hidden=!$('firstGiftSummary').textContent;
 $('firstGiftPhone').hidden=reason!=='enterPhone';
}
const firstShippingMessages={
 country:'選擇收件國家後，系統會確認首購免運券。',
 free:'本筆已符合滿額免運。',
 phone:'此收件電話已使用旅鼠宅工坊首購免運券，或已有訂單保留資格。',
 reserved:'已有訂單保留您的旅鼠宅工坊首購資格。',
 used:'您已使用旅鼠宅工坊首購免運券。',
 ineligible:'已有旅鼠宅工坊購買紀錄，首購免運券不再適用。'
};
function showFirstShipping(d){
 const lines=(d.firstOffers||[]).map(o=>{registerTranslation(o.title,o.english);return '已自動套用 '+o.title+'：'+(o.kind==='gift'?o.gift:o.kind==='shipping'?(d.shippingCountry==='TW'?'免運費':'運費折抵 NT$'+o.value):'折抵 NT$'+o.value.toLocaleString());});
 const note=firstShippingMessages[d.firstShippingReason];if(note)lines.push(note);
 $('firstShippingSummary').replaceChildren(...lines.map(text=>{const line=document.createElement('span');line.style.display='block';line.textContent=text;return line;}));$('firstShippingSummary').hidden=!lines.length;
 if(d.firstOfferPhone)$('firstGiftPhone').hidden=false;
}
async function refreshFirstGift(){if(pendingOrder)return;const seq=++quoteSequence;shippingReady=false;expectedTotal=null;$('submitOrder').disabled=true;try{const r=await fetch('/api/checkout/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:cart(),coupon:$('checkoutCoupon').value,country:$('country').value,phone:checkoutPhone()})}),d=await r.json();if(seq!==quoteSequence)return;if(!r.ok)throw Error(d.error);showCoupon(d);applyQuote(d);await updateMethods();}catch(e){if(seq!==quoteSequence)return;showFirstGift(null,'unconfirmed');show(e.message);}}
$('country').addEventListener('change',refreshFirstGift);
$('phone').addEventListener('change',refreshFirstGift);
$('manualPhone').addEventListener('change',refreshFirstGift);
$('shipping').addEventListener('change',refreshFirstGift);
async function startPayment(orderNumber){
 if(pendingPayment==='paypal_invoice'){localStorage.removeItem('wugongCart');location.assign('/member.html');return;}
 if(!['ecpay','ecpay_twqr'].includes(pendingPayment)){
  const r=await fetch('/api/payments/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({orderNumber})});const data=await r.json();
  if(!r.ok||!data.success)throw new Error(data.error||'無法開始付款');
  if(data.linepayQr){localStorage.removeItem('wugongCart');location.assign('/payment-return.html?'+new URLSearchParams({order:orderNumber,provider:'linepay'}));return;}
  if(data.bank){localStorage.removeItem('wugongCart');location.assign('/payment-return.html?'+new URLSearchParams({order:orderNumber,provider:'bank'}));return;}
  const u=new URL(data.redirect);if(u.protocol!=='https:'||!['sandbox-web-pay.line.me','www.sandbox.paypal.com'].includes(u.hostname))throw new Error('付款網址不符');
  localStorage.removeItem('wugongCart');location.assign(u.href);return;
 }

 const response=await fetch('/api/payments/ecpay/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({orderNumber})});const result=await response.json();
 if(!response.ok||!result.success)throw new Error(result.error||'無法開啟付款頁，請到購買紀錄查看訂單');
 if(result.action!=='https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5')throw new Error('付款網址不符');
 const form=document.createElement('form');form.method='POST';form.action=result.action;
 for(const [name,value]of Object.entries(result.fields)){const input=document.createElement('input');input.type='hidden';input.name=name;input.value=value;form.append(input);}
 document.body.append(form);localStorage.removeItem('wugongCart');form.submit();
}
