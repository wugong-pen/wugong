// Search metadata for public pages. Pure helpers only: no secrets or database access.
export const SITE='https://wugong-pen.com';
const SUFFIX='｜WUGONG 吾鋼';
export const shopTitle='手工鋼筆・手工墨水・文具作品'+SUFFIX;
const plain=v=>String(v??'').replace(/\s+/g,' ').trim();
const clip=(v,max)=>{const chars=[...plain(v)];return chars.length>max?chars.slice(0,max-1).join('').trimEnd()+'…':chars.join('');};
const labels={pen:['手工鋼筆','Handmade Fountain Pen'],ink:['手工墨水','Handmade Ink'],craft:['文具與工藝','Stationery & Craft']};
const mentioned={pen:/鋼筆/,ink:/墨水/,craft:/筆記本|馬克杯|筆盒|筆袋/};
const mentionedEnglish={pen:/fountain pen/i,ink:/\bink/i,craft:/notebook|mug|case|pouch/i};
export function productTitle(p,english=false){
 if(english){const name=plain(p.english?.name);if(!name)return '';return name+(mentionedEnglish[p.category]?.test(name)?'':' | '+(labels[p.category]?.[1]||'Stationery'))+(/wugong/i.test(name)?'':' | WUGONG');}
 const name=plain(p.name);return name+(mentioned[p.category]?.test(name)?'':'｜'+(labels[p.category]?.[0]||'文具'))+(/wugong/i.test(name)?'｜吾鋼':SUFFIX);
}
export function productDescription(p,english=false){
 if(english)return clip(p.english?.description||p.english?.name,200);
 const text=plain(p.description),name=plain(p.name);
 return clip([...text].length>=40?text:(text&&text!==name&&!name.includes(text)?name+'：'+text.replace(/[。\s]+$/,''):name)+'。查看作品照片、規格、價格與現貨狀態。',120);
}
// Static copy. English comes from translations.js in the browser.
export const pages={
 '/':{english:true},
 '/shop':{title:shopTitle,description:'WUGONG 吾鋼線上商店：台灣手工鋼筆、天然漆與奇木鋼筆、日式滴入式鋼筆、手工墨水，以及藏娥 Chang’e 巴川紙筆記本與文具。',english:true},
 '/brands':{description:'認識 WUGONG 吾鋼製筆工藝師陳冠維，以及吾鋼、藏娥 Chang’e 與旅鼠宅工坊的品牌故事、製筆工藝與漆藝創作。',english:true},
 '/content':{description:'WUGONG 吾鋼品牌紀事：手工鋼筆製作過程、設計獎獲獎紀錄、筆展與鋼筆活動花絮、媒體採訪及品牌合作。'},
 '/nib-guide':{title:'鋼筆筆尖選購指南｜粗細與規格怎麼選'+SUFFIX,description:'鋼筆筆尖怎麼選？比較 WUGONG 吾鋼各款筆尖的特色、書寫方式、字跡粗細、材質尺寸與適用情境。',english:true},
 '/official-social':{description:'WUGONG 吾鋼官方 Facebook、Instagram、YouTube、Threads 與 LINE，以及鋼筆社團、筆聚與練字參考連結。',english:true},
 '/shopping-guide':{english:true},
 '/inquiry':{description:'洽詢 WUGONG 吾鋼手工鋼筆客製化、禮品筆與企業訂製，可討論筆款、刻字、數量、預算與交期。'}
};
export const pagePath=pathname=>pathname.replace(/\.html$/,'').replace(/(.)\/$/,'$1').replace(/^\/index$/,'/');
const address=(path,params={})=>{const u=new URL(path,SITE);for(const [k,v] of Object.entries(params))if(v)u.searchParams.set(k,v);return u.href;};
const absolute=path=>path?new URL(path.startsWith('/')||/^https:/.test(path)?path:'/'+path,SITE).href:'';
function finish(meta,path,params,english,lang){
 const zh=address(path,params),en=address(path,{...params,lang:'en'}),isEnglish=english&&lang==='en';
 return {...meta,canonical:isEnglish?en:zh,alternates:english?[['zh-Hant',zh],['en',en],['x-default',zh]]:[]};
}
export function staticMeta(path,search,categoryLabel=''){
 const page=pages[path];if(!page)return null;
 const lang=search.get('lang'),params={};let {title,description,english}=page;
 if(path==='/shop'){
  const category=search.get('category')||'';
  if(search.get('q'))return finish({title,description,noindex:true},path,{},false,lang);
  if(category&&!categoryLabel)return finish({title,description,noindex:true},path,{},false,lang);
  if(category){params.category=category;title=categoryLabel+SUFFIX;description='WUGONG 吾鋼線上商店「'+categoryLabel+'」作品，查看照片、規格、價格與現貨狀態。';english=false;}
 }
 if(path==='/content'||path==='/brands'){
  const kind=search.get('kind')||'';if(kind&&!(path==='/brands'&&kind==='artisan')){params.kind=kind;english=false;}
  const page=search.get('page');if(/^[1-9]\d{0,3}$/.test(page||'')&&page!=='1'){params.page=page;english=false;}
 }
 if(path==='/inquiry'&&search.get('brand')==='change')params.brand='change';
 const meta=finish({title,description,type:'website',image:absolute('/964161_0.jpg')},path,params,english,lang);
 if(path==='/')meta.jsonLd=[{'@context':'https://schema.org','@type':'Organization',name:'WUGONG 吾鋼',alternateName:['吾鋼','WUGONG pen','wugong.pen'],url:SITE+'/',logo:absolute('/28731.jpg'),email:'wugong.pen@gmail.com',founder:{'@type':'Person',name:'陳冠維'},address:{'@type':'PostalAddress',addressLocality:'高雄市',addressCountry:'TW'},sameAs:['https://www.facebook.com/WUGONG.pen','https://www.instagram.com/wugong.pen']}];
 return meta;
}
// The first SKU represents the whole family, matching the listing on the shop page.
export const representative=products=>[...products].sort((a,b)=>a.sku<b.sku?-1:a.sku>b.sku?1:0)[0];
// Owner-confirmed terms for ready-made products: dispatch in 1-3 days, delivery in 1-3 more, 7-day returns with postage paid by the shop.
// Bespoke pens are ordered through the enquiry form and never listed here.
const days=(minValue,maxValue)=>({'@type':'QuantitativeValue',minValue,maxValue,unitCode:'DAY'});
const returnPolicy={'@type':'MerchantReturnPolicy',applicableCountry:'TW',returnPolicyCountry:'TW',returnPolicyCategory:'https://schema.org/MerchantReturnFiniteReturnWindow',merchantReturnDays:7,returnMethod:'https://schema.org/ReturnByMail',returnFees:'https://schema.org/FreeReturn',merchantReturnLink:SITE+'/shopping-guide'};
const shippingDetails=(price,region)=>({'@type':'OfferShippingDetails',shippingRate:{'@type':'MonetaryAmount',value:region.freeOver&&price>=region.freeOver?0:region.fee,currency:'TWD'},shippingDestination:{'@type':'DefinedRegion',addressCountry:'TW'},deliveryTime:{'@type':'ShippingDeliveryTime',handlingTime:days(1,3),transitTime:days(1,3)}});
export function productMeta(products,search,taiwan){
 const p=representative(products);if(!p)return {noindex:true};
 const english=!!plain(p.english?.name),isEnglish=english&&search.get('lang')==='en',brand=/^藏娥/.test(p.name)||p.sku.startsWith('change-')?'藏娥 Chang’e':/wugon[go]/i.test(p.name+p.sku)?'WUGONG 吾鋼':'';
 const title=productTitle(p,isEnglish),description=productDescription(p,isEnglish),images=(p.images||[]).map(absolute).filter(Boolean);
 const meta=finish({title,description,type:'product',image:images[0]||absolute('/964161_0.jpg')},'/product',{sku:p.sku},english,search.get('lang'));
 const product={'@context':'https://schema.org','@type':'Product',name:isEnglish?plain(p.english.name):plain(p.name),description,sku:p.sku,...(images.length?{image:images}:{}),...(brand?{brand:{'@type':'Brand',name:brand}}:{}),offers:{'@type':'Offer',url:meta.canonical,priceCurrency:'TWD',price:p.price,itemCondition:'https://schema.org/NewCondition',availability:'https://schema.org/'+(p.available>0?'InStock':'OutOfStock'),hasMerchantReturnPolicy:returnPolicy,...(Number.isSafeInteger(taiwan?.fee)?{shippingDetails:shippingDetails(p.price,taiwan)}:{})}};
 const crumbs={'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[['WUGONG 吾鋼',SITE+'/'],[isEnglish?'Shop':'品牌作品',address('/shop',isEnglish?{lang:'en'}:{})],[product.name,meta.canonical]].map(([name,item],i)=>({'@type':'ListItem',position:i+1,name,item}))};
 meta.jsonLd=[product,crumbs];return meta;
}
export function articleMeta(entry,search){
 const text=(entry.blocks||[]).filter(b=>b.type==='text').map(b=>b.text).join(' ');
 const description=clip(entry.summary||text||entry.title,120),image=absolute(entry.cover)||absolute('/964161_0.jpg');
 const meta=finish({title:plain(entry.title)+SUFFIX,description,type:'article',image},'/article',{id:entry.id},false,search.get('lang'));
 meta.jsonLd=[{'@context':'https://schema.org','@type':'Article',headline:clip(entry.title,110),description,image:[image],datePublished:entry.date,mainEntityOfPage:meta.canonical,publisher:{'@type':'Organization',name:'WUGONG 吾鋼',logo:{'@type':'ImageObject',url:absolute('/28731.jpg')}}}];
 return meta;
}
export const escapeHtml=v=>String(v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
export function headTags(meta){
 const tags=['<link rel="icon" type="image/jpeg" href="/28731.jpg">'],tag=(kind,name,value)=>{if(value)tags.push(`<meta ${kind}="${name}" content="${escapeHtml(value)}">`);};
 if(meta.noindex)tag('name','robots','noindex, follow');
 if(meta.canonical&&!meta.noindex)tags.push(`<link rel="canonical" href="${escapeHtml(meta.canonical)}">`);
 for(const [lang,href] of meta.noindex?[]:meta.alternates||[])tags.push(`<link rel="alternate" hreflang="${lang}" href="${escapeHtml(href)}">`);
 tag('name','description',meta.description);
 if(meta.title){tag('property','og:site_name','WUGONG 吾鋼');tag('property','og:type',meta.type);tag('property','og:title',meta.title);tag('property','og:description',meta.description);tag('property','og:url',meta.canonical);}
 tag('property','og:image',meta.image);if(meta.image)tag('name','twitter:card','summary_large_image');
 for(const data of meta.jsonLd||[])tags.push('<script type="application/ld+json">'+JSON.stringify(data).replace(/</g,'\\u003c')+'</script>');
 return tags.join('\n');
}
export function sitemapXml(products,entries,categories=[]){
 const row=(path,params={},english=false)=>{const m=finish({},path,params,english,'');const alternate=m.alternates.map(([lang,href])=>`<xhtml:link rel="alternate" hreflang="${lang}" href="${escapeHtml(href)}"/>`).join('');
  return [m.canonical,...(english?[address(path,{...params,lang:'en'})]:[])].map(loc=>`<url><loc>${escapeHtml(loc)}</loc>${alternate}</url>`).join('');};
 return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'
  +Object.entries(pages).map(([path,p])=>row(path,{},p.english)).join('')
  +categories.map(category=>row('/shop',{category})).join('')
  +products.map(p=>row('/product',{sku:p.sku},!!plain(p.english?.name))).join('')
  +entries.map(e=>row('/article',{id:e.id})).join('')+'</urlset>';
}
