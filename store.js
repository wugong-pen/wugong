import {notebookCatalogSkus,notebookSingles,notebookColours,hardcoverNotebookSku,notebookTitle,notebookTitleEnglish,mugSkus,bundleRecipes} from './product-bundles.js';
async function productChoices(first, catalog) {
  if(notebookCatalogSkus.includes(first.sku))return (await catalog({group:'notebooks'})).products;
  const group=mugSkus.includes(first.sku)?mugSkus:null;
  if (!group) return (await catalog({family:first.family})).products;
  const results = await Promise.all(group.map(sku => catalog({sku})));
  return results.flatMap(result => result.products).filter(p => group.includes(p.sku));
}

import {registerTranslation,translateText} from './i18n.js';
const $=id=>document.getElementById(id),node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text??'';return e;},money=n=>'NT$ '+Number(n).toLocaleString('zh-TW');
const message=s=>{$('store-message').textContent=s;};let page=1,products=[],selected;
registerTranslation(notebookTitle,notebookTitleEnglish);
async function catalog(params){const r=await fetch('/api/catalog?'+new URLSearchParams(params),{cache:'no-store'}),d=await r.json();if(!r.ok)throw Error(d.error||'無法讀取商品');return d;}
if(document.body.dataset.page==='shop'){
 const initial=new URLSearchParams(location.search);
 try{const response=await fetch('/api/categories'),d=await response.json();if(!response.ok)throw Error('無法讀取商品分類');for(const b of d.categories.filter(c=>!c.parent)){const brand=node('option',b.name+'／全部');brand.value=b.id;brand.dataset.sourceLabel=b.name+'／全部';$('category').append(brand);for(const c of d.categories.filter(c=>c.parent===b.id)){const o=node('option',b.name+'／'+c.name);o.value=c.id;o.dataset.sourceLabel=b.name+'／'+c.name;$('category').append(o);}}}catch(e){message(e.message);}
 $('category').value=initial.get('category')||'';
 function title(){const c=$('category');const label=c.selectedOptions[0]?.dataset.sourceLabel||({'':'全部商品',pen:'手工鋼筆',ink:'手工墨水',craft:'工藝收藏'}[c.value])||'線上商店';document.querySelector('h1').textContent=c.value?label:'線上商店';document.title=label+'｜WUGONG';}title();$('category').onchange=()=>{const u=new URL(location.href);if($('category').value)u.searchParams.set('category',$('category').value);else u.searchParams.delete('category');history.replaceState(null,'',u);title();};
 function productCard(p){
  const card=node('article'),link=node('a');
  card.className='store-card';
  link.href=p.group==='notebooks'?'/product.html?group=notebooks':'/product.html?sku='+encodeURIComponent(p.sku);
  if(p.images[0]){const img=node('img');img.src=p.images[0];img.alt=p.name;img.loading='lazy';link.append(img);}
  link.append(node('h2',p.name));
  card.append(link);
  if(p.group==='notebooks'){
   const price=money(p.price)+' 起';
   registerTranslation(price,'From '+money(p.price));
   card.append(node('p',price));
  }else card.append(node('p',p.variant),node('p',money(p.price)),node('p',p.available>0?'可訂購':'暫時售完'));
  return card;
 }
 async function load(){message('正在讀取商品…');$('products').replaceChildren();$('previous').disabled=$('next').disabled=true;try{const d=await catalog({category:$('category').value,q:$('search').value,page});$('products').append(...d.products.map(productCard));$('previous').disabled=page===1;$('next').disabled=!d.hasMore;$('page').textContent='第 '+page+' 頁';message(d.products.length?'':'此分類目前沒有上架商品。');}catch(e){message(e.message);}}
 $('filters').onsubmit=e=>{e.preventDefault();page=1;load();};$('previous').onclick=()=>{page--;load();};$('next').onclick=()=>{page++;load();};await load();
}else{
 function notebookOptions(first){
  if(!notebookCatalogSkus.includes(first.sku))return;
  const original=$('variant');
  original.hidden=true;
  document.querySelector('label[for="variant"]').hidden=true;
  const box=node('div');
  box.id='notebook-options';
  original.before(box);
  for(const [zh,en] of Object.entries({'巴川紙單本':'Single Tomoe River notebook','小本三色組':'Small three-colour set','大本三色組':'Large three-colour set','一大一小任選':'Large + small, choose colours','精裝版手工筆記本':'Handmade hardcover notebook','尺寸':'Size','顏色':'Colour','大本／25開 B5':'Large / B5','小本／48開 A6':'Small / A6','大本顏色':'Large notebook colour','小本顏色':'Small notebook colour','琥珀褐':'Amber Brown','松菸翠':'Pine Green','天青釉':'Celadon Blue'}))registerTranslation(zh,en);
  function options(select,choices,preferred=select.value){
   select.replaceChildren(...choices.map(([value,text])=>{const option=node('option',text);option.value=value;return option;}));
   if(choices.some(([value])=>value===preferred))select.value=preferred;
  }
  function field(id,text){
   const field=node('div'),label=node('label',text),select=node('select');
   label.htmlFor=id;select.id=id;
   field.append(label,select);box.append(field);
   return {field,select};
  }
  const {select:kind}=field('bundle-kind','商品規格');
  const size=field('notebook-size','尺寸'),colour=field('notebook-colour','顏色');
  const large=field('notebook-large-colour','大本顏色'),small=field('notebook-small-colour','小本顏色');
  const skus=new Set(products.map(p=>p.sku));
  const singles=notebookSingles.filter(sku=>skus.has(sku));
  const colours=Object.entries(notebookColours);
  const sizes=[['large','大本／25開 B5'],['small','小本／48開 A6']];
  const mixFor=large=>colours.filter(([small])=>skus.has(`change-tr-mix-${large}-${small}`));
  const mixLarge=colours.filter(([large])=>mixFor(large).length);
  const kinds=[['single','巴川紙單本',singles.length],['change-tr-small-three','小本三色組'],['change-tr-large-three','大本三色組'],['mix','一大一小任選',mixLarge.length],[hardcoverNotebookSku,'精裝版手工筆記本']];
  const mixMatch=first.sku.match(/^change-tr-mix-(\w+)-(\w+)$/);
  const singleMatch=first.sku.match(/^change-tr-(large|small)-(amber|pine|blue)$/);
  options(kind,kinds.filter(([sku,,available=skus.has(sku)])=>available),mixMatch?'mix':singleMatch?'single':first.sku);
  options(size.select,sizes.filter(([size])=>singles.some(sku=>sku.startsWith(`change-tr-${size}-`))),singleMatch?.[1]);
  options(large.select,mixLarge,mixMatch?.[1]);
  function change(preferredColour=colour.select.value,preferredSmall=small.select.value){
   const single=kind.value==='single',mix=kind.value==='mix';
   size.field.hidden=colour.field.hidden=!single;
   large.field.hidden=small.field.hidden=!mix;
   if(single)options(colour.select,colours.filter(([colour])=>skus.has(`change-tr-${size.select.value}-${colour}`)),preferredColour);
   if(mix)options(small.select,mixFor(large.select.value),preferredSmall);
   original.value=single?`change-tr-${size.select.value}-${colour.select.value}`:mix?`change-tr-mix-${large.select.value}-${small.select.value}`:kind.value;
   render();
  }
  for(const select of [kind,size.select,colour.select,large.select,small.select])select.onchange=()=>change();
  change(singleMatch?.[2],mixMatch?.[2]);
 }
 function render(){selected=products.find(p=>p.sku===$('variant').value);if(!selected)return;document.querySelector('a[href="/nib-guide.html"]')?.closest('p')?.toggleAttribute('hidden',selected.category!=='pen');const name=notebookCatalogSkus.includes(selected.sku)?notebookTitle:selected.name;document.title=name+'｜WUGONG';$('product-name').textContent=name;$('product-description').textContent=selected.description;if(selected.description&&translateText(selected.description)===selected.description&&/[\u3400-\u9fff]/.test(selected.description))registerTranslation(selected.description,'English details are being prepared. Please email wugong.pen@gmail.com before ordering to confirm specifications.\n\nOriginal description (Chinese):\n'+selected.description);document.getElementById('product-video')?.remove();if(selected.video){const frame=node('iframe');frame.id='product-video';frame.title='商品影片';frame.src='https://www.youtube-nocookie.com/embed/'+selected.video;frame.allowFullscreen=true;frame.allow='encrypted-media; picture-in-picture; fullscreen';frame.referrerPolicy='strict-origin-when-cross-origin';frame.loading='lazy';frame.style.cssText='width:100%;aspect-ratio:16/9;border:0';$('product-description').after(frame);}$('product-price').textContent=money(selected.price);const stockText='可售庫存：'+selected.available+(bundleRecipes[selected.sku]?' 組':' 件');registerTranslation(stockText,(bundleRecipes[selected.sku]?'Available sets: ':'Available stock: ')+selected.available);$('available').textContent=selected.available>0?stockText:'此規格暫時售完';$('quantity').max=Math.min(99,selected.available);$('add').disabled=selected.available<1;$('gallery').replaceChildren();for(const src of selected.images){const img=node('img');img.src=src;img.alt=selected.name;$('gallery').append(img);}}
 try{
  const params=new URLSearchParams(location.search);
  const notebookPage=params.get('group')==='notebooks';
  const query=notebookPage?{group:'notebooks'}:params.has('sku')?{sku:params.get('sku')}:{family:params.get('family')||''};
  const result=await catalog(query);
  if(!result.products.length)throw Error('此商品已下架或不存在。');
  const first=notebookPage?[...result.products].sort((a,b)=>a.price-b.price||a.sku.localeCompare(b.sku)).find(p=>p.available>0)||result.products[0]:result.products[0];
  products=notebookPage?result.products:await productChoices(first,catalog);
  for(const p of products){
   for(const key of ['name','variant','description'])registerTranslation(p[key],p.english?.[key]);
   registerTranslation(p.variant+' · '+money(p.price),(p.english?.variant||p.variant)+' · '+money(p.price));
   const option=node('option',p.variant+' · '+money(p.price));option.value=p.sku;$('variant').append(option);
  }
  $('variant').value=first.sku;$('variant').onchange=render;
  $('product-content').hidden=false;
  if(notebookCatalogSkus.includes(first.sku))notebookOptions(first);else render();
 }catch(e){message(e.message);}
 $('add').onclick=()=>{try{const quantity=Number($('quantity').value);if(!selected||!Number.isInteger(quantity)||quantity<1||quantity>Math.min(99,selected.available))throw Error('請確認購買數量');const cart=JSON.parse(localStorage.getItem('wugongCart')||'[]');if(!Array.isArray(cart))throw Error('購物車資料無法讀取');const old=cart.find(i=>i.id===selected.sku&&i.nib===selected.variant),total=quantity+(old?.quantity||0);if(total>Math.min(99,selected.available))throw Error('購物車內的數量已超過目前可售庫存');if(old){old.quantity=total;old.price=selected.price;old.product=selected.name;}else cart.push({id:selected.sku,product:selected.name,nib:selected.variant,price:selected.price,quantity,image:selected.images[0]||''});localStorage.setItem('wugongCart',JSON.stringify(cart));message('已加入購物車。');}catch(e){message(e.message);}};
}
