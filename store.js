import {showCartToast} from './cart-toast.js';
import {notebookSkus,notebookSingles,notebookColours,mugSkus,bundleRecipes} from './product-bundles.js';
async function productChoices(first, catalog) {
  if (first.colour?.group) return (await catalog({group:first.colour.group})).products;
  const group=notebookSkus.includes(first.sku)?notebookSkus:mugSkus.includes(first.sku)?mugSkus:null;
  if (!group) return (await catalog({family:first.family})).products;
  const results = await Promise.all(group.map(sku => catalog({sku})));
  return results.flatMap(result => result.products).filter(p => group.includes(p.sku));
}

import {registerTranslation,registerVariant,translateText} from './i18n.js';
import {productTitle,shopTitle} from './seo.js';import {restockButton} from './restock.js';import {mergeColours,colourMenu,styleText} from './product-colours.js';import {priceRange,priceNodes,saleEvent} from './sale-view.js';
const $=id=>document.getElementById(id),node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text??'';return e;},money=n=>'NT$ '+Number(n).toLocaleString('zh-TW');
const message=s=>{$('store-message').textContent=s;};let page=1,products=[],selected;
async function catalog(params){const r=await fetch('/api/catalog?'+new URLSearchParams(params),{cache:'no-store'}),d=await r.json();if(!r.ok)throw Error(d.error||'無法讀取商品');return d;}
if(document.body.dataset.page==='shop'){
 registerTranslation('馬克杯','Mugs');
 const initial=new URLSearchParams(location.search);
 $('search').value=(initial.get('q')||'').slice(0,$('search').maxLength);
 try{const response=await fetch('/api/categories'),d=await response.json();if(!response.ok)throw Error('無法讀取商品分類');for(const b of d.categories.filter(c=>!c.parent)){const brand=node('option',b.name+'／全部');brand.value=b.id;brand.dataset.brand=b.id;brand.dataset.sourceLabel=b.name+'／全部';$('category').append(brand);for(const c of d.categories.filter(c=>c.parent===b.id)){const o=node('option',b.name+'／'+c.name);o.value=c.id;o.dataset.brand=b.id;o.dataset.sourceLabel=b.name+'／'+c.name;$('category').append(o);}}}catch(e){message(e.message);}
 // 三個品牌各自獨立選購：未指定品牌或舊的跨品牌分類，改到對應品牌，下拉選單只保留該品牌的分類。
 const requested=initial.get('category')||'',options=[...$('category').options],has=value=>options.some(o=>o.value===value);
 const start=has(requested)?requested:({ink:'wugong-ink',craft:'change'})[requested]||'wugong';
 $('category').value=has(start)?start:'wugong';
 const activeBrand=$('category').selectedOptions[0]?.dataset.brand;
 let titled=has(requested);
 for(const o of options)if(o.dataset.brand!==activeBrand)o.remove();
 for(const a of document.querySelectorAll('#brand-tabs a'))if(new URL(a.href).searchParams.get('category')===activeBrand)a.setAttribute('aria-current','page');
 function title(){const c=$('category');const label=titled&&c.selectedOptions[0]?.dataset.sourceLabel;document.querySelector('h1').textContent=label||'品牌商城';document.title=label?label+'｜WUGONG 吾鋼':shopTitle;}title();$('category').onchange=()=>{titled=true;const u=new URL(location.href);u.searchParams.set('category',$('category').value);history.replaceState(null,'',u);title();};
 function priceLine(p){const box=node('div');box.className='store-price';if(p.sale)box.append(saleEvent(p));const line=node('p');line.append(...priceNodes(p));box.append(line);return box;}
 function productCard(p){
  // Show the English saved with each product; keep the shared nib names already in the dictionary.
  registerTranslation(p.name,p.english?.name);registerVariant(p.variant,p.english?.variant,p.nib_english);
  const card=node('article');card.className='store-card';const link=node('a');link.href='/product.html?sku='+encodeURIComponent(p.sku);if(p.images[0]){const img=node('img');img.src=p.images[0];img.alt=p.name;img.loading='lazy';link.append(img);}link.append(node('h2',p.name));card.append(link,node('p',p.variant),priceLine(p),node('p',p.available>0?'可訂購':'暫時售完'));if(p.colourLabel)card.querySelector('p').after(node('p',p.colourLabel));if(p.available<1&&!p.merged)card.append(restockButton(p));
  return card;
 }
 function customCard(brand){
  const isChange=brand==='change',card=node('article'),link=node('a');card.className='store-card service-card';link.href='/inquiry.html?brand='+brand;
  const label=node('span',isChange?'CHANG’E · CORPORATE GIFTS':'WUGONG · BESPOKE');label.className='service-label';
  const action=node('p','了解訂製與聯絡我們 →');action.className='service-action';
  link.append(label,node('h2',isChange?'企業訂製':'客製化需求'),node('p',isChange?'禮品筆、筆記本與文具訂製':'打造專屬於你的書寫工具'),action);card.append(link);return card;
 }
 function notebookCard(variants){
  const first=variants.find(p=>p.available>0)||variants[0];
  const title='藏娥 巴川紙筆記本';
  const card=productCard({...first,name:title,variant:'',...priceRange(variants)});
  card.querySelector('p').remove();card.querySelector('.restock')?.remove();
  registerTranslation(title,'Chang’e Tomoe River Paper Notebook');
  const detail=node('a','查看商品及套組');
  detail.href=card.querySelector('a').href;
  registerTranslation(detail.textContent,'View notebook and sets');
  card.append(detail);
  return card;
 }
 async function load(){message('正在讀取商品…');$('products').replaceChildren();$('previous').disabled=$('next').disabled=true;try{const d=await catalog({category:$('category').value,q:$('search').value,page});const isNotebook=p=>notebookSkus.includes(p.sku);
  const groupNotebooks=['','craft','change','change-notebooks'].includes($('category').value)&&d.products.some(isNotebook);
  let combined;
  // Products are sorted by name, so the notebooks can continue from the previous page, where their card already is.
  const continued=groupNotebooks&&page>1&&isNotebook(d.products[0])&&isNotebook((await catalog({category:$('category').value,q:$('search').value,page:page-1})).products.at(-1));
  if(groupNotebooks){
   const options=$('search').value||!$('category').value.startsWith('change')?(await catalog({category:'change-notebooks'})).products:d.products;
   const singles=options.filter(p=>notebookSingles.includes(p.sku));
   if(singles.length)combined=notebookCard(singles);
  }
  let shown=false;
  for(const p of mergeColours(d.products)){
   if(combined&&isNotebook(p)){
    if(!shown&&!continued)$('products').append(combined);
    shown=true;
   }else $('products').append(productCard(p));
  }const category=$('category').value;const services=page===1&&!$('search').value.trim()?(!category?['wugong','change']:category==='wugong'||category.startsWith('wugong-')?['wugong']:category==='change'||category.startsWith('change-')?['change']:[]):[];for(const brand of services)$('products').append(customCard(brand));$('previous').disabled=page===1;$('next').disabled=!d.hasMore;$('page').textContent='第 '+page+' 頁';message(d.products.length||services.length?'':'此分類目前沒有上架商品。');}catch(e){message(e.message);}}
 $('filters').onsubmit=e=>{e.preventDefault();page=1;load();};$('previous').onclick=()=>{page--;load();};$('next').onclick=()=>{page++;load();};await load();
}else{
 function notebookOptions(first){
  if(!notebookSkus.includes(first.sku))return;
  const original=$('variant'),label=document.querySelector('label[for="variant"]');original.hidden=true;if(label)label.hidden=true;
  const box=node('div');box.id='notebook-options';original.before(box);
  const make=(id,text,options)=>{const l=node('label',text),s=node('select');l.htmlFor=id;s.id=id;for(const [value,text] of options){const o=node('option',text);o.value=value;s.append(o);}box.append(l,s);return [l,s];};
  for(const [zh,en] of Object.entries({'購買組合':'Purchase option','單本任選':'Single notebook','單本尺寸與顏色':'Size and colour','大本顏色':'Large notebook colour','小本顏色':'Small notebook colour','琥珀褐':'Amber Brown','松菸翠':'Pine Green','天青釉':'Celadon Blue'}))registerTranslation(zh,en);
  // Set prices follow the current product price, including a running offer.
  const setLabel=(sku,zh,en)=>{const p=products.find(p=>p.sku===sku||sku==='mix'&&p.sku.startsWith('change-tr-mix-')),text=zh+(p?' · '+money(p.price):'');registerTranslation(text,en+(p?' · '+money(p.price):''));return text;};
  const [,kind]=make('bundle-kind','購買組合',[['single','單本任選'],['small-three',setLabel('change-tr-small-three','小本三色組','Small three-colour set')],['large-three',setLabel('change-tr-large-three','大本三色組','Large three-colour set')],['mix',setLabel('mix','一大一小任選','Large + small, choose colours')]]);
  for(const [zh,en] of Object.entries({'尺寸':'Size','顏色':'Colour','大本／25開／B5':'Large / 25-kai / B5','小本／48開／A6':'Small / 48-kai / A6'}))registerTranslation(zh,en);
  const size=make('notebook-size','尺寸',[['large','大本／25開／B5'],['small','小本／48開／A6']]);
  const colour=make('notebook-colour','顏色',['blue','pine','amber'].map(key=>[key,notebookColours[key]]));
  const large=make('notebook-large-colour','大本顏色',Object.entries(notebookColours)),small=make('notebook-small-colour','小本顏色',Object.entries(notebookColours));
  const initial=first.sku.match(/^change-tr-mix-(amber|pine|blue)-(amber|pine|blue)$/);
  kind.value=initial?'mix':first.sku.endsWith('-three')?first.sku.slice('change-tr-'.length):'single';
  if(initial){large[1].value=initial[1];small[1].value=initial[2];}else if(kind.value==='single'){const [,selectedSize,selectedColour]=first.sku.match(/^change-tr-(large|small)-(blue|pine|amber)$/);size[1].value=selectedSize;colour[1].value=selectedColour;}
  const change=()=>{for(const e of [...size,...colour])e.hidden=kind.value!=='single';for(const e of [...large,...small])e.hidden=kind.value!=='mix';const sku=kind.value==='single'?'change-tr-'+size[1].value+'-'+colour[1].value:kind.value==='mix'?`change-tr-mix-${large[1].value}-${small[1].value}`:`change-tr-${kind.value}`;original.value=sku;if(!products.some(p=>p.sku===sku)){selected=null;$('add').disabled=true;$('available').textContent='此規格暫時售完';$('restock').replaceChildren();return;}render();};
  for(const s of [kind,size[1],colour[1],large[1],small[1]])s.onchange=change;change();
 }
 function render(){selected=products.find(p=>p.sku===$('variant').value);if(!selected)return;document.querySelector('a[href="/nib-guide.html"]')?.closest('p')?.toggleAttribute('hidden',selected.category!=='pen');registerTranslation(productTitle(selected),productTitle({...selected,english:{name:selected.english?.name||translateText(selected.name)}},true));document.title=productTitle(selected);$('product-name').textContent=selected.name;$('product-description').textContent=selected.description;if(selected.description&&selected.description.trim()!==selected.name.trim()&&translateText(selected.description)===selected.description&&/[\u3400-\u9fff]/.test(selected.description))registerTranslation(selected.description,'English details are being prepared. Please email wugong.pen@gmail.com before ordering to confirm specifications.\n\nOriginal description (Chinese):\n'+selected.description);document.getElementById('product-video')?.remove();if(selected.video){const frame=node('iframe');frame.id='product-video';frame.title='商品影片';frame.src='https://www.youtube-nocookie.com/embed/'+selected.video;frame.allowFullscreen=true;frame.allow='encrypted-media; picture-in-picture; fullscreen';frame.referrerPolicy='strict-origin-when-cross-origin';frame.loading='lazy';frame.style.cssText='width:100%;aspect-ratio:16/9;border:0';$('product-description').after(frame);}$('product-sale')?.remove();const event=saleEvent(selected);if(event){event.id='product-sale';$('product-price').before(event);}$('product-price').replaceChildren(...priceNodes(selected));const stockText='可售庫存：'+selected.available+(bundleRecipes[selected.sku]?' 組':' 件');registerTranslation(stockText,(bundleRecipes[selected.sku]?'Available sets: ':'Available stock: ')+selected.available);$('available').textContent=selected.available>0?stockText:'此規格暫時售完';$('quantity').max=Math.min(99,selected.available);$('add').disabled=selected.available<1;$('restock').replaceChildren(...(selected.available<1?[restockButton(selected)]:[]));$('gallery').replaceChildren();for(const src of selected.images){const img=node('img');img.src=src;img.alt=selected.name;$('gallery').append(img);}}
 try{const params=new URLSearchParams(location.search);let d=await catalog(params.has('sku')?{sku:params.get('sku')}:{family:params.get('family')||''});if(!d.products.length)throw Error('此商品已下架或不存在。');const first=d.products[0];products=await productChoices(first,catalog);for(const p of products){for(const key of ['name','description'])registerTranslation(p[key],p.english?.[key]);registerVariant(p.variant,p.english?.variant,p.nib_english);registerTranslation(p.variant+' · '+money(p.price),translateText(p.variant)+' · '+money(p.price));}
  const options=list=>$('variant').replaceChildren(...list.map(p=>{const o=node('option',p.variant+' · '+money(p.price));o.value=p.sku;return o;}));
  const inColours=!!first.colour?.group&&products.some(p=>p.family!==first.family);options(inColours?products.filter(p=>p.family===first.family):products);
  if(inColours)colourMenu(products,first.family,document.querySelector('label[for="variant"]'),family=>{const list=products.filter(p=>p.family===family),next=list.find(p=>p.variant===selected?.variant)||list[0];options(list);$('variant').value=next.sku;history.replaceState(null,'',(u=>{u.searchParams.delete('family');u.searchParams.set('sku',next.sku);return u;})(new URL(location.href)));message('');render();});
  else if(first.colour){const style=node('p',styleText(first));style.id='product-style';document.querySelector('label[for="variant"]').before(style);}
  $('variant').value=first.sku;$('variant').onchange=render;$('product-content').hidden=false;render();notebookOptions(first);}catch(e){message(e.message);}
 $('add').onclick=()=>{try{const quantity=Number($('quantity').value);if(!selected||!Number.isInteger(quantity)||quantity<1||quantity>Math.min(99,selected.available))throw Error('請確認購買數量');const cart=JSON.parse(localStorage.getItem('wugongCart')||'[]');if(!Array.isArray(cart))throw Error('購物車資料無法讀取');const old=cart.find(i=>i.id===selected.sku&&(i.nib===selected.variant||selected.nib_former?.includes(i.nib))),total=quantity+(old?.quantity||0);if(total>Math.min(99,selected.available))throw Error('購物車內的數量已超過目前可售庫存');if(old){old.quantity=total;old.price=selected.price;old.originalPrice=selected.sale?.original;old.product=selected.name;old.nib=selected.variant;}else cart.push({id:selected.sku,product:selected.name,nib:selected.variant,price:selected.price,originalPrice:selected.sale?.original,quantity,image:selected.images[0]||''});localStorage.setItem('wugongCart',JSON.stringify(cart));dispatchEvent(new Event('cartchange'));message('');showCartToast();}catch(e){message(e.message);}};
}
