import {registerTranslation} from './i18n.js';
const el=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
const money=n=>'NT$ '+Number(n).toLocaleString('zh-TW'),span=(a,b)=>a<b?money(a)+'–'+money(b):money(a);
// Price range of several options sold as one card; the crossed-out range uses their regular prices.
export function priceRange(list){
 const now=list.map(p=>p.price),before=list.map(p=>p.sale?.original??p.price),sale=list.find(p=>p.sale)?.sale;
 return {minimum:Math.min(...now),maximum:Math.max(...now),...(sale?{sale:{...sale,originalMinimum:Math.min(...before),originalMaximum:Math.max(...before)}}:{})};
}
export function priceNodes(p){
 const now=span(p.minimum??p.price,p.maximum??p.price);if(!p.sale)return [document.createTextNode(now)];
 const was=span(p.sale.originalMinimum??p.sale.original,p.sale.originalMaximum??p.sale.original),old=el('s',was,'sale-original');
 old.setAttribute('aria-label','原價 '+was);registerTranslation('原價 '+was,'Regular price '+was);
 return [old,document.createTextNode(' '),el('strong',now,'sale-price')];
}
// Name and dates of the running offer, or null when the product is at its regular price.
export function saleEvent(p){
 if(!p.sale)return null;
 const box=el('div','','sale-event'),day=v=>v.replaceAll('-','/'),dates='活動期間：'+day(p.sale.starts)+'～'+day(p.sale.ends);
 registerTranslation(p.sale.name,p.sale.english);registerTranslation(dates,'Offer period: '+day(p.sale.starts)+' – '+day(p.sale.ends)+' (Taiwan time)');
 box.append(el('strong',p.sale.name),el('span',dates));return box;
}
