import {registerTranslation,localize,getLanguage} from './i18n.js';
const brand=new URLSearchParams(location.search).get('brand')==='change'?'change':'wugong';
const $=id=>document.getElementById(id);
if(brand==='change'){
 $('back').href='/#shop-change';
 $('brand-name').textContent='CHANG’E · CORPORATE GIFTS';
 $('inquiry-title').textContent='企業訂製';
 $('inquiry-lead').textContent='為品牌打造具有紀念意義的專屬禮品';
 $('inquiry-description').textContent='歡迎洽詢企業贈禮、禮品筆、筆記本及其他文具訂購。可討論企業標誌、專屬刻字、包裝、數量與預算，依需求確認適合的訂製方案。';
 $('details').placeholder='請描述禮品類型、數量、刻字或企業標誌、預算及希望交貨日期。';
}
document.title=$('inquiry-title').textContent+'｜WUGONG 吾鋼';localize();
const form=$('inquiry-form'),status=$('inquiry-status'),button=form.querySelector('button');
let key=crypto.randomUUID(),sending=false,done=false;
form.onsubmit=async e=>{
 e.preventDefault();if(sending||done)return;sending=true;button.disabled=true;status.textContent='正在送出詢問…';
 const fields=Object.fromEntries(new FormData(form));
 try{
  const r=await fetch('/api/inquiries',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...fields,brand,key,consent:form.elements.consent.checked})});
  const d=await r.json();if(!r.ok||!d.success)throw Error(d.error||'送出失敗');
  done=true;form.reset();status.textContent='已收到您的詢問，我們將透過您提供的 Email 回覆。';button.textContent='詢問已送出';
 }catch(e){status.textContent='暫時無法送出，請稍後再試，或使用 LINE／Email 聯絡我們。';}
 finally{sending=false;button.disabled=done;localize(status);}
};
