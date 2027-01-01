import {shippingQuote,shippingStatements} from './shipping.js';
import {firstGiftQuote,firstGiftStatements,firstSchema,firstGiftForOrder,giftPhone} from './first-purchase.js';
import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';import worker from './worker.js';import {catalogQuote,catalogGuards} from './commerce.js';
import {defaults} from './homepage-config.js';
import {newCouponCode} from './coupon-code.js';
import {youtubeId,brandKinds,contentPath} from './content-model.js';
import {validateHomepage} from './homepage-config.js';
test('homepage supports multiple ordered slideshows and embedded videos with legacy defaults',async()=>{
 const {sql,call}=setup(),config=defaults();delete config.media;assert.deepEqual(validateHomepage(config).media,[]);
 config.media=[{type:'slideshow',title:'作品集',autoplay:true,interval:5,photos:[{src:'/28731.jpg',caption:'第一張'},{src:'/964161_0.jpg',caption:'第二張'}]},{type:'youtube',title:'工藝影片',id:'M7lc1UVf-VE'}];
 assert.equal((await call('/api/admin/homepage','POST',{config,version:0})).status,200);
 assert.deepEqual((await call('/api/homepage','GET',undefined,'')).data.config.media,config.media);
 for(const media of [[{...config.media[0],photos:[]}],[{...config.media[0],interval:1}],[{...config.media[0],photos:[{src:'https://other.test/photo.jpg',caption:''}]}],[{...config.media[1],id:'<script>alert(1)</script>'}]])assert.equal((await call('/api/admin/homepage','POST',{config:{...config,media},version:1})).status,400);
 assert.equal((await call('/api/admin/homepage','POST',{config:{...config,media:[...config.media].reverse()},version:1})).status,200);
 assert.equal((await call('/api/homepage','GET',undefined,'')).data.config.media[0].type,'youtube');sql.close();
});
test('content videos accept only YouTube IDs and verified URL shapes',()=>{
 for(const url of ['https://youtu.be/M7lc1UVf-VE','https://www.youtube.com/watch?v=M7lc1UVf-VE','https://www.youtube.com/shorts/M7lc1UVf-VE','https://www.youtube-nocookie.com/embed/M7lc1UVf-VE','<iframe width="560" height="315" src="https://www.youtube.com/embed/M7lc1UVf-VE?start=5&amp;rel=0" title="Video" allowfullscreen></iframe>'])assert.equal(youtubeId(url),'M7lc1UVf-VE');
 for(const url of ['javascript:alert(1)','https://evil.test/watch?v=M7lc1UVf-VE','https://www.youtube.com.evil.test/watch?v=M7lc1UVf-VE','https://secret@www.youtube.com/watch?v=M7lc1UVf-VE','https://youtu.be/bad','<script>alert(1)</script>','<iframe src="https://evil.test/video"></iframe>'])assert.throws(()=>youtubeId(url));
});
test('journal articles carry an optional product link, also on databases created before it existed',async()=>{
 const {sql,call}=setup();const base={id:'',version:0,kind:'blog',status:'published',title:'連結測試',summary:'',date:'2026-12-29',cover:'',source:'',blocks:[{type:'text',text:'內文'}]};
 const plain=(await call('/api/admin/content-entry','POST',base)).data.entry;assert.equal(plain.shop,'');
 sql.exec('ALTER TABLE content_entries DROP COLUMN shop');
 assert.equal((await call('/api/content-entry?id='+plain.id,'GET',undefined,'')).data.entry.shop,'');
 const linked=(await call('/api/admin/content-entry','POST',{...plain,shop:'https://wugong-pen.com/product.html?sku=a&lang=en'})).data.entry;assert.equal(linked.shop,'https://wugong-pen.com/product.html?sku=a');
 const shown=(await call('/api/content-entry?id='+plain.id,'GET',undefined,'')).data.entry;assert.equal(shown.shop,linked.shop);assert.deepEqual(Object.keys(shown).sort(),['blocks','cover','date','id','kind','shop','source','summary','title']);
 assert.equal((await call('/api/admin/content-entry','POST',{...linked,shop:''})).data.entry.shop,'');
 for(const shop of ['javascript:alert(1)','http://wugong-pen.com/','https://u:p@example.test'])assert.equal((await call('/api/admin/content-entry','POST',{...base,shop})).status,400);
 sql.close();
});
test('five journal categories protect drafts, publish and archive safely, validate links and audit atomically',async()=>{
 const {sql,call}=setup();
 assert.deepEqual((await call('/api/content','GET',undefined,'')).data.entries,[]);
 assert.equal((await call('/api/admin/content','GET',undefined,'member')).status,403);
 const base={id:'',version:0,kind:'blog',status:'draft',title:'測試 <script>alert(1)</script>',summary:'文字摘要',date:'2026-09-16',cover:'/28731.jpg',source:'https://example.com/report',blocks:[{type:'text',text:'第一段\n第二行'},{type:'image',src:'/28731.jpg',caption:'作品照片'},{type:'youtube',id:'M7lc1UVf-VE',caption:'影片說明'}]};
 assert.equal((await call('/api/admin/content-entry','POST',base,'member')).status,403);
 assert.equal((await call('/api/admin/content-entry','POST',base,'admin',{Origin:'https://other.test'})).status,403);
 let draft=(await call('/api/admin/content-entry','POST',base)).data.entry;assert.equal(draft.version,1);
 assert.equal((await call('/api/content-entry?id='+draft.id,'GET',undefined,'')).status,404);
 assert.equal((await call('/api/content','GET',undefined,'')).data.entries.length,0);
 assert.equal((await call('/api/admin/content-entry?id='+draft.id)).data.entry.blocks[0].text,base.blocks[0].text);
 let published=(await call('/api/admin/content-entry','POST',{...draft,status:'published'})).data.entry;
 const detail=(await call('/api/content-entry?id='+draft.id,'GET',undefined,'')).data.entry;
 assert.equal(detail.title,base.title);assert.equal(detail.version,undefined);assert.equal(detail.status,undefined);
 assert.deepEqual(detail.blocks[2],base.blocks[2]);
 assert.equal((await call('/api/admin/content-entry','POST',draft)).status,409);
 for(const kind of ['awards','events','media','collaborations'])assert.equal((await call('/api/admin/content-entry','POST',{...base,kind,status:'published'})).status,200);
 for(const kind of ['blog','awards','events','media','collaborations']){const entries=(await call('/api/content?kind='+kind,'GET',undefined,'')).data.entries;assert.equal(entries.length,1);assert.equal(entries[0].kind,kind);assert.equal(entries[0].blocks,undefined);}
 for(const invalid of [{source:'javascript:alert(1)'},{source:'https://user:secret@example.test'},{cover:'https://example.test/a.jpg'},{cover:'/media/'+'0'.repeat(64)},{date:'2026-02-30'},{kind:'unknown'},{status:'unknown'},{blocks:[]},{blocks:[{type:'html',text:'<script>'}]},{blocks:[{type:'text',text:'a'.repeat(5001)}]}])assert.equal((await call('/api/admin/content-entry','POST',{...base,status:'published',...invalid})).status,400,JSON.stringify(invalid));
 assert.equal((await call('/api/content?page=-1','GET',undefined,'')).status,400);
 assert.equal((await call('/api/content?page=2','GET',undefined,'')).data.entries.length,0);
 assert.equal((await call('/api/admin/content?kind=blog&status=published&q='+encodeURIComponent('測試'))).data.entries.length,1);
 sql.exec("CREATE TRIGGER fail_content_audit BEFORE INSERT ON commerce_audit WHEN NEW.action='content.update' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END;");
 assert.equal((await call('/api/admin/content-entry','POST',{...published,status:'archived'})).status,500);
 assert.equal((await call('/api/content-entry?id='+draft.id,'GET',undefined,'')).status,200);
 sql.exec('DROP TRIGGER fail_content_audit');
 const archived=(await call('/api/admin/content-entry','POST',{...published,status:'archived'})).data.entry;assert.equal(archived.version,3);
 assert.equal((await call('/api/content-entry?id='+draft.id,'GET',undefined,'')).status,404);
 assert.equal((await call('/api/content?kind=blog','GET',undefined,'')).data.entries.length,0);
 assert.equal((await call('/api/admin/content?kind=blog&status=archived')).data.entries.length,1);
 assert.equal((await call('/api/admin/content-entry','POST',{...archived,status:'published'})).data.entry.id,draft.id);
 assert.equal(sql.prepare("SELECT count(*) n FROM commerce_audit WHERE action LIKE 'content.%'").get().n,8);
 assert.ok((await call('/api/content','GET',undefined,'')).data.entries.some(e=>e.kind==='collaborations'));
 assert.equal((await call('/api/admin/content?kind=collaborations')).data.entries.length,1);
 sql.close();
});
test('homepage saves persist, require admin and same origin, reject invalid settings and stale updates',async()=>{
 const {sql,call}=setup(),config=defaults();
 assert.equal((await call('/api/homepage','GET',undefined,'')).data.version,0);
 for(const role of ['','member'])assert.equal((await call('/api/admin/homepage','POST',{config,version:0},role)).status,403);
 assert.equal((await call('/api/admin/homepage','POST',{config,version:0},'admin',{Origin:'https://evil.test'})).status,403);
 config.texts.title.text='新的首頁 <img src=x onerror=alert(1)>';
 const saved=await call('/api/admin/homepage','POST',{config,version:0});assert.equal(saved.status,200);assert.equal(saved.data.version,1);
 assert.equal((await call('/api/homepage','GET',undefined,'')).data.config.texts.title.text,config.texts.title.text);
 assert.equal((await call('/api/admin/homepage','POST',{config,version:0})).status,409);
 assert.equal((await call('/api/admin/homepage','POST',{config:{...config,image:'https://other.test/photo.jpg'},version:1})).status,400);
 assert.equal((await call('/api/admin/homepage','POST',{config:{...config,image:'/media/'+'0'.repeat(64)},version:1})).status,400);
 for(const invalid of [{size:999},{color:'red;display:none'},{font:'__proto__'}]){const bad=structuredClone(config);Object.assign(bad.texts.title,invalid);assert.equal((await call('/api/admin/homepage','POST',{config:bad,version:1})).status,400);}
 config.background='#223344';assert.equal((await call('/api/admin/homepage','POST',{config,version:1})).data.version,2);
 assert.equal((await call('/api/admin/homepage','GET')).data.config.background,'#223344');
 assert.equal(sql.prepare("SELECT count(*) n FROM commerce_audit WHERE action='homepage.update'").get().n,2);
 assert.equal((await call('/?homepage-preview=1','GET',undefined,'')).status,303);
 sql.close();
});
const giftCart={items:[{category:'pen',categoryIds:['wugong-wood','wugong'],price:1000,quantity:1}]};
// Seed products belong to WUGONG, as every listed product on the live site has a brand.
function setup(){const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE orders(id INTEGER PRIMARY KEY,order_number TEXT UNIQUE,customer_name TEXT,phone TEXT,email TEXT,address TEXT,shipping TEXT,payment TEXT,note TEXT,items TEXT,total INTEGER,status TEXT,created_at TEXT)');for(const f of ['schema-members.sql','schema-admin.sql','schema-checkout.sql','schema-payments.sql','schema-commerce.sql','schema-homepage.sql','seed-inventory-staging.sql','seed-products.sql'])sql.exec(readFileSync(new URL(f,import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('schema-modules.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('schema-categories-gifts.sql',import.meta.url),'utf8'));sql.exec("UPDATE product_families SET confirmed=1; UPDATE inventory SET available=5 WHERE sku LIKE 'body-%'; INSERT OR IGNORE INTO product_categories(sku,category_id) SELECT sku,'wugong-wood' FROM products;");
 const DB={prepare(q){let params=[];return{bind(...v){params=v;return this;},async first(){return sql.prepare(q).get(...params)||null;},async all(){return{results:sql.prepare(q).all(...params)};},async run(){return{meta:{changes:sql.prepare(q).run(...params).changes}};}};},async batch(ss){sql.exec('BEGIN');try{const r=[];for(const s of ss)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 for(const id of ['owner','customer'])sql.prepare('INSERT INTO members VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(id,id+'@example.test','password-hash',id,'1990-01-01','TW','','',1,'2026-09-14','2026-09-14');sql.exec("INSERT INTO admin_members VALUES ('owner',1,'now')");const token='a'.repeat(64),hash=createHash('sha256').update(token).digest('hex');sql.prepare('INSERT INTO admin_sessions VALUES (?,?,?,?)').run(hash,'owner','password-hash',Math.floor(Date.now()/1000)+3600);sql.prepare('INSERT INTO member_sessions VALUES (?,?,?)').run(hash,'customer',Math.floor(Date.now()/1000)+3600);
 const env={DB,APP_ENV:'staging',PAYMENT_ORIGIN:'https://wugong-test.wugong-pen.workers.dev',BANK_TEST_CONFIG:JSON.stringify({bank:'test',code:'test',branch:'test',holder:'test',account:'test',days:3})};
 const call=async(path,method='GET',data,kind='admin',extra={})=>{const headers={Origin:'https://shop.test','Content-Type':'application/json',Cookie:kind==='admin'?'__Host-wugong_admin='+token:kind==='member'?'__Host-wugong_session='+token:'',...extra};const r=await worker.fetch(new Request('https://shop.test'+path,{method,headers,...(data===undefined?{}:{body:data instanceof Uint8Array?data:JSON.stringify(data)})}),env);return{status:r.status,headers:r.headers,data:r.headers.get('Content-Type')?.includes('json')?await r.json():new Uint8Array(await r.arrayBuffer())};};return{sql,env,call};}
test('catalog CRUD changes pricing, archiving blocks checkout and stale edits roll back',async()=>{const{sql,env,call}=setup();
 assert.equal((await call('/api/catalog','GET',undefined,'')).data.products.length,6);
 assert.equal((await call('/api/admin/products','GET',undefined,'member')).status,403);
 const draft={sku:'new-ink',family:'new-ink',name:'墨水',variant:'藍色',description:'<script>not html</script>',category:'ink',price:600,active:0,images:[],version:0};
 assert.equal((await call('/api/admin/product','POST',draft)).status,200);assert.equal((await call('/api/catalog?sku=new-ink','GET',undefined,'')).data.products.length,0);
 assert.equal((await call('/api/admin/product','POST',{...draft,version:1,active:1})).status,200);
 const count=sql.prepare('SELECT count(*) n FROM commerce_audit').get().n;assert.equal((await call('/api/admin/product','POST',{...draft,version:1,price:1})).status,409);assert.equal(sql.prepare('SELECT count(*) n FROM commerce_audit').get().n,count);
 const q=await catalogQuote(env,[{id:'new-ink',nib:'藍色',quantity:2,price:1}]);assert.equal(q.total,1200);
 assert.equal((await call('/api/admin/family','POST',{family:'new-ink',version:1,threshold:2,delta:10,expected:0,reason:'進貨'})).status,200);
 const order={customer:{name:'test',country:'JP',address:'test',phone:'test'},items:[{id:'new-ink',nib:'藍色',quantity:1}],payment:'bank',expectedTotal:600};assert.equal((await call('/api/order','POST',order,'member',{'Idempotency-Key':'overseas-ink-00001'})).status,400);
 assert.equal((await call('/api/admin/product','POST',{...draft,version:2,active:0})).status,200);
 await assert.rejects(()=>env.DB.batch([...catalogGuards(env,q.items),env.DB.prepare("INSERT INTO orders(order_number) VALUES ('must-not-exist')")]));assert.equal(sql.prepare('SELECT count(*) n FROM orders').get().n,0);assert.equal(sql.prepare('SELECT count(*) n FROM catalog_checks').get().n,0);
 await assert.rejects(()=>catalogQuote(env,[{id:'new-ink',nib:'藍色',quantity:1}]));sql.close();});
test('stock adjustments compare current availability and audit failures cannot alter stock',async()=>{const{call,sql}=setup();const d={family:'product-fuji',version:1,threshold:2,delta:3,expected:5,reason:'入庫'};assert.equal((await call('/api/admin/family','POST',d)).status,200);assert.equal((await call('/api/admin/family','POST',d)).status,409);assert.equal(sql.prepare("SELECT available FROM inventory WHERE sku='body-product-fuji'").get().available,8);assert.equal((await call('/api/admin/family','POST',{...d,version:2,expected:8,delta:-9})).status,409);assert.equal((await call('/api/admin/family','POST',{...d,version:2,reason:''})).status,400);assert.equal((await call('/api/admin/family','POST',{...d,version:2,expected:8},'admin',{Origin:'https://evil.test'})).status,403);sql.exec("CREATE TRIGGER deny_commerce_audit BEFORE INSERT ON commerce_audit BEGIN SELECT RAISE(ABORT,'audit failed'); END;");assert.equal((await call('/api/admin/family','POST',{...d,version:2,expected:8})).status,500);assert.equal(sql.prepare("SELECT available FROM inventory WHERE sku='body-product-fuji'").get().available,8);sql.close();});
test('members, order notes and images remain protected with no credential disclosure',async()=>{const{call,sql}=setup();const list=await call('/api/admin/members');assert.equal(list.status,200);assert.ok(!JSON.stringify(list.data).includes('password'));assert.equal((await call('/api/admin/member?id=customer')).status,200);assert.equal((await call('/api/admin/member','PATCH',{id:'owner',active:0,expected:1,reason:'test'})).status,400);assert.equal((await call('/api/admin/member','PATCH',{id:'customer',active:0,expected:1,reason:'停用'})).status,200);assert.equal(sql.prepare('SELECT count(*) n FROM member_sessions').get().n,0);
 sql.exec("INSERT INTO orders(order_number,total,status,created_at) VALUES ('ORDER',100,'pending','now')");const notes={orderNumber:'ORDER',admin_note:'內部備註',carrier:'郵局',tracking:'123456',version:0};assert.equal((await call('/api/admin/order-management','POST',notes)).status,200);assert.equal((await call('/api/admin/order-management','POST',notes)).status,409);assert.equal((await call('/api/admin/order-management?order=ORDER')).data.management.tracking,'123456');
 const png=new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6v1UAAAAASUVORK5CYII=','base64'));assert.equal((await call('/api/admin/images','POST',png,'',{ 'Content-Type':'image/png'})).status,403);assert.equal((await call('/api/admin/images','POST',new Uint8Array(30),'admin',{'Content-Type':'image/png'})).status,400);assert.equal((await call('/api/admin/images','POST',png,'admin',{'Content-Type':'image/svg+xml'})).status,415);assert.equal((await call('/api/admin/images','POST',new Uint8Array(1048577),'admin',{'Content-Type':'image/png'})).status,413);
 const image=await call('/api/admin/images','POST',png,'admin',{'Content-Type':'image/png'});assert.equal(image.status,200);const file=await call(image.data.url,'GET',undefined,'');assert.equal(file.headers.get('Content-Type'),'image/png');assert.deepEqual(file.data,png);assert.equal((await call('/api/admin/audit','GET',undefined,'')).status,403);sql.close();});
import {discountQuote,couponStatements,youtube} from './modules.js';
import {reserveStatements,expireReservations,lockPayment,settlePayment} from './inventory.js';
test('shared pen bodies prevent overselling across nibs, retain old stock, and copy as zero-stock drafts',async()=>{
 const {sql,env,call}=setup();sql.exec("UPDATE inventory SET available=3 WHERE sku='body-product-pojun'");
 const q=await catalogQuote(env,[{id:'pojun-單尖',nib:'單尖',quantity:2},{id:'pojun-雙層特殊尖',nib:'雙層特殊尖',quantity:2}]);
 await assert.rejects(()=>env.DB.batch([env.DB.prepare("INSERT INTO orders(order_number) VALUES ('OVER')"),...reserveStatements(env,'OVER',q.items,'bank')]));assert.equal(sql.prepare("SELECT available FROM inventory WHERE sku='body-product-pojun'").get().available,3);
 const one=await catalogQuote(env,[{id:'pojun-單尖',nib:'單尖',quantity:1}]);await env.DB.batch([env.DB.prepare("INSERT INTO orders(order_number,status) VALUES ('ONE','pending')"),...reserveStatements(env,'ONE',one.items,'bank')]);
 assert.equal((await call('/api/catalog?family=product-pojun')).data.products.every(p=>p.available===2),true);assert.equal(sql.prepare("SELECT available FROM inventory WHERE sku='pojun-單尖'").get().available,5);
 sql.exec("UPDATE checkout_reservations SET expires_at='2000-01-01'");await expireReservations(env);await expireReservations(env);assert.equal(sql.prepare("SELECT available FROM inventory WHERE sku='body-product-pojun'").get().available,3);
 const copied=await call('/api/admin/copy-product','POST',{family:'product-pojun'});assert.equal(copied.status,200);assert.equal(sql.prepare('SELECT count(*) AS n FROM products WHERE family=? AND active=0').get(copied.data.family).n,4);assert.equal(sql.prepare('SELECT available FROM inventory WHERE sku=?').get('body-'+copied.data.family).available,0);
 assert.equal((await call('/api/admin/nibs','POST',{name:'新款三層尖',active:1})).status,200);assert.equal((await call('/api/admin/nibs','POST',{name:'單尖',active:0})).status,200);await assert.rejects(()=>env.DB.batch(catalogGuards(env,one.items)));await assert.rejects(()=>catalogQuote(env,[{id:'pojun-單尖',nib:'單尖',quantity:1}]));sql.close();
});
test('coupon eligibility, caps, one use per member, atomic quota, expiry release and paid use persist',async()=>{
 const {sql,env,call}=setup(),now=Date.now();const c={code:'SAVE2027',kind:'percent',amount:10,minimum:20000,maximum:3000,scope:'family',target:'product-pojun',starts:new Date(now-60000).toISOString(),ends:new Date(now+86400000).toISOString(),quota:1,active:1,version:0};
 assert.equal((await call('/api/admin/coupon','POST',c,'member')).status,403);assert.equal((await call('/api/admin/coupon','POST',c)).status,200);
 const items=[{id:'pojun-單尖',nib:'單尖',quantity:1},{id:'product-fuji',nib:'WUGONG 筆尖',quantity:1}],q=await discountQuote(env,await catalogQuote(env,items),'SAVE2027','customer');assert.equal(q.discount,2500);assert.equal(q.total,142500);
 await assert.rejects(async()=>discountQuote(env,await catalogQuote(env,[items[1]]),'SAVE2027','customer'));
 const create=(id,member,quote)=>env.DB.batch([env.DB.prepare("INSERT INTO orders(order_number,total,status,payment) VALUES (?,?,'pending','paypal')").bind(id,quote.total),...reserveStatements(env,id,quote.items,'paypal'),...couponStatements(env,quote,member,id)]);
 await create('COUPON1','customer',q);await assert.rejects(()=>create('COUPON2','other',q));assert.equal(sql.prepare("SELECT count(*) n FROM orders WHERE order_number='COUPON2'").get().n,0);await assert.rejects(async()=>discountQuote(env,await catalogQuote(env,items),'SAVE2027','customer'));
 sql.exec("UPDATE checkout_reservations SET expires_at='2000-01-01'");await expireReservations(env);assert.equal(sql.prepare('SELECT count(*) n FROM promotion_claims').get().n,0);
 const again=await discountQuote(env,await catalogQuote(env,items),'SAVE2027','customer');await create('COUPON3','customer',again);await lockPayment(env,'COUPON3');await settlePayment(env,{order_number:'COUPON3',total:again.total},'paypal','coupon-paid');await expireReservations(env);assert.equal(sql.prepare('SELECT count(*) n FROM promotion_claims').get().n,1);
 assert.equal(sql.prepare("SELECT discount FROM order_discounts WHERE order_number='COUPON1'").get().discount,2500);
 assert.equal((await call('/api/admin/coupon','POST',{...c,version:1,kind:'fixed',amount:999999,maximum:3000,quota:2})).status,200);const cap=await discountQuote(env,await catalogQuote(env,items),'SAVE2027','other').catch(e=>e);assert.equal(cap.discount,3000);sql.close();
});
test('YouTube embed parser accepts video identifiers and rejects arbitrary embeds',()=>{assert.equal(youtube('https://youtu.be/dQw4w9WgXcQ'),'dQw4w9WgXcQ');assert.equal(youtube('<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>'),'dQw4w9WgXcQ');assert.throws(()=>youtube('<script>alert(1)</script>'));assert.throws(()=>youtube('https://evil.test/embed/dQw4w9WgXcQ'));});

test('brand categories reach public pages, copied products and coupon eligibility without losing ink restrictions',async()=>{
 const {sql,env,call}=setup();assert.equal((await call('/api/categories','GET',undefined,'')).data.categories.length,8);
 sql.exec('DELETE FROM product_categories');
 assert.equal((await call('/api/admin/categories','POST',{name:'非法',version:0},'member')).status,403);
 const created=await call('/api/admin/categories','POST',{name:'新系列',parent:'wugong',kind:'ink',version:0});assert.equal(created.status,200);const id=created.data.id;
 assert.equal((await call('/api/admin/categories','POST',{name:'子子分類',parent:id,kind:'pen',version:0})).status,400);
 const product={sku:'category-ink',family:'category-ink',name:'分類墨水',variant:'藍色',category:'craft',category_id:id,price:600,active:1,images:[],version:0};
 assert.equal((await call('/api/admin/product','POST',product)).status,200);
 assert.equal((await call('/api/catalog?category='+id)).data.products[0].category,'ink');
 assert.equal((await call('/api/catalog?category=wugong')).data.products.length,1);
 const copied=await call('/api/admin/copy-product','POST',{family:product.family});assert.equal(sql.prepare('SELECT category_id FROM product_categories WHERE sku=?').get(copied.data.family+'-0').category_id,id);
 const coupon={code:'BRAND100',kind:'fixed',amount:100,minimum:0,maximum:100,scope:'category',target:'wugong',starts:new Date(Date.now()-60000).toISOString(),ends:new Date(Date.now()+86400000).toISOString(),quota:10,active:1,version:0};
 assert.equal((await call('/api/admin/coupon','POST',coupon)).status,200);assert.equal((await discountQuote(env,await catalogQuote(env,[{id:product.sku,nib:'藍色',quantity:1}]),'BRAND100','customer')).discount,100);
 assert.equal((await call('/api/admin/categories','POST',{id,name:'新名稱',parent:'wugong',kind:'ink',version:1})).status,200);
 assert.equal((await call('/api/admin/categories','POST',{id,name:'新名稱',parent:'wugong',kind:'pen',version:2})).status,400);
 assert.equal((await call('/api/admin/product','POST',{...product,version:1,category_id:'missing'})).status,400);sql.close();
});

test('zero-value gift coupons create immutable order gifts, retain usage guards and reject overseas ink gifts',async()=>{
 const {sql,env,call}=setup(),c={code:'GIFT2027',kind:'gift',amount:0,maximum:0,minimum:100,scope:'all',target:'',gift_text:'贈送 wugong 墨水 1 瓶',gift_kind:'ink',starts:new Date(Date.now()-60000).toISOString(),ends:new Date(Date.now()+86400000).toISOString(),quota:1,active:1,version:0};
 assert.equal((await call('/api/admin/coupon','POST',{...c,gift_text:''})).status,400);assert.equal((await call('/api/admin/coupon','POST',c)).status,200);
 const items=[{id:'product-fuji',nib:'WUGONG 筆尖',quantity:1}],q=await discountQuote(env,await catalogQuote(env,items),'GIFT2027','customer');assert.equal(q.discount,0);assert.equal(q.total,120000);assert.equal(q.gift,c.gift_text);
 const order={customer:{name:'test',country:'JP',address:'test',phone:'+819012345678'},items,payment:'bank',expectedTotal:q.total,coupon:'GIFT2027'};
 assert.equal((await call('/api/order','POST',order,'member',{'Idempotency-Key':'gift-overseas-order'})).status,400);
 const r=await call('/api/order','POST',{...order,customer:{...order.customer,country:'TW'}},'member',{'Idempotency-Key':'gift-domestic-order'});assert.equal(r.status,200,JSON.stringify(r.data));
 const detail=await call('/api/admin/order-management?order='+r.data.orderNumber);assert.equal(detail.data.gift.description,c.gift_text+'；首購贈品：wugong 墨水一瓶');assert.equal(detail.data.discount.discount,0);
 assert.ok(sql.prepare('SELECT note FROM orders WHERE order_number=?').get(r.data.orderNumber).note.includes(c.gift_text));
 await assert.rejects(async()=>discountQuote(env,await catalogQuote(env,items),'GIFT2027','customer'));
 assert.equal((await call('/api/admin/coupon','POST',{...c,version:1,gift_text:'新贈品'})).status,200);
 assert.equal(sql.prepare('SELECT description FROM order_gifts WHERE order_number=?').get(r.data.orderNumber).description,c.gift_text);
 sql.exec("UPDATE checkout_reservations SET expires_at='2000-01-01'");await expireReservations(env);assert.equal(sql.prepare('SELECT count(*) n FROM promotion_claims').get().n,0);assert.equal(sql.prepare('SELECT count(*) n FROM order_gifts').get().n,1);sql.close();
});

test('additive coupon migration preserves existing uses and rerunning never resurrects expired claims',()=>{
 const {sql}=setup();sql.exec("DELETE FROM commerce_migrations; INSERT INTO orders(order_number) VALUES ('OLD'); INSERT INTO coupons VALUES ('OLD', 'fixed', 100, 0, 100, 'all', '', '2026-01-01', '2027-01-01', 10, 1, 3); INSERT INTO coupon_claims VALUES ('OLD','customer','OLD',100)");
 const migration=readFileSync(new URL('schema-categories-gifts.sql',import.meta.url),'utf8');sql.exec(migration);assert.equal(sql.prepare("SELECT version FROM promotions WHERE code='OLD'").get().version,3);assert.equal(sql.prepare('SELECT count(*) n FROM promotion_claims').get().n,1);
 sql.exec("DELETE FROM promotion_claims; UPDATE promotions SET amount=200 WHERE code='OLD'");sql.exec(migration);assert.equal(sql.prepare('SELECT count(*) n FROM promotion_claims').get().n,0);assert.equal(sql.prepare("SELECT amount FROM promotions WHERE code='OLD'").get().amount,200);sql.close();
});

test('member service preserves order ownership, unique numbers, dates, versions and atomic audit',async()=>{
 const {sql,call}=setup();
 sql.prepare("INSERT INTO orders(order_number,items,total,status,created_at) VALUES (?,?,?,?,?)").run('OWNED','[{"product":"富士山","quantity":2,"nib":"WUGONG"}]',240000,'paid','2026-09-18');
 sql.prepare('INSERT INTO member_orders VALUES (?,?,?,?)').run('OWNED','customer','TW','owned-key');
 sql.prepare("INSERT INTO orders(order_number,items,total,status,created_at) VALUES (?,?,?,?,?)").run('OTHER','[]',120000,'paid','2026-09-18');
 sql.prepare('INSERT INTO member_orders VALUES (?,?,?,?)').run('OTHER','owner','TW','other-key');
 const info=await call('/api/admin/member?id=customer');assert.equal(info.data.member.birthday,'1990-01-01');assert.equal(info.data.orders.length,1);assert.match(info.data.orders[0].items,/富士山/);assert.equal(info.data.service.version,0);
 const data={id:'customer',member_number:'WG-001',version:0,warranties:[{product:'富士山',card:'CARD-001',start_date:'2026-09-18',end_date:'2027-09-18',order_number:'OWNED',note:'第一支'},{product:'富士山',card:'CARD-002',start_date:'2026-09-18',end_date:'2027-09-18',order_number:'OWNED',note:'第二支'}]};
 for(const role of ['','member'])assert.equal((await call('/api/admin/member-service','POST',data,role)).status,403);
 assert.equal((await call('/api/admin/member-service','POST',data,'admin',{Origin:'https://evil.test'})).status,403);
 for(const delta of [{end_date:'2025-01-01'},{start_date:'2026-02-30'},{order_number:'OTHER'}])assert.equal((await call('/api/admin/member-service','POST',{...data,warranties:[{...data.warranties[0],...delta}]})).status,400);
 const saved=await call('/api/admin/member-service','POST',data);assert.equal(saved.status,200,JSON.stringify(saved.data));assert.equal(saved.data.service.warranties.length,2);
 assert.equal((await call('/api/admin/member-service','POST',data)).status,409);
 const current={id:'customer',...saved.data.service};assert.equal((await call('/api/admin/member-service','POST',{...current,warranties:[]})).status,400);
 assert.equal((await call('/api/admin/member-service','POST',{id:'owner',member_number:'WG-001',version:0,warranties:[]})).status,409);
 assert.equal((await call('/api/admin/member-service','POST',{id:'owner',member_number:'WG-002',version:0,warranties:[{...data.warranties[0],order_number:''}]})).status,409);
 assert.equal((await call('/api/admin/member?id=owner')).data.service.version,0);
 sql.exec("CREATE TRIGGER deny_service_audit BEFORE INSERT ON commerce_audit BEGIN SELECT RAISE(ABORT,'audit failed'); END;");
 assert.equal((await call('/api/admin/member-service','POST',{...current,member_number:'CHANGED'})).status,500);
 const after=await call('/api/admin/member?id=customer');assert.equal(after.data.service.member_number,'WG-001');assert.equal(after.data.service.version,1);assert.equal(after.data.service.warranties.length,2);
 sql.close();
});
test('manual members support editable profiles and purchases without creating login accounts or affecting orders',async()=>{
 const {sql,call}=setup();const data={id:'',version:0,name:'現場客人',email:'contact@example.test',birthday:'1985-04-03',country:'TW',phone:'0912345678',address:'台北',purchases:[{product:'富士山／F尖',date:'2025-06-01',quantity:1,amount:25000,source:'現場展售',note:'舊客戶補登'}]};
 for(const role of ['','member'])assert.equal((await call('/api/admin/member-profile','POST',data,role)).status,403);
 assert.equal((await call('/api/admin/member-profile','POST',data,'admin',{Origin:'https://evil.test'})).status,403);
 for(const change of [{birthday:'2026-02-30'},{birthday:'2999-01-01'},{country:'XX'},{email:'bad'},{purchases:[{...data.purchases[0],quantity:0}]}])assert.equal((await call('/api/admin/member-profile','POST',{...data,...change})).status,400);
 const created=await call('/api/admin/member-profile','POST',data);assert.equal(created.status,200,JSON.stringify(created.data));const id=created.data.id;
 const row=sql.prepare('SELECT * FROM members WHERE id=?').get(id);assert.equal(row.active,0);assert.equal(row.password_hash,'offline-contact');assert.notEqual(row.email,data.email);assert.equal(sql.prepare('SELECT count(*) n FROM orders').get().n,0);
 let detail=(await call('/api/admin/member?id='+id)).data;assert.equal(detail.member.email,data.email);assert.equal(detail.offline,true);assert.equal(detail.purchases[0].product,data.purchases[0].product);
 assert.equal((await call('/api/admin/members?q=contact')).data.members[0].id,id);
 const update={...data,id,version:detail.profile_version,updated_at:detail.member.updated_at,purchases:detail.purchases,name:'更正姓名'};assert.equal((await call('/api/admin/member-profile','POST',update)).status,200);assert.equal((await call('/api/admin/member-profile','POST',update)).status,409);
 assert.equal((await call('/api/admin/member-profile','POST',{...update,version:2,updated_at:(await call('/api/admin/member?id='+id)).data.member.updated_at,purchases:[]})).status,400);
 const warranty={id,version:0,member_number:'OFFLINE-001',warranties:[{product:'富士山',card:'CARD-001',start_date:'2025-06-01',end_date:'2027-06-01',order_number:'',note:'現場購買'}]};assert.equal((await call('/api/admin/member-service','POST',warranty)).status,200);
 detail=(await call('/api/admin/member?id='+id)).data;assert.equal(detail.member.name,'更正姓名');assert.equal(detail.service.member_number,'OFFLINE-001');assert.equal(detail.service.warranties[0].card,'CARD-001');
 assert.equal((await call('/api/admin/member-profile','POST',{...data,id:'customer',updated_at:'2026-09-14',email:'different@example.test'})).status,400);
 sql.exec("CREATE TRIGGER fail_profile_audit BEFORE INSERT ON commerce_audit WHEN NEW.action IN ('member.create','member.profile') BEGIN SELECT RAISE(ABORT,'audit unavailable'); END");
 assert.equal((await call('/api/admin/member-profile','POST',{...update,version:2,updated_at:detail.member.updated_at,name:'不得保存'})).status,500);assert.equal(sql.prepare('SELECT name FROM members WHERE id=?').get(id).name,'更正姓名');
 const before=sql.prepare('SELECT count(*) n FROM members').get().n;assert.equal((await call('/api/admin/member-profile','POST',data)).status,500);assert.equal(sql.prepare('SELECT count(*) n FROM members').get().n,before);sql.close();
});
test('first pen gift settings are editable, region-safe, atomic and shared across campaigns',async()=>{
 const {sql,env,call}=setup();const settings=(await call('/api/admin/first-purchase')).data.settings;assert.equal(settings[0].description,'wugong 墨水一瓶');assert.equal(settings[1].description,'藏娥筆記本一本');
 assert.equal((await call('/api/member/coupons','GET',undefined,'')).status,401);
 const wallet=await call('/api/member/coupons','GET',undefined,'member');
 assert.equal(wallet.status,200);
 assert.equal(wallet.data.state,'available');
 assert.deepEqual(wallet.data.offers.map(({region,active})=>[region,active]),[['TW',true],['overseas',true]]);
 for(const role of ['','member'])assert.equal((await call('/api/admin/first-purchase','POST',settings[0],role)).status,403);
 assert.equal((await call('/api/admin/first-purchase','POST',settings[0],'admin',{Origin:'https://evil.test'})).status,403);
 assert.equal((await call('/api/admin/first-purchase','POST',{...settings[1],kind:'ink'})).status,400);
 const p=sql.prepare("SELECT * FROM products WHERE category='pen' LIMIT 1").get(),items=[{id:p.sku,nib:p.variant,quantity:1}];
 const quote=await call('/api/checkout/quote','POST',{items,country:'TW'},'member');assert.equal(quote.status,200);assert.equal(quote.data.firstGift.kind,'ink');assert.equal((await call('/api/checkout/quote','POST',{items,country:'JP'},'member')).data.firstGift.kind,'other');
 assert.equal(quote.data.firstGiftReason,'enterPhone');
 assert.equal((await call('/api/checkout/quote','POST',{items},'member')).data.firstGiftReason,'country');
 sql.exec(`INSERT INTO orders(order_number,items,status) VALUES ('INK-ONLY','[{"category":"ink"}]','completed'); INSERT INTO member_orders VALUES ('INK-ONLY','customer','TW','ink-only-history')`);
 // Any earlier WUGONG / Chang'e product, ink included, now ends the first-purchase offer.
 assert.equal((await call('/api/member/coupons','GET',undefined,'member')).data.state,'ineligible');sql.exec("DELETE FROM member_orders WHERE order_number='INK-ONLY'; DELETE FROM orders WHERE order_number='INK-ONLY'");
 assert.equal((await call('/api/member/coupons','GET',undefined,'member')).data.state,'available');
 assert.equal((await call('/api/checkout/quote','POST',{items,country:'TW',phone:'0900000000'},'member')).data.firstGift.kind,'ink');
 assert.equal(await firstGiftQuote(env,{items:[{category:'pen',categoryIds:['mellowisle-pens','mellowisle'],price:2200,quantity:1}]},'customer','TW'),null);
 const changed={...settings[0],title:'春季首購',description:'限定墨水一瓶'};assert.equal((await call('/api/admin/first-purchase','POST',changed)).status,200);assert.equal((await call('/api/admin/first-purchase','POST',changed)).status,409);
 const staleOrder={items,customer:{name:'顧客',phone:'0900000000',address:'地址',country:'TW'},payment:'bank',expectedTotal:quote.data.total,expectedFirstGift:quote.data.firstGiftKey};
 assert.match((await call('/api/order','POST',staleOrder,'member',{'Idempotency-Key':'stale-first-gift-order'})).data.error,/首購贈品已變更/);
 const order={items,customer:{name:'顧客',phone:'0900000000',address:'地址',country:'TW'},payment:'bank',expectedTotal:quote.data.total};let created=await call('/api/order','POST',order,'member',{'Idempotency-Key':'first-gift-order-001'});assert.equal(created.status,200,JSON.stringify(created.data));const number=created.data.orderNumber;
 assert.match(sql.prepare('SELECT note FROM orders WHERE order_number=?').get(number).note,/限定墨水一瓶/);assert.equal((await call('/api/checkout/quote','POST',{items,country:'JP'},'member')).data.firstGift,null);
 assert.equal((await call('/api/member/coupons','GET',undefined,'member')).data.state,'reserved');
 assert.equal((await call('/api/checkout/quote','POST',{items,country:'JP'},'member')).data.firstGiftReason,'reserved');
 assert.equal((await call('/api/admin/order-management?order='+number)).data.gift.description,'首購贈品：限定墨水一瓶');
 assert.equal((await call('/api/admin/first-purchase','POST',{...changed,version:1,description:'另一瓶墨水'})).status,200);assert.equal(sql.prepare('SELECT description FROM first_purchase_gifts WHERE order_number=?').get(number).description,'限定墨水一瓶');
 sql.prepare("UPDATE checkout_reservations SET expires_at='2000-01-01' WHERE order_number=?").run(number);
 const retry=await call('/api/checkout/quote','POST',{items,country:'TW'},'member');assert.equal(retry.data.firstGift.description,'另一瓶墨水');
 assert.equal((await call('/api/member/coupons','GET',undefined,'member')).data.state,'available');
 // Two orders quoted before either writes must not both claim the gift.
 const a=await firstGiftQuote(env,retry.data,'customer','TW'),b=await firstGiftQuote(env,retry.data,'customer','JP');
 const create=number=>[env.DB.prepare("INSERT INTO orders(order_number,items,status) VALUES (?,'[]','pending')").bind(number),...firstGiftStatements(env,number==='RACE-A'?a:b,'customer',number,'+886900000000')];await env.DB.batch(create('RACE-A'));await assert.rejects(()=>env.DB.batch(create('RACE-B')));assert.equal(sql.prepare("SELECT count(*) n FROM orders WHERE order_number='RACE-B'").get().n,0);
 assert.equal(sql.prepare('SELECT count(*) n FROM first_purchase_claims WHERE member_id=?').get('customer').n,1);
 sql.exec("CREATE TRIGGER fail_first_audit BEFORE INSERT ON commerce_audit WHEN NEW.action='coupon.first-purchase' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END");assert.equal((await call('/api/admin/first-purchase','POST',{...changed,version:2,active:0})).status,500);assert.equal((await call('/api/admin/first-purchase')).data.settings[0].active,1);sql.close();
});
test('first-only gift codes stack with ordinary coupons and never reset eligibility on edit or code change',async()=>{
 const {sql,call}=setup(),first={code:'FIRSTINK',title:'首購墨水券',description:'限定墨水一瓶',kind:'ink',region:'TW',active:1,version:0};
 for(const role of ['','member'])assert.equal((await call('/api/admin/first-coupons','POST',first,role)).status,403);
 assert.equal((await call('/api/admin/first-coupons','POST',first,'admin',{Origin:'https://evil.test'})).status,403);
 assert.equal((await call('/api/admin/first-coupons','POST',{...first,region:'all'})).status,400);
 assert.equal((await call('/api/admin/first-coupons','POST',first)).status,200);
 assert.equal((await call('/api/admin/first-coupons','POST',{...first,code:'FIRSTBKS',kind:'other',region:'all',description:'筆記本一本'})).status,200);
 const ordinary={code:'SALE1000',kind:'fixed',amount:100,maximum:100,minimum:0,scope:'all',target:'',starts:'2020-01-01',ends:'2099-01-01',quota:100,active:1,version:0};assert.equal((await call('/api/admin/coupon','POST',ordinary)).status,200);
 assert.equal((await call('/api/admin/coupon','POST',{...ordinary,code:first.code})).status,400);assert.equal((await call('/api/admin/first-coupons','POST',{...first,code:ordinary.code})).status,400);
 const items=[{id:'product-fuji',nib:'WUGONG 筆尖',quantity:1}];const payload={items,country:'TW',coupon:'SALE1000',firstCoupon:'FIRSTINK'};
 let q=await call('/api/checkout/quote','POST',payload,'member');assert.equal(q.status,200,JSON.stringify(q.data));assert.equal(q.data.total,119900);assert.equal(q.data.firstGift.code,'FIRSTINK');
 assert.equal((await call('/api/checkout/quote','POST',{...payload,country:'JP'},'member')).status,400);assert.equal((await call('/api/checkout/quote','POST',{items,country:'TW',coupon:'FIRSTINK'},'member')).status,400);
 const order={items,customer:{name:'會員',phone:'0900000000',address:'地址',country:'TW'},coupon:'SALE1000',firstCoupon:'FIRSTINK',expectedTotal:q.data.total,payment:'bank'};const r=await call('/api/order','POST',order,'member',{'Idempotency-Key':'combined-coupons-001'});assert.equal(r.status,200,JSON.stringify(r.data));
 assert.equal(sql.prepare('SELECT count(*) n FROM first_purchase_gifts').get().n,1);assert.equal(sql.prepare('SELECT code FROM first_purchase_redemptions').get().code,'FIRSTINK');assert.equal(sql.prepare('SELECT code FROM promotion_claims').get().code,'SALE1000');assert.match(sql.prepare('SELECT note FROM orders WHERE order_number=?').get(r.data.orderNumber).note,/FIRSTINK/);
 sql.prepare("UPDATE orders SET status='paid' WHERE order_number=?").run(r.data.orderNumber);sql.prepare("UPDATE checkout_reservations SET state='sold' WHERE order_number=?").run(r.data.orderNumber);
 for(const firstCoupon of ['FIRSTINK','FIRSTBKS'])assert.equal((await call('/api/checkout/quote','POST',{items,country:'TW',firstCoupon},'member')).status,409);
 assert.equal((await call('/api/admin/first-coupons','POST',{...first,version:1,description:'更改贈品'})).status,200);assert.equal((await call('/api/checkout/quote','POST',{items,country:'TW',firstCoupon:'FIRSTINK'},'member')).status,409);assert.equal(sql.prepare('SELECT description FROM first_purchase_gifts').get().description,first.description);
 assert.equal((await call('/api/checkout/quote','POST',{items,country:'TW',coupon:'SALE1000'},'member')).status,409);assert.equal((await call('/api/admin/coupon','POST',{...ordinary,version:1,amount:80})).status,200);assert.equal((await call('/api/checkout/quote','POST',{items,country:'TW',coupon:'SALE1000'},'member')).status,409);
 assert.equal((await call('/api/admin/first-coupons')).data.coupons.find(c=>c.code==='FIRSTINK').used,1);sql.prepare("UPDATE orders SET status='cancelled' WHERE order_number=?").run(r.data.orderNumber);assert.equal((await call('/api/checkout/quote','POST',{items,country:'TW',firstCoupon:'FIRSTINK'},'member')).status,200);assert.equal(sql.prepare('SELECT count(*) n FROM first_purchase_redemptions').get().n,0);
 sql.exec("CREATE TRIGGER deny_first_code_audit BEFORE INSERT ON commerce_audit WHEN NEW.action='coupon.first-code' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END");assert.equal((await call('/api/admin/first-coupons','POST',{...first,version:2,active:0})).status,500);assert.equal(sql.prepare("SELECT active FROM first_purchase_codes WHERE code='FIRSTINK'").get().active,1);sql.close();
});

test('phone normalization equates international and local forms without conflating countries',()=>{
 for(const phone of ['0912-345-678','+886 912 345 678','00886 912345678','886912345678','+886 (0)912345678','０９１２３４５６７８'])assert.equal(giftPhone(phone,'TW'),'+886912345678');
 assert.equal(giftPhone('090-1234-5678','JP'),'+819012345678');assert.equal(giftPhone('+81 (0)90 1234 5678','TW'),'+819012345678');
 assert.equal(giftPhone('010-1234-5678','KR'),'+821012345678');assert.equal(giftPhone('(415) 555-0123','US'),'+14155550123');assert.equal(giftPhone('1-415-555-0123','US'),'+14155550123');
 assert.equal(giftPhone('9123 4567','SG'),'+6591234567');assert.equal(giftPhone('6591234567','SG'),'+6591234567');
 for(const invalid of ['test','000','+12abc345678','+123;45678','+1234567890123456'])assert.equal(giftPhone(invalid,'TW'),'');
});

test('first gifts are held until administrator completes, never touch gift stock, and cancellation restores member and phone',async()=>{
 const {sql,env,call}=setup(),items=[{id:'product-fuji',nib:'WUGONG 筆尖',quantity:1}],order={items,customer:{name:'顧客',phone:'0912345678',address:'地址',country:'TW'},payment:'bank',expectedTotal:120000};
 const before=sql.prepare('SELECT * FROM inventory ORDER BY sku').all();
 const created=await call('/api/order','POST',order,'member',{'Idempotency-Key':'gift-lifecycle-00001'});assert.equal(created.status,200,JSON.stringify(created.data));const number=created.data.orderNumber;
 assert.equal((await firstGiftForOrder(env,number)).state,'reserved');assert.match(sql.prepare('SELECT note FROM orders WHERE order_number=?').get(number).note,/如贈品送完/);
 for(const row of before){const after=sql.prepare('SELECT * FROM inventory WHERE sku=?').get(row.sku);assert.equal(after.available,row.available-(row.sku==='body-product-fuji'?1:0));assert.equal(after.sold,row.sold);}
 const otherMember='other-account';
 assert.equal(await firstGiftQuote(env,giftCart,otherMember,'TW','','+886 912 345 678'),null);
 assert.ok(await firstGiftQuote(env,giftCart,otherMember,'TW','','0912345679'));
 // Start bank transfer (without a report), then cancel through the authenticated admin route.
 assert.equal((await call('/api/payments/start','POST',{orderNumber:number},'member')).status,200);
 const cancel={orderNumber:number,expectedStatus:'pending',status:'cancelled'};
 assert.equal((await call('/api/admin/order/status','POST',cancel,'member')).status,403);
 assert.equal((await call('/api/admin/order/status','POST',cancel,'admin',{Origin:'https://evil.test'})).status,403);
 assert.equal((await call('/api/admin/order/status','POST',cancel)).status,200);
 assert.equal((await call('/api/admin/order/status','POST',cancel)).status,409);
 assert.deepEqual(sql.prepare('SELECT * FROM inventory ORDER BY sku').all(),before);
 assert.equal((await firstGiftForOrder(env,number)).state,'released');assert.equal(sql.prepare('SELECT count(*) n FROM first_purchase_claims').get().n,0);
 assert.ok(await firstGiftQuote(env,giftCart,'customer','TW','','0912345678'));
 assert.ok(await firstGiftQuote(env,giftCart,otherMember,'TW','','+886912345678'));
 const again=await call('/api/order','POST',order,'member',{'Idempotency-Key':'gift-lifecycle-00002'});assert.equal(again.status,200);const number2=again.data.orderNumber;
 assert.equal((await call('/api/payments/start','POST',{orderNumber:number2},'member')).status,200);
 const row=sql.prepare('SELECT * FROM orders WHERE order_number=?').get(number2);await settlePayment(env,row,'paypal','gift-test-transaction');
 assert.equal((await firstGiftForOrder(env,number2)).state,'reserved');
 assert.equal((await call('/api/admin/order/status','POST',{orderNumber:number2,expectedStatus:'test_paid',status:'shipped',factoryDate:'2026-01-01'})).status,200);
 assert.equal((await firstGiftForOrder(env,number2)).state,'reserved');
 sql.exec("CREATE TRIGGER gift_audit_failure BEFORE INSERT ON admin_audit BEGIN SELECT RAISE(ABORT,'audit failure'); END");
 const complete={orderNumber:number2,expectedStatus:'shipped',status:'completed'};
 assert.equal((await call('/api/admin/order/status','POST',complete)).status,500);assert.equal((await firstGiftForOrder(env,number2)).state,'reserved');sql.exec('DROP TRIGGER gift_audit_failure');
 assert.equal((await call('/api/admin/order/status','POST',complete)).status,200);assert.equal((await firstGiftForOrder(env,number2)).state,'received');
 assert.equal(await firstGiftQuote(env,giftCart,otherMember,'TW','','+886912345678'),null);
 // A completed order cancelled by a verified refund workflow must release eligibility even with a retained receipt.
 sql.prepare("UPDATE orders SET status='cancelled' WHERE order_number=?").run(number2);
 assert.ok(await firstGiftQuote(env,giftCart,'customer','TW','','+886912345678'));
 assert.equal(sql.prepare('SELECT count(*) n FROM payment_receipts').get().n,1);assert.equal(sql.prepare('SELECT count(*) n FROM first_purchase_gifts').get().n,2);
 sql.close();
});

test('different accounts quoted before either writes cannot reserve the same phone twice',async()=>{
 const {sql,env}=setup();await firstSchema(env);const gift=await firstGiftQuote(env,giftCart,'customer','TW','','0912345678');
 const statements=(number,member)=>[env.DB.prepare("INSERT INTO orders(order_number,status) VALUES (?,'pending')").bind(number),...firstGiftStatements(env,gift,member,number,'+886912345678')];
 await env.DB.batch(statements('PHONE-A','customer'));
 await assert.rejects(()=>env.DB.batch(statements('PHONE-B','other-account')));
 assert.equal(sql.prepare("SELECT count(*) n FROM orders WHERE order_number='PHONE-B'").get().n,0);
 assert.equal(sql.prepare('SELECT count(*) n FROM first_purchase_phones').get().n,1);
 sql.prepare("UPDATE orders SET status='cancelled' WHERE order_number='PHONE-A'").run();
 await env.DB.batch(statements('PHONE-C','other-account'));
 assert.equal(sql.prepare('SELECT count(*) n FROM first_purchase_claims').get().n,1);sql.close();
});

test('legacy phone history is indexed and safe cancellation cannot release uncertain or reported payments',async()=>{
 const {sql,env,call}=setup();await firstSchema(env);
 sql.exec("INSERT INTO orders(order_number,phone,status) VALUES ('LEGACY','0912-345-678','completed'); INSERT INTO member_orders VALUES ('LEGACY','customer','TW','legacy-gift-key'); INSERT INTO first_purchase_gifts VALUES ('LEGACY','首購','墨水','ink','TW')");
 assert.equal(await firstGiftQuote({DB:Object.create(env.DB)},giftCart,'new-account','TW','','+886912345678'),null);
 const first={code:'ONCE2027',title:'一次',description:'筆記本',kind:'other',region:'all',active:1,version:0};assert.equal((await call('/api/admin/first-coupons','POST',first)).status,200);
 const items=[{id:'product-fuji',nib:'WUGONG 筆尖',quantity:1}];const order={items,customer:{name:'顧客',phone:'0912345679',address:'地址',country:'TW'},payment:'bank',expectedTotal:120000};
 // Existing buyer still purchases normally, with no extra gift.
 const made=await call('/api/order','POST',order,'member',{'Idempotency-Key':'reported-no-cancel-01'});assert.equal(made.status,200);const number=made.data.orderNumber;
 assert.equal((await call('/api/payments/start','POST',{orderNumber:number},'member')).status,200);
 sql.prepare("UPDATE payment_attempts SET reported_at='2026-09-22' WHERE order_number=?").run(number);
 const before=sql.prepare('SELECT * FROM inventory ORDER BY sku').all();const cancel={orderNumber:number,expectedStatus:'pending',status:'cancelled'};
 assert.equal((await call('/api/admin/order/status','POST',cancel)).status,409);assert.deepEqual(sql.prepare('SELECT * FROM inventory ORDER BY sku').all(),before);
 sql.prepare('UPDATE payment_attempts SET reported_at=NULL WHERE order_number=?').run(number);sql.prepare("UPDATE orders SET payment='paypal' WHERE order_number=?").run(number);
 assert.equal((await call('/api/admin/order/status','POST',cancel)).status,409);assert.deepEqual(sql.prepare('SELECT * FROM inventory ORDER BY sku').all(),before);sql.close();
});

test('shipping settings require admin, confirmed fees, version checks and an atomic audit',async()=>{
 const {sql,call}=setup();
 const rows=(await call('/api/admin/shipping')).data.regions;assert.equal(rows.length,6);assert.equal(rows.find(r=>r.country==='US').fee,1600);
 assert.deepEqual((await call('/api/shipping','GET',undefined,'')).data.regions,[{country:'HK',fee:500},{country:'JP',fee:500},{country:'KR',fee:700},{country:'SG',fee:750},{country:'TW',fee:60,freeOver:3000},{country:'US',fee:1600}]);
 const jp={country:'JP',enabled:1,fee:800,note:'test only',version:2};
 for(const role of ['','member'])assert.equal((await call('/api/admin/shipping','POST',jp,role)).status,403);
 assert.equal((await call('/api/admin/shipping','POST',jp,'admin',{Origin:'https://evil.test'})).status,403);
 for(const invalid of [{fee:null},{fee:-1},{fee:1.5},{fee:'800'},{country:'XX'},{enabled:2}])assert.equal((await call('/api/admin/shipping','POST',{...jp,...invalid})).status,400);
 assert.equal((await call('/api/admin/shipping','POST',jp)).status,200);assert.equal((await call('/api/admin/shipping','POST',jp)).status,409);
 const publicRows=(await call('/api/shipping','GET',undefined,'')).data.regions;assert.ok(publicRows.some(r=>r.country==='JP'));assert.ok(publicRows.every(r=>!('note' in r)));
 sql.exec("CREATE TRIGGER fail_shipping_audit BEFORE INSERT ON commerce_audit WHEN NEW.action='shipping.update' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END");
 assert.equal((await call('/api/admin/shipping','POST',{...jp,fee:999,version:3})).status,500);assert.equal(sql.prepare("SELECT fee FROM shipping_regions WHERE country='JP'").get().fee,800);sql.close();
});
test('shipping fees are server calculated after discounts; disabled routes and stale quotes fail closed',async()=>{
 const {sql,env,call}=setup();env.PAYPAL_SANDBOX_CLIENT_ID='test';env.PAYPAL_SANDBOX_CLIENT_SECRET='test';
 await call('/api/admin/shipping');sql.exec("UPDATE shipping_regions SET enabled=0,fee=NULL,version=1 WHERE country='HK'");
 const items=[{id:'product-fuji',nib:'WUGONG 筆尖',quantity:1}],payload={items,country:'HK',phone:'+852 21234567'};
 let q=await call('/api/checkout/quote','POST',payload,'member');assert.equal(q.data.shippingReady,false);assert.equal(q.data.shippingFee,null);
 assert.equal((await call('/api/payments/methods?country=HK','GET',undefined,'member')).data.methods.paypal,false);
 const base={items,customer:{country:'HK',name:'顧客',phone:'+852 21234567',address:'地址'},payment:'paypal',expectedTotal:120000};
 assert.equal((await call('/api/order','POST',base,'member',{'Idempotency-Key':'shipping-disabled-0001'})).status,400);
 assert.equal((await call('/api/admin/shipping','POST',{country:'HK',enabled:1,fee:600,note:'test',version:1})).status,200);
 q=await call('/api/checkout/quote','POST',payload,'member');assert.equal(q.data.shippingFee,600);assert.equal(q.data.total,120600);
 assert.equal((await call('/api/payments/methods?country=HK','GET',undefined,'member')).data.methods.paypal,true);
 assert.equal((await call('/api/order','POST',{...base,shippingFee:0},'member',{'Idempotency-Key':'shipping-tamper-00001'})).status,409);
 const stale=q.data;
 assert.equal((await call('/api/admin/shipping','POST',{country:'HK',enabled:1,fee:700,note:'test',version:2})).status,200);
 await assert.rejects(()=>env.DB.batch([env.DB.prepare("INSERT INTO orders(order_number,status) VALUES ('STALE-SHIPPING','pending')"),...shippingStatements(env,stale,'STALE-SHIPPING')]));assert.equal(sql.prepare("SELECT count(*) n FROM orders WHERE order_number='STALE-SHIPPING'").get().n,0);
 sql.exec("INSERT INTO promotions(code,kind,amount,minimum,maximum,scope,target,starts,ends,quota,active) VALUES ('SHIP100','fixed',100,1,100,'all','','2020-01-01','2099-01-01',10,1)");
 q=await call('/api/checkout/quote','POST',{...payload,coupon:'SHIP100'},'member');assert.equal(q.data.subtotal,120000);assert.equal(q.data.discount,100);assert.equal(q.data.total,120600);assert.equal(q.data.shippingFee,700);
 const created=await call('/api/order','POST',{...base,coupon:'SHIP100',expectedTotal:q.data.total},'member',{'Idempotency-Key':'shipping-success-001'});assert.equal(created.status,200,JSON.stringify(created.data));
 const snap=sql.prepare('SELECT * FROM order_shipping WHERE order_number=?').get(created.data.orderNumber);assert.equal(snap.fee,700);
 await call('/api/admin/shipping','POST',{country:'HK',enabled:0,fee:900,note:'test',version:3});assert.equal(sql.prepare('SELECT fee FROM order_shipping WHERE order_number=?').get(created.data.orderNumber).fee,700);
 assert.equal((await call('/api/payments/methods?country=FR','GET',undefined,'member')).data.methods.paypal,false);
 await assert.rejects(()=>shippingQuote(env,{items:[{category:'ink'}],total:100},'HK'),/墨水/);
 sql.close();
});

test('owner confirmed rates apply once and preserve later administrator changes',async()=>{
 const {sql,call}=setup();const items=[{id:'product-fuji',nib:'WUGONG 筆尖',quantity:1}];
 for(const [country,fee]of [['JP',500],['KR',700],['SG',750],['HK',500],['US',1600]]){
  const q=await call('/api/checkout/quote','POST',{items,country},'member');assert.equal(q.status,200);assert.equal(q.data.shippingFee,fee);assert.equal(q.data.total,120000+fee);assert.equal(q.data.shippingReady,true);assert.notEqual(q.data.firstGift?.kind,'ink');
 }
 assert.equal(sql.prepare("SELECT count(*) n FROM commerce_audit WHERE actor='owner-confirmed-deployment'").get().n,6);
 assert.equal((await call('/api/admin/shipping','POST',{country:'US',fee:1900,enabled:0,note:'later setting',version:2})).status,200);
 await call('/api/shipping','GET',undefined,'');const row=sql.prepare("SELECT * FROM shipping_regions WHERE country='US'").get();assert.equal(row.fee,1900);assert.equal(row.enabled,0);assert.equal(row.version,3);
 assert.equal(sql.prepare("SELECT count(*) n FROM commerce_audit WHERE actor='owner-confirmed-deployment'").get().n,6);sql.close();
});

test('Taiwan shipping threshold uses discounted merchandise only and snapshots free shipping',async()=>{
 const {sql,call}=setup(),items=[{id:'product-fuji',nib:'WUGONG 筆尖',quantity:1}];
 for(const [price,fee,total]of [[2999,60,3059],[3000,0,3000],[3001,0,3001]]){
  sql.prepare("UPDATE products SET price=? WHERE sku='product-fuji'").run(price);
  const q=await call('/api/checkout/quote','POST',{items,country:'TW'},'member');assert.equal(q.status,200);assert.equal(q.data.shippingFee,fee);assert.equal(q.data.total,total);
 }
 sql.prepare("UPDATE products SET price=3000 WHERE sku='product-fuji'").run();
 const created=await call('/api/order','POST',{items,customer:{country:'TW',name:'顧客',phone:'0912345678',address:'地址'},payment:'bank',expectedTotal:3000},'member',{'Idempotency-Key':'tw-free-shipping-001'});assert.equal(created.status,200,JSON.stringify(created.data));assert.equal(sql.prepare('SELECT fee FROM order_shipping WHERE order_number=?').get(created.data.orderNumber).fee,0);
 sql.exec("INSERT INTO promotions(code,kind,amount,minimum,maximum,scope,target,starts,ends,quota,active) VALUES ('TW100','fixed',100,1,100,'all','','2020-01-01','2099-01-01',10,1)");
 const discounted=await call('/api/checkout/quote','POST',{items,country:'TW',coupon:'TW100'},'member');assert.equal(discounted.data.subtotal,3000);assert.equal(discounted.data.shippingFee,60);assert.equal(discounted.data.total,2960);
 const foreign=await call('/api/checkout/quote','POST',{items,country:'JP'},'member');assert.equal(foreign.data.shippingFee,500);assert.equal(foreign.data.total,3500);
 const stale=await call('/api/order','POST',{items,customer:{country:'TW',name:'顧客',phone:'0912345678',address:'地址'},payment:'bank',coupon:'TW100',expectedTotal:2900},'member',{'Idempotency-Key':'tw-free-tampered-001'});assert.equal(stale.status,409);sql.close();
});

test('English product fields preserve canonical checkout specs and invalidate stale copy',async()=>{
 const {sql,env,call}=setup();
 const p=(await call('/api/admin/products?q=product-fuji')).data.products.find(p=>p.sku==='product-fuji');
 const english={name:'Mount Fuji',variant:'WUGONG nib',description:'A lacquer pen with 925 silver engraving.'};
 assert.equal((await call('/api/admin/product','POST',{...p,english},'member')).status,403);
 assert.equal((await call('/api/admin/product','POST',{...p,english})).status,200);
 let shown=(await call('/api/catalog?sku=product-fuji','GET',undefined,'')).data.products[0];
 assert.deepEqual(shown.english,english);assert.equal(shown.variant,p.variant);assert.equal(shown.price,p.price);
 assert.equal((await catalogQuote(env,[{id:p.sku,nib:p.variant,quantity:1}])).total,p.price);
 await assert.rejects(()=>catalogQuote(env,[{id:p.sku,nib:english.variant,quantity:1}]));
 assert.equal((await call('/api/catalog?q=Mount%20Fuji','GET',undefined,'')).data.products.length,1);
 assert.equal((await call('/api/catalog?q=Huangshan','GET',undefined,'')).data.products.length,1);
 assert.equal((await call('/api/admin/product','POST',{...p,english:{...english,name:'Stale'}})).status,409);
 assert.equal((await call('/api/admin/product','POST',{...p,version:p.version+1,description:'新介紹',english:undefined})).status,200);
 shown=(await call('/api/catalog?sku=product-fuji','GET',undefined,'')).data.products[0];
 assert.equal(shown.english.description,'');assert.equal(shown.english.name,'Mount Fuji');
 assert.equal((await call('/api/admin/product','POST',{...p,version:p.version+2,english:{name:'x'.repeat(201)}})).status,400);
 assert.equal(sql.prepare('SELECT version FROM products WHERE sku=?').get(p.sku).version,p.version+2);
 sql.close();
});


test('nib guide publication is admin-only, versioned, reversible and audited',async()=>{
 const {sql,call}=setup();const {blankGuide}=await import('./nib-guide-model.js');const p=blankGuide();p.zh.name='單尖';p.zh.features='特色待確認 <script>text only</script>';p.zh.writing='依實際使用說明';p.en.name='Single nib';
 assert.deepEqual((await call('/api/nib-guides','GET',undefined,'')).data.entries,[]);
 assert.equal((await call('/api/admin/nib-guides','POST',p,'member')).status,403);
 assert.equal((await call('/api/admin/nib-guides','POST',p,'admin',{Origin:'https://other.test'})).status,403);
 let saved=(await call('/api/admin/nib-guides','POST',p)).data.entry;assert.equal(saved.version,1);
 assert.equal((await call('/api/nib-guides','GET',undefined,'')).data.entries.length,0);
 saved=(await call('/api/admin/nib-guides','POST',{...saved,status:'published'})).data.entry;
 const shown=(await call('/api/nib-guides','GET',undefined,'')).data.entries[0];assert.equal(shown.zh.features,p.zh.features);assert.equal(shown.en.name,'Single nib');assert.equal(shown.version,undefined);
 assert.equal((await call('/api/admin/nib-guides','POST',{...saved,version:1,zh:{...p.zh,name:'stale'}})).status,409);
 assert.equal((await call('/api/admin/nib-guides','POST',{...saved,status:'archived'})).status,200);
 assert.equal((await call('/api/nib-guides','GET',undefined,'')).data.entries.length,0);
 assert.equal(sql.prepare("SELECT count(*) n FROM commerce_audit WHERE action LIKE 'guide.%'").get().n,3);
 const archived=(await call('/api/admin/nib-guides')).data.entries[0];assert.equal((await call('/api/admin/nib-guides','POST',{...archived,status:'published'})).status,200);sql.close();
});
test('nib guide validates fields, photos, pagination and transactional audit',async()=>{
 const {sql,call}=setup();const {blankGuide}=await import('./nib-guide-model.js');const p=blankGuide();p.zh.name='試寫';
 for(const bad of [{...p,status:'published'},{...p,position:-1},{...p,photos:[{src:'https://evil.test/x.jpg',zh:'',en:''}]},{...p,photos:[{src:'/media/'+'0'.repeat(64),zh:'',en:''}]},{...p,en:{...p.en,features:'x'.repeat(801)}},{...p,zh:null},{...p,version:1}])assert.equal((await call('/api/admin/nib-guides','POST',bad)).status,400);
 assert.equal((await call('/api/nib-guides?page=-1','GET',undefined,'')).status,400);
 p.zh.features='說明';p.status='published';p.photos=[{src:'/28731.jpg',zh:'同樣紙墨試寫',en:'Writing sample'}];
 const saved=(await call('/api/admin/nib-guides','POST',p)).data.entry;assert.equal(saved.photos[0].en,'Writing sample');
 sql.exec("CREATE TRIGGER guide_audit_failure BEFORE INSERT ON commerce_audit WHEN NEW.action='guide.update' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END");
 assert.equal((await call('/api/admin/nib-guides','POST',{...saved,status:'archived'})).status,500);
 assert.equal((await call('/api/nib-guides','GET',undefined,'')).data.entries.length,1);sql.close();
});


test('brand setup is authorized and idempotent; admin brand filter precedes pagination',async()=>{
 const {sql,call}=setup();
 assert.equal((await call('/api/admin/brand-setup','POST',{},'member')).status,403);
 assert.equal((await call('/api/admin/brand-setup','POST',{})).status,200);
 assert.equal((await call('/api/admin/brand-setup','POST',{})).status,200);
 const cats=(await call('/api/categories','GET',undefined,'')).data.categories;
 assert.equal(cats.filter(c=>c.id==='mellowisle'||c.parent==='mellowisle').length,3);
 const base={name:'品牌測試筆',variant:'單尖',category:'pen',price:500,active:1,images:[],version:0};
 for(const [sku,category_id] of [['brand-w','wugong-traditional'],['brand-c','change-notebooks'],['brand-m','mellowisle-pens'],['brand-m2','mellowisle-collaborations'],['brand-u','']]){const p={...base,sku,family:sku,category_id};assert.equal((await call('/api/admin/product','POST',p)).status,200);}
 for(const [brand,expected] of [['wugong',['brand-w']],['change',['brand-c']],['mellowisle',['brand-m','brand-m2']],['unclassified',['brand-u']]]){const r=await call('/api/admin/products?'+new URLSearchParams({q:'品牌測試筆',brand}));assert.equal(r.status,200);assert.deepEqual(r.data.products.map(p=>p.sku).sort(),expected);}
 assert.equal((await call('/api/catalog?category=mellowisle-pens','GET',undefined,'')).data.products[0].sku,'brand-m');
 assert.equal((await call('/api/catalog?category=mellowisle-collaborations','GET',undefined,'')).data.products[0].sku,'brand-m2');
 assert.equal((await call('/api/admin/products?brand=mellowisle','GET',undefined,'member')).status,403);sql.close();
});

test('brands and artisans support independent illustrated posts without leaking into the journal',async()=>{
 const {sql,call}=setup();
 const base={id:'',version:0,status:'published',title:'職人測試',summary:'品牌介紹',date:'2026-12-23',cover:'/28731.jpg',source:'',blocks:[{type:'text',text:'職人圖文'},{type:'image',src:'/964161_0.jpg',caption:'作品照片'}]};
 assert.equal((await call('/api/admin/content-entry','POST',{...base,kind:'artisan'},'member')).status,403);
 const journal=(await call('/api/admin/content-entry','POST',{...base,kind:'blog'})).data.entry;
 for(const kind of Object.keys(brandKinds)){
  assert.equal(contentPath(kind),'/brands?kind='+kind);
  const draft=(await call('/api/admin/content-entry','POST',{...base,kind,status:'draft'})).data.entry;
  assert.equal((await call('/api/content?kind='+kind,'GET',undefined,'')).data.entries.length,0);
  assert.equal((await call('/api/content-entry?id='+draft.id,'GET',undefined,'')).status,404);
  const published=(await call('/api/admin/content-entry','POST',{...draft,status:'published'})).data.entry;
  assert.equal((await call('/api/content?kind='+kind,'GET',undefined,'')).data.entries[0].id,published.id);
  assert.deepEqual((await call('/api/content-entry?id='+draft.id,'GET',undefined,'')).data.entry.blocks,base.blocks);
  assert.equal((await call('/api/admin/content?kind='+kind)).data.entries.length,1);
  assert.equal((await call('/api/admin/content-entry','POST',{...published,status:'archived'})).status,200);
  assert.equal((await call('/api/content?kind='+kind,'GET',undefined,'')).data.entries.length,0);
  assert.equal((await call('/api/admin/content-entry','POST',{...base,kind})).status,200);
 }
 assert.deepEqual((await call('/api/content','GET',undefined,'')).data.entries.map(e=>e.id),[journal.id]);
 assert.deepEqual((await call('/api/admin/content')).data.entries.map(e=>e.id),[journal.id]);
 assert.equal(Object.keys(brandKinds).length,4);
 assert.match(readFileSync(new URL('./brands.html',import.meta.url),'utf8'),/data-content-page="brands"/);
 assert.ok(readFileSync(new URL('./index.html',import.meta.url),'utf8').includes('href="/brands.html">品牌與職人'));
 sql.close();
});
test('guest custom inquiries are durably queued to owner only, admin inbox protected, and validation rejects abuse',async()=>{
 const {sql,call}=setup();
 const d={brand:'wugong',name:'Inquiry Test',email:'visitor@example.test',country:'Japan',company:'',quantity:'1',details:'Custom nib please',consent:true,website:'',key:crypto.randomUUID()};
 assert.equal((await call('/api/inquiries','POST',d,'',{Origin:'https://evil.test'})).status,403);
 assert.equal((await call('/api/inquiries','POST',{...d,consent:false},'',{'CF-Connecting-IP':'1'})).status,400);
 assert.equal((await call('/api/inquiries','POST',{...d,website:'spam'},'',{'CF-Connecting-IP':'1'})).status,400);
 assert.equal((await call('/api/inquiries','POST',{...d,email:'not-email'},'',{'CF-Connecting-IP':'1'})).status,400);
 assert.equal((await call('/api/inquiries','POST',d,'',{'CF-Connecting-IP':'2'})).status,200);
 assert.equal((await call('/api/inquiries','POST',d,'',{'CF-Connecting-IP':'2'})).status,200);
 assert.equal((await call('/api/inquiries','POST',{...d,details:'different'},'',{'CF-Connecting-IP':'2'})).status,409);
 assert.equal((await call('/api/inquiries','POST',{...d,brand:'change',key:crypto.randomUUID(),company:'Test company',quantity:'100'},'',{'CF-Connecting-IP':'2'})).status,200);
 assert.equal((await call('/api/admin/inquiries','GET',undefined,'')).status,403);
 const inbox=(await call('/api/admin/inquiries')).data.inquiries;
 assert.equal(inbox.length,2);assert.ok(inbox.some(x=>x.subject.includes('Corporate Gifts')));assert.ok(inbox.every(x=>x.state==='queued'&&x.email===d.email));
 const rows=sql.prepare("SELECT payload FROM order_notifications WHERE id LIKE 'inquiry/%'").all();
 assert.equal(rows.length,2);assert.ok(rows.every(x=>JSON.parse(x.payload).to[0]==='wugong.pen@gmail.com'&&JSON.parse(x.payload).reply_to===d.email));
 assert.equal(sql.prepare('SELECT count(*) AS n FROM orders').get().n,0);
 sql.close();
});
test('physical card verification, best monetary discount, gift compatibility, brand exclusions and issue-on-shipment',async()=>{
 const {sql,env,call}=setup();const {memberCardQuote,memberCardShipment,memberCardOrderStatements}=await import('./modules.js');
 const items=[{price:6000,quantity:1,category:'pen',categoryIds:['wugong-traditional','wugong']},{price:1000,quantity:1,category:'ink',categoryIds:['wugong-ink','wugong']},{price:2000,quantity:1,category:'craft',categoryIds:['change-notebooks','change']},{price:9000,quantity:1,category:'pen',categoryIds:['mellowisle-pens','mellowisle']}];
 const quote=async(couponDiscount=0,coupon=null,list=items,id='customer')=>memberCardQuote(env,{items:list,total:list.reduce((n,i)=>n+i.price*i.quantity,0)-couponDiscount,discount:couponDiscount,coupon},id);
 assert.equal((await quote()).memberCard.qualifyingAmount,9000);
 assert.equal((await quote(0,null,[items[3]])).memberCard.qualifies,false);
 assert.equal((await quote()).memberCardDiscount,0);
 assert.equal((await call('/api/member/physical-card','POST',{cardNumber:'WG-0001'},'member')).status,200);
 assert.equal((await call('/api/member/physical-card','GET',undefined,'member')).data.card.state,'pending');
 assert.equal((await quote()).memberCardDiscount,0);
 assert.equal((await call('/api/admin/physical-card','POST',{memberId:'customer',cardNumber:'WG-0001'},'member')).status,403);
 assert.equal((await call('/api/admin/physical-card','POST',{memberId:'customer',cardNumber:'WG-0001'})).status,200);
 assert.equal((await quote()).memberCardDiscount,600);
 assert.equal((await quote()).total,17400);
 assert.equal((await quote(400,{scope:'all'})).memberCardDiscount,0);assert.equal((await quote(400,{scope:'all'})).discount,400);
 assert.equal((await quote(1000,{scope:'all'})).memberCardDiscount,0);
 assert.equal((await quote(1000,{scope:'all'})).total,17000);
 assert.equal((await quote(0,{kind:'gift',scope:'all'})).memberCardDiscount,0);assert.equal((await quote(0,null,items.map(i=>({...i,originalPrice:i.price+1})))).memberCardDiscount,0);
 const q=await quote(0,null,[items[0]],'owner');
 assert.equal(q.memberCard.qualifies,true);assert.equal(q.memberCardDiscount,0);
 assert.equal((await quote(1,{scope:'all'},[items[0]],'owner')).memberCard.qualifies,false);
 sql.prepare("INSERT INTO orders(order_number,status) VALUES ('CARD-ORDER','paid')").run();
 await env.DB.batch(memberCardOrderStatements(env,q,'owner','CARD-ORDER'));
 await assert.rejects(()=>memberCardShipment(env,'CARD-ORDER'),/請先登錄/);
 assert.equal((await call('/api/admin/physical-card','POST',{memberId:'owner',orderNumber:'CARD-ORDER',cardNumber:'WG-0001'})).status,409);
 assert.equal((await call('/api/admin/physical-card','POST',{memberId:'owner',orderNumber:'CARD-ORDER',cardNumber:'WG-0002'})).status,200);
 assert.equal((await quote(0,null,[items[0]],'owner')).memberCardDiscount,0);
 const issue=await memberCardShipment(env,'CARD-ORDER');
 await env.DB.batch([env.DB.prepare("UPDATE orders SET status='shipped' WHERE order_number='CARD-ORDER'"),...issue]);
 assert.equal((await quote(0,null,[items[0]],'owner')).memberCardDiscount,300);
 sql.close();
});
test('qualifying checkout snapshot enforces card registration at real paid shipment and unlocks later quote',async()=>{
 const {sql,call}=setup();sql.prepare("INSERT OR REPLACE INTO product_categories(sku,category_id) VALUES ('product-fuji','wugong-traditional')").run();
 const items=[{id:'product-fuji',nib:'WUGONG 筆尖',quantity:1}];
 const quoted=await call('/api/checkout/quote','POST',{items,country:'TW',phone:'0912345678'},'member');assert.equal(quoted.status,200,JSON.stringify(quoted.data));assert.equal(quoted.data.memberCard.qualifies,true);assert.equal(quoted.data.memberCardDiscount,0);
 const order=await call('/api/order','POST',{customer:{name:'Test',country:'TW',address:'Test',phone:'0912345678'},items,payment:'bank',expectedTotal:quoted.data.total},'member',{'Idempotency-Key':'physical-card-checkout-01'});assert.equal(order.status,200,JSON.stringify(order.data));
 const number=order.data.orderNumber;sql.prepare("UPDATE orders SET status='paid' WHERE order_number=?").run(number);
 const advance={orderNumber:number,expectedStatus:'paid',status:'shipped',factoryDate:'2026-01-01'};
 assert.equal((await call('/api/admin/order/status','POST',advance)).status,409);
 assert.equal((await call('/api/admin/physical-card','POST',{memberId:'customer',orderNumber:number,cardNumber:'WG-006000'})).status,200);
 assert.equal((await call('/api/member/physical-card','GET',undefined,'member')).data.card.state,'prepared');
 assert.equal((await call('/api/admin/order/status','POST',advance)).status,200);
 assert.equal((await call('/api/member/physical-card','GET',undefined,'member')).data.card.state,'active');
 const next=await call('/api/checkout/quote','POST',{items,country:'TW',phone:'0912345678'},'member');assert.equal(next.status,200,JSON.stringify(next.data));assert.equal(next.data.memberCardDiscount,Math.floor(next.data.subtotal*.05));assert.equal(next.data.memberCard.qualifies,false);
 sql.close();
});

test('checkout coupon menu lists only what this member can still redeem',async()=>{
 const {sql,call}=setup(),menu=async()=>(await call('/api/checkout/coupons','GET',undefined,'member')).data.coupons;
 assert.equal((await call('/api/checkout/coupons','GET',undefined,'')).status,401);
 sql.exec("UPDATE members SET birthday=''");assert.deepEqual(await menu(),[]);
 const month=new Date(Date.now()+8*3600000).toISOString().slice(5,7);sql.exec("INSERT OR REPLACE INTO product_categories VALUES ('product-fuji','wugong-traditional')");sql.prepare('UPDATE members SET birthday=?').run('1990-'+month+'-01');
 const birthday=await menu();assert.equal(birthday.length,1);assert.equal(birthday[0].birthday,true);
 const base={code:'SALE1000',kind:'fixed',amount:100,maximum:100,minimum:0,scope:'all',target:'',starts:'2020-01-01',ends:'2099-01-01',quota:1,active:1,version:0};
 for(const c of [base,{...base,code:'OFF20270',active:0},{...base,code:'OLD20270',ends:'2021-01-01'},{...base,code:'SOON2027',starts:'2098-01-01'}])assert.equal((await call('/api/admin/coupon','POST',c)).status,200);
 assert.deepEqual((await menu()).map(c=>c.code),[birthday[0].code,'SALE1000']);
 const items=[{id:'product-fuji',nib:'WUGONG 筆尖',quantity:1}];
 for(const {code} of await menu())assert.equal((await call('/api/checkout/quote','POST',{items,country:'TW',coupon:code},'member')).data.coupon,code);
 sql.exec("INSERT INTO orders(order_number,status) VALUES ('other-order','paid')");sql.prepare('INSERT INTO promotion_claims VALUES (?,?,?,?)').run('SALE1000','owner','other-order',100);
 assert.deepEqual((await menu()).map(c=>c.code),[birthday[0].code]);sql.close();
});

test('coupons can be limited to one, two or all three brands',async()=>{
 const {sql,env,call}=setup();assert.equal((await call('/api/admin/brand-setup','POST',{})).status,200);
 const cart={};for(const [brand,category_id] of [['wugong','wugong-ink'],['change','change-ink'],['mellowisle','mellowisle-pens']]){
  const sku='brand-'+brand;if(brand==='mellowisle')sql.exec("INSERT OR IGNORE INTO nib_types VALUES ('藍色',1)");
  assert.equal((await call('/api/admin/product','POST',{sku,family:sku,name:sku,variant:'藍色',category:'ink',category_id,price:1000,active:1,images:[],version:0})).status,200);cart[brand]={id:sku,nib:'藍色',quantity:1};}
 const base={kind:'percent',amount:10,minimum:0,maximum:100000,scope:'brand',starts:'2020-01-01',ends:'2099-01-01',quota:10,active:1,version:0};
 for(const [code,brands] of [['ONE20270',['mellowisle']],['TWO20270',['wugong','change']],['THREE270',['wugong','change','mellowisle']]])assert.equal((await call('/api/admin/coupon','POST',{...base,code,brands})).status,200);
 for(const brands of [undefined,[],['missing'],['wugong','wugong-ink']])assert.equal((await call('/api/admin/coupon','POST',{...base,code:'BAD20270',brands})).status,400);
 assert.equal((await call('/api/admin/coupon','POST',{...base,code:'BAD20270',scope:'category',target:'brands:missing'})).status,400);
 const all=Object.values(cart),discount=async(code,items)=>(await discountQuote(env,await catalogQuote(env,items),code,'customer')).discount;
 assert.equal(await discount('ONE20270',all),100);assert.equal(await discount('TWO20270',all),200);assert.equal(await discount('THREE270',all),300);
 await assert.rejects(discount('TWO20270',[cart.mellowisle]),/僅限以下品牌/);await assert.rejects(discount('ONE20270',[cart.wugong,cart.change]),/旅鼠宅工坊/);
 const saved=(await call('/api/admin/coupons')).data.coupons;assert.deepEqual(saved.find(c=>c.code==='TWO20270').brands,['wugong','change']);
 assert.equal((await call('/api/admin/coupon','POST',{...base,code:'TWO20270',brands:['mellowisle'],version:1})).status,200);assert.equal(await discount('TWO20270',all),100);
 const menu=(await call('/api/checkout/coupons','GET',undefined,'member')).data.coupons;assert.equal(menu.find(c=>c.code==='THREE270').brands.length,3);assert.ok(!('target' in menu[0]));sql.close();
});

test('main photo slideshow keeps the first photo and publishes the others only within their dates',async()=>{
 const {publicHomepage,slideActive,validateLink}=await import('./homepage-config.js');const {call,sql}=setup();
 const slide=o=>({src:'/28731.jpg',position:'center',fit:'cover',text:false,link:'',caption:'',starts:'2026-12-01',ends:'2026-12-31',...o});
 // Taiwan midnight is 16:00 UTC on the previous day; the last day is included.
 for(const [iso,active] of [['2026-11-30T15:59:59Z',false],['2026-11-30T16:00:00Z',true],['2026-12-31T15:59:59Z',true],['2026-12-31T16:00:00Z',false]])assert.equal(slideActive(slide(),Date.parse(iso)),active,iso);
 assert.equal(validateLink('https://wugong-pen.com/article.html?id=1'),'/article.html?id=1');assert.equal(validateLink('//evil.test/x').startsWith('/evil.test'),true);assert.equal(validateLink('https://www.facebook.com/events/1'),'https://www.facebook.com/events/1');
 for(const link of ['javascript:alert(1)','http://plain.test/','data:text/html,x'])assert.throws(()=>validateLink(link));
 const config={...defaults(),imageLink:'/shop.html',slides:[slide({starts:'2020-01-01',ends:'2099-12-31',link:'/content.html?kind=events'}),slide({starts:'2020-01-01',ends:'2020-01-02'}),slide({starts:'2098-01-01',ends:'2099-01-01'})]};
 const save=(c,version=0)=>call('/api/admin/homepage','POST',{config:c,version});
 for(const slides of [[slide({starts:''})],[slide({ends:'2026-11-01'})],[slide({ends:'2026-02-30'})],[slide({src:''})],[slide({link:'javascript:alert(1)'})],Array(6).fill(slide())])assert.equal((await save({...config,slides})).status,400);
 assert.equal((await save({...config,slideInterval:1})).status,400);assert.equal((await save({...config,slides:[slide({src:'/media/'+'0'.repeat(64)})]})).status,400);
 assert.equal((await save(config)).status,200);
 const open=(await call('/api/homepage','GET',undefined,'')).data.config;assert.equal(open.slides.length,1);assert.equal(open.image,config.image);assert.equal(open.slides[0].link,'/content.html?kind=events');
 assert.equal((await call('/api/admin/homepage','GET')).data.config.slides.length,3);
 assert.deepEqual(publicHomepage({config:{},version:1}).config.slides,[]);
 // Phone photos are optional, saved with their slide and must be this site's own uploads.
 assert.equal(open.slides[0].mobile,'');assert.equal(open.imageMobile,'');
 for(const src of ['https://evil.test/a.jpg','/media/'+'0'.repeat(64)]){assert.equal((await save({...config,imageMobile:src},1)).status,400);assert.equal((await save({...config,slides:[slide({mobile:src})]},1)).status,400);}
 assert.equal((await save({...config,imageMobile:'/28731.jpg',slides:[slide({starts:'2020-01-01',ends:'2099-12-31',mobile:'/964161_0.jpg'})]},1)).status,200);
 const phone=(await call('/api/homepage','GET',undefined,'')).data.config;assert.equal(phone.imageMobile,'/28731.jpg');assert.equal(phone.slides[0].mobile,'/964161_0.jpg');sql.close();
});

test('a listing deadline takes every variant off sale on time and can be lifted',async()=>{
 const {sql,env,call}=setup(),future=new Date(Date.now()+3600000).toISOString(),past=new Date(Date.now()-1000).toISOString();sql.exec("INSERT OR IGNORE INTO nib_types VALUES ('A',1),('B',1)");
 const base={family:'timed',name:'限時商品',category:'ink',price:500,active:1,images:[],version:0},shown=async()=>(await call('/api/catalog?family=timed')).data.products.length,quote=sku=>catalogQuote(env,[{id:sku,nib:sku==='timed-a'?'A':'B',quantity:1}]);
 for(const [sku,variant] of [['timed-a','A'],['timed-b','B']])assert.equal((await call('/api/admin/product','POST',{...base,sku,variant})).status,200);
 assert.equal(await shown(),2);const row=async sku=>(await call('/api/admin/products?q='+sku)).data.products[0];assert.equal((await row('timed-a')).ends_at,'');
 assert.equal((await call('/api/admin/product','POST',{...base,sku:'timed-a',variant:'A',version:1,ends_at:past})).status,400);assert.equal((await call('/api/admin/product','POST',{...base,sku:'timed-a',variant:'A',version:1,ends_at:'soon'})).status,400);
 assert.equal((await call('/api/admin/product','POST',{...base,sku:'timed-a',variant:'A',version:1,ends_at:future})).status,200);assert.equal(await shown(),2);assert.equal((await row('timed-b')).ends_at,future);
 const quoted=(await quote('timed-b')).items;sql.prepare('UPDATE product_listing SET ends_at=?').run(past);
 assert.equal(await shown(),0);await assert.rejects(quote('timed-b'),/已下架/);await assert.rejects(env.DB.batch(catalogGuards(env,quoted)));assert.equal((await row('timed-b')).ended,true);
 // Editing an expired product keeps its deadline; leaving the field out changes nothing.
 assert.equal((await call('/api/admin/product','POST',{...base,sku:'timed-a',variant:'A',version:2,ends_at:past})).status,200);assert.equal((await call('/api/admin/product','POST',{...base,sku:'timed-a',variant:'A',version:3})).status,200);assert.equal(await shown(),0);
 assert.equal((await call('/api/admin/product','POST',{...base,sku:'timed-a',variant:'A',version:4,ends_at:''})).status,200);assert.equal(await shown(),2);assert.equal((await quote('timed-b')).total,500);sql.close();
});

test('a start time keeps every variant hidden until it arrives',async()=>{
 const {sql,env,call}=setup(),at=ms=>new Date(Date.now()+ms).toISOString(),soon=at(3600000),later=at(7200000);sql.exec("INSERT OR IGNORE INTO nib_types VALUES ('A',1),('B',1)");
 const base={family:'preset',name:'預定商品',category:'ink',price:500,active:1,images:[],version:0},save=(sku,variant,version,times)=>call('/api/admin/product','POST',{...base,sku,variant,version,...times}),shown=async()=>(await call('/api/catalog?family=preset')).data.products.length,quote=()=>catalogQuote(env,[{id:'preset-b',nib:'B',quantity:1}]),row=async()=>(await call('/api/admin/products?q=preset-b')).data.products[0];
 assert.equal((await save('preset-a','A',0,{starts_at:at(-1000)})).status,400);assert.equal((await save('preset-a','A',0,{starts_at:'soon'})).status,400);assert.equal((await save('preset-a','A',0,{starts_at:later,ends_at:soon})).status,400);
 assert.equal((await save('preset-a','A',0,{starts_at:soon,ends_at:later})).status,200);assert.equal((await save('preset-b','B',0)).status,200);
 assert.equal(await shown(),0);await assert.rejects(quote(),/已下架/);let p=await row();assert.equal(p.starts_at,soon);assert.equal(p.ends_at,later);assert.equal(p.ended,false);
 sql.prepare('UPDATE product_opening SET starts_at=?').run(at(-1000));assert.equal(await shown(),2);assert.equal((await quote()).total,500);assert.equal((await row()).starts_at,'');
 const quoted=(await quote()).items;sql.prepare('UPDATE product_opening SET starts_at=?').run(soon);await assert.rejects(env.DB.batch(catalogGuards(env,quoted)));
 assert.equal((await save('preset-a','A',1,{starts_at:''})).status,200);assert.equal(await shown(),2);assert.equal((await row()).ends_at,later);sql.close();
});

function offerShop(){
 const shop=setup(),{sql,call}=shop;
 sql.exec("INSERT OR IGNORE INTO categories(id,name,parent,kind) VALUES ('mellowisle','旅鼠宅工坊',NULL,NULL),('mellowisle-pens','精選鋼筆','mellowisle','pen')");
 sql.exec("UPDATE product_categories SET category_id='mellowisle-pens' WHERE sku='product-egypt'; UPDATE product_categories SET category_id='change-notebooks' WHERE sku='product-huangshan'");
 const price=(sku,n)=>sql.prepare('UPDATE products SET price=? WHERE sku=?').run(n,sku);price('product-fuji',300);price('product-huangshan',200);price('product-egypt',100);
 const item=sku=>({id:sku,nib:sql.prepare('SELECT variant FROM products WHERE sku=?').get(sku).variant,quantity:1});
 const [w,c,m]=['product-fuji','product-huangshan','product-egypt'].map(item);
 const quote=async(items,country='TW',extra={})=>{const r=await call('/api/checkout/quote','POST',{items,country,phone:country==='TW'?'0912345678':'+819012345678',...extra},'member');assert.equal(r.status,200,JSON.stringify(r.data));return r.data;};
 let n=0;const order=async(items,country='TW',extra={})=>{const q=await quote(items,country,extra);return call('/api/order','POST',{items,customer:{name:'顧客',phone:country==='TW'?'0912345678':'+819012345678',address:'地址',country},payment:country==='TW'?'bank':'paypal_invoice',expectedTotal:q.total,expectedFirstGift:q.firstGiftKey,...extra},'member',{'Idempotency-Key':'first-offer-order-'+(++n)+'-xx'});};
 return {...shop,w,c,m,price,quote,order};
}
test('first gift needs NT$500 of WUGONG and Chang’e goods after discounts, never counting Mellowisle',async()=>{
 const {sql,w,c,m,price,quote}=offerShop();
 let q=await quote([w]);assert.equal(q.firstGift,null);assert.equal(q.firstGiftReason,'minimum');
 q=await quote([w,c]);assert.equal(q.firstGift.kind,'ink');assert.equal(q.total,560);assert.equal(q.firstShippingDiscount,0);
 q=await quote([w,c],'JP');assert.equal(q.firstGift.kind,'other');assert.equal(q.shippingFee,500);
 price('product-egypt',5000);q=await quote([m]);assert.equal(q.firstGift,null);assert.equal(q.firstGiftReason,'brand');
 price('product-egypt',400);q=await quote([w,m]);assert.equal(q.firstGift,null);
 sql.exec("INSERT INTO promotions(code,kind,amount,minimum,maximum,scope,target,starts,ends,quota,active) VALUES ('OFF1','fixed',1,0,1,'all','','2020-01-01','2099-01-01',10,1)");
 assert.equal((await quote([w,c],'TW',{coupon:'OFF1'})).firstGift,null);
 price('product-fuji',301);assert.equal((await quote([w,c],'TW',{coupon:'OFF1'})).firstGift.kind,'ink');sql.close();
});
test('Mellowisle first purchase ships free in Taiwan, takes NT$60 off overseas and stacks with the gift',async()=>{
 const {sql,call,w,c,m,price,quote,order}=offerShop();
 let q=await quote([m]);assert.equal(q.shippingFee,0);assert.equal(q.firstShippingDiscount,60);assert.equal(q.total,100);
 q=await quote([m],'JP');assert.equal(q.shippingFee,440);assert.equal(q.total,540);
 q=await quote([w,c,m]);assert.equal(q.firstGift.kind,'ink');assert.equal(q.shippingFee,0);assert.equal(q.total,600);
 q=await quote([w,c,m],'JP');assert.equal(q.firstGift.kind,'other');assert.equal(q.total,1040);
 price('product-egypt',3000);q=await quote([m]);assert.equal(q.firstShippingDiscount,0);assert.equal(q.firstShippingReason,'free');assert.equal(q.total,3000);price('product-egypt',100);
 assert.equal((await quote([m],'TW',{phone:''})).firstShippingReason,'enterPhone');
 const both=await order([w,c,m]);assert.equal(both.status,200,JSON.stringify(both.data));const number=both.data.orderNumber;
 const saved=sql.prepare('SELECT total,note FROM orders WHERE order_number=?').get(number);assert.equal(saved.total,600);assert.match(saved.note,/首購免運券」：折抵運費 NT\$60/);assert.match(saved.note,/首購贈品/);
 assert.equal(sql.prepare('SELECT fee FROM order_shipping WHERE order_number=?').get(number).fee,0);
 const wallet=(await call('/api/member/coupons','GET',undefined,'member')).data;assert.equal(wallet.state,'reserved');assert.equal(wallet.automatic[0].state,'reserved');
 q=await quote([w,c,m]);assert.equal(q.firstGift,null);assert.equal(q.firstShippingReason,'reserved');assert.equal(q.total,660);
 sql.prepare("UPDATE orders SET status='cancelled' WHERE order_number=?").run(number);
 q=await quote([w,c,m]);assert.equal(q.total,600);assert.equal(q.firstGift.kind,'ink');sql.close();
});
test('each brand group keeps its own first purchase, including older snapshots without brands',async()=>{
 const {sql,w,c,m,quote,order}=offerShop();
 const mellow=await order([m],'JP');assert.equal(mellow.status,200,JSON.stringify(mellow.data));assert.equal(sql.prepare('SELECT total FROM orders').get().total,540);
 assert.equal((await quote([w,c])).firstGift.kind,'ink');assert.equal((await quote([m])).shippingFee,60);
 sql.exec("UPDATE orders SET status='cancelled'");
 const add=(number,items)=>{sql.prepare("INSERT INTO orders(order_number,items,status) VALUES (?,?,'completed')").run(number,JSON.stringify(items));sql.prepare('INSERT INTO member_orders VALUES (?,?,?,?)').run(number,'customer','TW',number);};
 add('OLD-W',[{id:'product-fuji'}]);assert.equal((await quote([w,c])).firstGiftReason,'ineligible');assert.equal((await quote([m])).shippingFee,0);
 sql.exec("DELETE FROM member_orders WHERE order_number='OLD-W'");
 add('OLD-M',[{id:'product-egypt'}]);assert.equal((await quote([w,c])).firstGift.kind,'ink');assert.equal((await quote([m])).firstShippingReason,'ineligible');sql.close();
});
test('the shipping offer is limited to one member and one phone, and tampered totals are rejected',async()=>{
 const {sql,call,m,quote,order}=offerShop();
 const low=await call('/api/order','POST',{items:[m],customer:{name:'顧客',phone:'0912345678',address:'地址',country:'JP'},payment:'paypal_invoice',expectedTotal:100},'member',{'Idempotency-Key':'first-offer-tampered-1'});assert.notEqual(low.status,200);
 assert.equal((await order([m])).status,200);
 sql.exec("UPDATE member_orders SET member_id='owner'; UPDATE first_offer_claims SET member_id='owner'");
 let q=await quote([m]);assert.equal(q.firstShippingReason,'phone');assert.equal(q.shippingFee,60);
 q=await quote([m],'TW',{phone:'0987654321'});assert.equal(q.shippingFee,0);
 // Two orders in flight for the same member: only one row can hold the offer.
 assert.throws(()=>sql.exec("INSERT INTO first_offer_claims VALUES ('mellowisle-shipping','owner','X','+886900000001',60)"),/UNIQUE/);sql.close();
});
test('limited-time offers price every variant only inside their Taiwan dates, at listing, quote and order',async()=>{
 const {sql,call,w,m,price,quote,order}=offerShop();price('product-egypt',2200);
 const taiwan=offset=>new Date(Date.now()+8*3600000+offset*86400000).toISOString().slice(0,10);
 const admin=async()=>(await call('/api/admin/products?q=product-egypt')).data.products.find(p=>p.sku==='product-egypt');
 const save=async sale=>call('/api/admin/product','POST',{...await admin(),category_id:'mellowisle-pens',sale});
 const offer={name:'聖誕優惠驚喜',english:'Christmas Surprise',kind:'percent',value:80,starts:taiwan(0),ends:taiwan(4)};
 for(const bad of [{name:''},{kind:'other'},{value:0},{value:100},{value:8.5},{starts:'2026-02-30'},{ends:taiwan(-1)},{starts:taiwan(2),ends:taiwan(1)},{kind:'amount',value:2200}])assert.equal((await save({...offer,...bad})).status,400,JSON.stringify(bad));
 assert.equal((await save(offer)).status,200);
 let p=(await call('/api/catalog?sku=product-egypt','GET',undefined,'')).data.products[0];assert.equal(p.price,1760);assert.deepEqual(p.sale,{original:2200,name:offer.name,english:offer.english,starts:offer.starts,ends:offer.ends});
 let a=await admin();assert.equal(a.price,2200);assert.equal(a.sale.state,'running');assert.equal(a.sale.value,80);
 assert.equal((await call('/api/catalog?sku=product-fuji','GET',undefined,'')).data.products[0].sale,undefined);
 let q=await quote([m,w]);assert.equal(q.subtotal,2060);assert.equal(q.items[0].originalPrice,2200);
 const made=await order([m]);assert.equal(made.status,200,JSON.stringify(made.data));
 const row=sql.prepare('SELECT total,items,note FROM orders WHERE order_number=?').get(made.data.orderNumber);assert.equal(row.total,1760);assert.match(row.note,/聖誕優惠驚喜.*原價 NT\$2200 → 優惠價 NT\$1760/);
 // The offer ends while a buyer is on the checkout page: the old total is refused and the regular price returns.
 sql.exec("UPDATE product_sales SET ends_at='2020-01-02T16:00:00.000Z',starts_at='2020-01-01T16:00:00.000Z'");
 const late=await call('/api/order','POST',{items:[m],customer:{name:'顧客',phone:'0912345678',address:'地址',country:'TW'},payment:'bank',expectedTotal:1760},'member',{'Idempotency-Key':'late-offer-order-0001'});assert.equal(late.status,409);
 assert.equal((await quote([m])).subtotal,2200);assert.equal((await admin()).sale.state,'ended');assert.deepEqual([(await admin()).sale.starts,(await admin()).sale.ends],['2020-01-02','2020-01-02']);
 assert.equal((await save((await admin()).sale)).status,200);
 // Planned offers stay hidden until they begin; a fixed amount and removal both work.
 assert.equal((await save({...offer,kind:'amount',value:300,starts:taiwan(1)})).status,200);assert.equal((await quote([m])).subtotal,2200);
 assert.equal((await save({...offer,kind:'amount',value:300})).status,200);assert.equal((await quote([m])).subtotal,1900);
 const {sale:_,...untouched}=await admin();assert.equal((await call('/api/admin/product','POST',{...untouched,category_id:'mellowisle-pens'})).status,200);assert.equal((await quote([m])).subtotal,1900);
 assert.equal((await save(null)).status,200);assert.equal((await quote([m])).subtotal,2200);sql.close();
});
test('sale items take no coupon or card while other items still do, and the cheapest choice is only suggested',async()=>{
 const {sql,call,w,c,m,price,quote,order}=offerShop();sql.exec("UPDATE members SET birthday=''");price('product-fuji',2000);price('product-huangshan',1000);price('product-egypt',500);
 await quote([c]);const family=sql.prepare("SELECT family FROM products WHERE sku='product-fuji'").get().family;
 sql.prepare("INSERT INTO product_sales VALUES (?,'限時','','percent',80,'2020-01-01','2099-01-01',1)").run(family);
 const coupon=sql.prepare("INSERT INTO promotions(code,kind,amount,minimum,maximum,scope,target,starts,ends,quota,active) VALUES (?,?,?,?,10000000,'all','','2020-01-01','2099-01-01',10,1)");
 coupon.run('HALF','percent',50,0);coupon.run('OFF30','fixed',30,0);
 assert.equal((await call('/api/checkout/quote','POST',{items:[w],country:'TW',coupon:'HALF'},'member')).status,409);
 let q=await quote([w,c],'TW',{coupon:'HALF'});assert.equal(q.discount,500);assert.equal(q.subtotal,2600);assert.equal(q.firstGift.kind,'ink');
 sql.exec("INSERT INTO physical_member_cards VALUES ('customer','WG-9','active',NULL,'now')");
 q=await quote([w,c]);assert.equal(q.memberCardDiscount,100);assert.equal(q.coupon,null);assert.equal(q.recommended,'HALF');
 q=await quote([w,c],'TW',{coupon:'OFF30'});assert.equal(q.discount,30);assert.equal(q.memberCardDiscount,0);assert.equal(q.recommended,'HALF');
 q=await quote([w,c,m],'TW',{coupon:'HALF'});assert.equal(q.discount,750);assert.equal(q.firstShippingDiscount,60);assert.equal(q.total,2350);
 const made=await order([w,c,m],'TW',{coupon:'HALF'});assert.equal(made.status,200,JSON.stringify(made.data));
 sql.exec("UPDATE promotions SET active=0 WHERE code='HALF'");q=await quote([w,c]);assert.equal(q.recommended,'CARD');assert.equal((await quote([w])).recommended,null);
 // A small saving that loses free Taiwan delivery is not suggested.
 sql.exec("UPDATE physical_member_cards SET state='pending'; DELETE FROM product_sales");price('product-fuji',3010);assert.equal((await quote([w])).recommended,null);sql.close();
});
test('first-purchase coupons are managed in the admin, apply automatically and never double up on a brand',async()=>{
 const {sql,call,w,c,m,price,quote,order}=offerShop();price('product-egypt',1000);price('product-fuji',400);
 const list=async()=>(await call('/api/admin/first-offers')).data.offers,post=(d,...rest)=>call('/api/admin/first-offers','POST',d,...rest);
 let [ship]=await list();assert.equal(ship.id,'mellowisle-shipping');assert.equal(ship.active,1);assert.deepEqual(ship.brands,['mellowisle']);
 assert.equal((await post(ship,'member')).status,403);
 const base={title:'宅工坊首購折抵',english:'',description:'說明',english_description:'',brands:['mellowisle'],kind:'percent',amount:10,maximum:0,minimum:0,region:'all',active:1};
 assert.equal((await post(base)).status,409);
 for(const bad of [{brands:[]},{brands:['nope']},{kind:'free'},{amount:0},{amount:100},{title:''},{kind:'gift',gift_text:''},{kind:'gift',gift_text:'墨水',gift_kind:'ink'},{kind:'shipping',overseas_amount:0}])assert.equal((await post({...base,active:0,...bad})).status,400,JSON.stringify(bad));
 assert.equal((await post({...base,brands:['wugong']})).status,409);
 // The overseas amount follows the setting, and pausing the coupon stops it.
 assert.equal((await post({...ship,overseas_amount:80})).status,200);assert.equal((await quote([m],'JP')).shippingFee,420);
 assert.equal((await post({...ship,overseas_amount:80})).status,409);[ship]=await list();
 assert.equal((await post({...ship,active:0})).status,200);let q=await quote([m]);assert.equal(q.shippingFee,60);assert.deepEqual(q.firstOffers,[]);
 // A percentage coupon replaces it and works on what is left after the member's other benefit.
 assert.equal((await post(base)).status,200);assert.equal((await post({...ship,version:3,active:1})).status,409);
 q=await quote([m]);assert.equal(q.firstOffers[0].value,100);assert.equal(q.total,960);
 sql.exec("INSERT INTO promotions(code,kind,amount,minimum,maximum,scope,target,starts,ends,quota,active) VALUES ('HALF','percent',50,0,100000,'all','','2020-01-01','2099-01-01',10,1)");
 q=await quote([m,w,c],'TW',{coupon:'HALF'});assert.equal(q.discount,800);assert.equal(q.firstOffers[0].value,50);assert.equal(q.total,810);
 const made=await order([m]);assert.equal(made.status,200,JSON.stringify(made.data));assert.match(sql.prepare('SELECT note FROM orders').get().note,/宅工坊首購折抵」：折抵 NT\$100/);
 assert.equal((await quote([m])).firstOffers.length,0);assert.equal((await list()).find(o=>o.kind==='percent').reserved,1);
 sql.exec("UPDATE orders SET status='cancelled'");assert.equal((await quote([m])).firstOffers.length,1);
 sql.close();
});
test('uses recorded before the coupon list existed still count',async()=>{
 const {sql,env,m,quote,order}=offerShop();assert.equal((await order([m])).status,200);const number=sql.prepare('SELECT order_number FROM orders').get().order_number;
 sql.exec("DELETE FROM first_offer_claims");sql.prepare("INSERT INTO first_shipping_claims VALUES ('owner',?,'+886911111111',60)").run(number);
 await firstSchema({DB:Object.create(env.DB)});await firstSchema({DB:Object.create(env.DB)});
 assert.equal(sql.prepare("SELECT count(*) n FROM first_offer_claims WHERE offer_id='mellowisle-shipping' AND member_id='owner' AND value=60").get().n,1);sql.close();
});
test('official social page keeps its links until saved, then follows the admin with titles, categories and safe links only',async()=>{
 const {sql,call}=setup(),read=async()=>(await call('/api/official-social','GET',undefined,'')).data,save=(config,version,...rest)=>call('/api/admin/official-social','POST',{config,version},...rest);
 const html=readFileSync(new URL('official-social.html',import.meta.url),'utf8'),first=await read();assert.equal(first.version,0);
 for(const s of first.config.sections){assert.ok(html.includes('>'+s.zh+'<'));for(const l of s.categories.flatMap(c=>c.links))assert.ok(html.includes('href="'+l.url+'"')&&html.includes(l.zh),l.zh);}
 assert.equal((html.match(/<li><a/g)||[]).length,9);assert.equal(first.config.sections.flatMap(s=>s.categories.flatMap(c=>c.links)).length,9);
 const next=structuredClone(first.config);next.sections.push({zh:'合作夥伴',en:'Partners',categories:[{zh:'紙品',en:'Paper',links:[{zh:'範例',en:'',url:'https://example.com/a'}]}]});
 for(const role of ['','member'])assert.equal((await save(next,0,role)).status,403);
 assert.equal((await save(next,0,'admin',{Origin:'https://evil.test'})).status,403);
 for(const url of ['javascript:alert(1)','http://example.com','example.com','https://user:pw@example.com','']){const bad=structuredClone(next);bad.sections[2].categories[0].links[0].url=url;assert.equal((await save(bad,0)).status,400,url);}
 assert.equal((await save({sections:[]},0)).status,400);const unnamed=structuredClone(next);unnamed.sections[0].zh=' ';assert.equal((await save(unnamed,0)).status,400);
 assert.equal((await save(next,0)).data.version,1);assert.deepEqual((await read()).config,next);assert.equal((await save(next,0)).status,409);
 next.sections.reverse();assert.equal((await save(next,1)).data.version,2);assert.equal((await read()).config.sections[0].zh,'合作夥伴');
 assert.equal(sql.prepare("SELECT count(*) n FROM commerce_audit WHERE action='social.update'").get().n,2);sql.close();
});
test('renaming a nib updates every product, English name and saved cart together',async()=>{
 const {sql,env,call}=setup(),used=sql.prepare("SELECT count(*) n FROM products WHERE category='pen' AND variant='單尖'").get().n;assert.ok(used>1);
 const before=sql.prepare("SELECT version FROM products WHERE sku='pojun-單尖'").get().version,rename=(d,kind='admin')=>call('/api/admin/nibs','POST',d,kind);
 const p=(await call('/api/admin/products?q=pojun')).data.products.find(p=>p.sku==='pojun-單尖');
 assert.equal((await call('/api/admin/product','POST',{...p,english:{name:'Pojun',variant:'Old nib',description:'Text'}})).status,200);
 sql.prepare("INSERT INTO orders(order_number,items,total,status,created_at) VALUES ('PAST','[{\"nib\":\"單尖\"}]',1,'paid','now')").run();
 assert.equal((await rename({previous:'單尖',name:'新單尖',active:1},'member')).status,403);
 assert.equal((await rename({previous:'單尖',name:'雙層特殊尖',active:1})).status,409);
 assert.equal((await rename({previous:'不存在',name:'新單尖',active:1})).status,409);
 assert.equal((await rename({previous:'單尖',name:' ',active:1})).status,400);
 assert.equal(sql.prepare("SELECT count(*) n FROM products WHERE variant='單尖'").get().n,used);
 const done=await rename({previous:'單尖',name:'新單尖',english:'New single nib',active:1});assert.equal(done.status,200);assert.equal(done.data.products,used);
 assert.equal(sql.prepare("SELECT count(*) n FROM products WHERE variant='新單尖'").get().n,used);assert.equal(sql.prepare("SELECT count(*) n FROM products WHERE variant='單尖'").get().n,0);
 assert.equal(sql.prepare("SELECT version FROM products WHERE sku='pojun-單尖'").get().version,before+2);
 assert.equal((await call('/api/admin/product','POST',{...p,version:p.version+1})).status,409);
 let shown=(await call('/api/catalog?sku='+encodeURIComponent('pojun-單尖'),'GET',undefined,'')).data.products[0];
 assert.equal(shown.variant,'新單尖');assert.equal(shown.nib_english,'New single nib');assert.deepEqual(shown.nib_former,['單尖']);assert.deepEqual(shown.english,{name:'Pojun',variant:'New single nib',description:'Text'});
 assert.equal((await rename({previous:'新單尖',name:'經典單尖',active:1})).status,200);
 for(const nib of ['單尖','新單尖','經典單尖'])assert.equal((await catalogQuote(env,[{id:'pojun-單尖',nib,quantity:1}])).items[0].nib,'經典單尖');
 await assert.rejects(()=>catalogQuote(env,[{id:'pojun-單尖',nib:'雙層特殊尖',quantity:1}]));
 shown=(await call('/api/catalog?sku='+encodeURIComponent('pojun-單尖'),'GET',undefined,'')).data.products[0];assert.equal(shown.nib_english,'New single nib');
 assert.equal((await rename({previous:'經典單尖',name:'單尖',active:1})).status,200);assert.equal((await catalogQuote(env,[{id:'pojun-單尖',nib:'單尖',quantity:1}])).items[0].nib,'單尖');
 assert.equal(sql.prepare("SELECT items FROM orders WHERE order_number='PAST'").get().items,'[{"nib":"單尖"}]');
 const listed=(await call('/api/admin/nibs')).data.nibs.find(n=>n.name==='單尖');assert.equal(listed.used,used);assert.equal(listed.english,'New single nib');
 sql.exec("CREATE TRIGGER fail_nib_audit BEFORE INSERT ON commerce_audit WHEN NEW.action='nib.rename' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END;");
 assert.equal((await rename({previous:'單尖',name:'失敗尖',active:1})).status,500);assert.equal(sql.prepare("SELECT count(*) n FROM products WHERE variant='單尖'").get().n,used);sql.close();
});
test('nib guide titles follow a renamed nib and keep bracketed notes and custom English',async()=>{
 const {sql,call}=setup(),{blankGuide}=await import('./nib-guide-model.js'),ids={};
 for(const [zh,en] of [['單尖',''],['單尖（基本款）','Custom title'],['單尖比較','']]){const g=blankGuide();g.zh.name=zh;g.en.name=en;g.zh.features='說明';g.status='published';ids[zh]=(await call('/api/admin/nib-guides','POST',g)).data.entry;}
 const title=id=>{const r=sql.prepare('SELECT data,version FROM nib_guides WHERE id=?').get(id),d=JSON.parse(r.data);return [d.zh.name,d.en.name,r.version,d.zh.features];};
 const save=d=>call('/api/admin/nibs','POST',{active:1,...d}),r=await save({previous:'單尖',name:'經典尖',english:'Classic nib'});assert.equal(r.status,200);assert.equal(r.data.guides,2);
 assert.deepEqual(title(ids['單尖'].id),['經典尖','Classic nib',2,'說明']);assert.deepEqual(title(ids['單尖（基本款）'].id),['經典尖（基本款）','Custom title',2,'說明']);assert.deepEqual(title(ids['單尖比較'].id),['單尖比較','',1,'說明']);
 assert.equal((await call('/api/admin/nib-guides','POST',ids['單尖'])).status,409);
 assert.equal((await save({previous:'經典尖',name:'經典尖',english:'Classic nib'})).data.guides,0);
 assert.equal((await save({previous:'經典尖',name:'基本款',english:'Basic nib'})).status,200);assert.equal(title(ids['單尖（基本款）'].id)[0],'基本款');
 assert.ok((await call('/api/nib-guides','GET',undefined,'')).data.entries.some(e=>e.zh.name==='基本款'&&e.en.name==='Basic nib'));sql.close();
});

test('new coupon codes are 8 capital letters and digits while earlier codes keep working',async()=>{
 for(let i=0;i<500;i++){const code=newCouponCode();assert.match(code,/^(?=.*[A-Z])(?=.*[2-9])[A-HJ-NP-Z2-9]{8}$/);}
 const {sql,call}=setup(),base={code:'NEWCODE8',kind:'fixed',amount:100,maximum:100,minimum:0,scope:'all',target:'',starts:'2020-01-01',ends:'2099-01-01',quota:5,active:1,version:0};
 for(const code of ['SHORT1','TOOLONG99','SALE-100','SALE_100'])assert.equal((await call('/api/admin/coupon','POST',{...base,code})).status,400);
 assert.equal((await call('/api/admin/coupon','POST',{...base,code:'newcode8'})).status,200);
 const first={code:'FIRST',title:'首購',description:'筆記本',kind:'other',region:'all',active:1,version:0};
 assert.equal((await call('/api/admin/first-coupons','POST',first)).status,400);assert.equal((await call('/api/admin/first-coupons','POST',{...first,code:'first888'})).status,200);
 sql.exec("INSERT INTO promotions(code,kind,amount,minimum,maximum,scope,target,starts,ends,quota,active,version) VALUES ('OLD_LONG-CODE','fixed',100,0,100,'all','','2020-01-01','2099-01-01',5,1,1),('BIRTHDY8','percent',20,0,100,'category','birthday-wugong-change','2020-01-01','2099-01-01',1,1,1)");
 const quote=code=>call('/api/checkout/quote','POST',{items:[{id:'product-fuji',nib:'WUGONG 筆尖',quantity:1}],country:'TW',coupon:code},'member');
 assert.equal((await quote('OLD_LONG-CODE')).data.coupon,'OLD_LONG-CODE');
 assert.equal((await call('/api/admin/coupon','POST',{...base,code:'OLD_LONG-CODE',version:1,quota:9})).status,200);
 for(const version of [0,1])assert.equal((await call('/api/admin/coupon','POST',{...base,code:'BIRTHDY8',version})).status,400);
 assert.equal((await quote('BIRTHDY8')).status,409);sql.close();
});
