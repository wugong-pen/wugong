import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker,{cleanLink} from './worker.js';

const official='https://wugong-pen.com';
const preview='https://wugong-test.wugong-pen.workers.dev';
const homepage=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const env={APP_ENV:'staging',PAYMENTS_LIVE:'true',ASSETS:{fetch:async()=>new Response(homepage,{headers:{'Content-Type':'text/html'}})}};
const request=(origin,path)=>worker.fetch(new Request(origin+path),env);

test('official homepage is indexable and provides site metadata',async()=>{
 const response=await request(official,'/');
 assert.equal(response.headers.get('X-Robots-Tag'),null);
 const html=await response.text();
 assert.match(html,/<title>WUGONG 吾鋼/);
 assert.match(html,/<meta name="description" content="WUGONG 吾鋼/);
 assert.match(html,/<link rel="canonical" href="https:\/\/wugong-pen\.com\/">/);
 assert.match(html,/"@type":"WebSite"/);
});
test('official robots and sitemap allow discovery of public pages only',async()=>{
 const robots=await (await request(official,'/robots.txt')).text();
 assert.match(robots,/Allow: \/\n/);
 // Private pages stay crawlable so Google can see their noindex header.
 for(const path of ["admin","member","cart","checkout"])assert.doesNotMatch(robots,new RegExp("Disallow: /"+path+"$","m"));
 assert.match(robots,/Disallow: \/payment-return/);
 const response=await request(official,'/sitemap.xml');
 assert.equal(response.status,200);
 const sitemap=await response.text();
 assert.match(sitemap,/<loc>https:\/\/wugong-pen\.com\/<\/loc>/);
 assert.doesNotMatch(sitemap,/<loc>[^<]*\/(member|admin|payment-return|cart|checkout)/);
});
test('preview host and private pages keep noindex headers',async()=>{
 assert.match((await request(preview,'/')).headers.get('X-Robots-Tag'),/noindex/);
 assert.equal(await (await request(preview,'/robots.txt')).text(),'User-agent: *\nDisallow: /\n');
 assert.equal((await request(preview,'/sitemap.xml')).status,404);
 for(const path of ['/member','/member.html','/cart','/payment-return','/admin-login','/wugong-linepay-qr.png','/?homepage-preview=1']){
   assert.match((await request(official,path)).headers.get('X-Robots-Tag'),/noindex/,path);
 }
});
test('old shop addresses move permanently and current pages do not',async()=>{
 const moves={
  '/product/product&page=1&limit=20&product_id=20':'/product?sku=legacy-20','/product/product&page=2&product_id=15':'/product?sku=legacy-15',
  '/index.php?route=product/product&product_id=24':'/product?sku=legacy-24','/product/product&product_id=37':'/product?sku=product-fuji',
  '/product/product&product_id=38':'/product?sku='+encodeURIComponent('pojun-偃月刀尖'),'/product/product&product_id=999':'/shop',
  '/世界奇木系列?sort=rating&limit=40':'/shop?category=wugong-wood','/手工墨水':'/shop?category=wugong-ink','/product/category&path=2':'/shop','/latest?page=1':'/shop',
  '/blog/post/19':'/content','/blog':'/content','/information/news':'/content','/contact':'/inquiry','/pages/聯絡我們':'/inquiry','/pages/5':'/','/account/order/payment':'/member'};
 for(const [from,to] of Object.entries(moves)){const r=await request(official,from);assert.equal(r.status,301,from);assert.equal(r.headers.get('Location'),to,from);}
 for(const path of ['/','/?lang=en','/shop','/shop?category=wugong-wood','/product?sku=legacy-20&lang=en','/product.html?sku=legacy-20','/content?kind=blog','/article?id=x','/inquiry','/brands','/nib-guide','/member','/login.css','/%E0%A4%A'])assert.notEqual((await request(official,path)).status,301,path);
});
test('missing pages send visitors home but missing files and services stay 404',async()=>{
 const missing={...env,ASSETS:{fetch:async()=>new Response(null,{status:404})}};
 const visit=(path,init={headers:{Accept:'text/html,*/*'}})=>worker.fetch(new Request(official+path,init),missing);
 for(const [path,to] of [['/no-such-page','/'],['/no-such-page.html','/'],['/a/b/c?x=1','/'],['/no-such-page?lang=en','/?lang=en']]){const r=await visit(path);assert.equal(r.status,302,path);assert.equal(r.headers.get('Location'),to,path);}
 for(const path of ['/missing.jpg','/missing.js','/missing.css','/googlebase.xml','/logistics/unknown','/cvs/unknown','/newsletter/unknown'])assert.equal((await visit(path)).status,404,path);
 assert.equal((await visit('/no-such-page',{headers:{Accept:'application/json'}})).status,404);
 assert.equal((await visit('/no-such-page',{method:'POST',headers:{Accept:'text/html'}})).status,404);
});
test('product data for search states current Taiwan shipping, delivery time and returns',async()=>{
 const {productMeta}=await import('./seo.js'),item=price=>[{sku:'a',name:'Pen',description:'Text',price,available:1,images:[]}],offer=(price,region)=>productMeta(item(price),new URLSearchParams(),region).jsonLd[0].offers,region={country:'TW',fee:60,freeOver:3000};
 assert.equal(offer(2999,region).shippingDetails.shippingRate.value,60);assert.equal(offer(3000,region).shippingDetails.shippingRate.value,0);assert.equal(offer(500,{...region,fee:80}).shippingDetails.shippingRate.value,80);
 assert.deepEqual([offer(500,region).shippingDetails.deliveryTime.handlingTime.maxValue,offer(500,region).shippingDetails.deliveryTime.transitTime.maxValue],[3,3]);
 assert.equal(offer(500).shippingDetails,undefined);assert.equal(offer(500,{country:'TW',fee:null}).shippingDetails,undefined);
 const policy=offer(500).hasMerchantReturnPolicy;assert.equal(policy.merchantReturnDays,7);assert.match(policy.returnFees,/FreeReturn$/);assert.equal(policy.applicableCountry,'TW');
});
test('page links skip the .html redirect while checkout, payment and admin links stay as they are',()=>{
 for(const [from,to] of [['/shop.html?category=wugong-wood','/shop?category=wugong-wood'],['/member.html#memberCoupons','/member#memberCoupons'],['/nib-guide.html','/nib-guide'],['/product.html?sku=a&lang=en','/product?sku=a&lang=en']])assert.equal(cleanLink(from),to);
 for(const href of ['/','/#shop','/shop','/checkout.html','/payment-return.html?order=1','/admin-orders.html','https://example.test/shop.html','mailto:a@b.test'])assert.equal(cleanLink(href),href);
});
