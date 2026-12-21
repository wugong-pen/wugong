import {registerTranslation} from './i18n.js';
const $=id=>document.getElementById(id),host=$('workshop-products'),status=$('workshop-status');let page=1;
async function load(){
 $('workshop-prev').disabled=$('workshop-next').disabled=true;status.textContent='正在讀取商品…';host.replaceChildren();
 try{const res=await fetch('/api/catalog?'+new URLSearchParams({category:host.dataset.category,page}),{cache:'no-store'}),d=await res.json();if(!res.ok)throw Error(d.error||'無法讀取商品');
 for(const p of d.products){const card=document.createElement('a');card.href='/product.html?sku='+encodeURIComponent(p.sku);card.className='workshop-product';registerTranslation(p.name,p.english?.name);if(p.images[0]){const img=document.createElement('img');img.src=p.images[0];img.alt=p.name;img.loading='lazy';card.append(img);}const name=document.createElement('h3');name.textContent=p.name;const price=document.createElement('p');price.textContent='NT$ '+Number(p.price).toLocaleString('zh-TW');card.append(name,price);host.append(card);}
 status.textContent=d.products.length?'':'此分類目前沒有上架商品。';$('workshop-pagination').hidden=page===1&&!d.hasMore;$('workshop-page').textContent='第 '+page+' 頁';$('workshop-prev').disabled=page===1;$('workshop-next').disabled=!d.hasMore;
 }catch(e){status.textContent=e.message;}
}
 $('workshop-prev').onclick=()=>{page--;load();};$('workshop-next').onclick=()=>{page++;load();};load();
