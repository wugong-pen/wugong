import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {DatabaseSync} from 'node:sqlite';import {createHash} from 'node:crypto';import worker from './worker.js';import {mergeColours} from './product-colours.js';
const read=f=>readFileSync(new URL(f,import.meta.url),'utf8');
function setup(){
 const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE orders(id INTEGER PRIMARY KEY,order_number TEXT UNIQUE,customer_name TEXT,phone TEXT,email TEXT,address TEXT,shipping TEXT,payment TEXT,note TEXT,items TEXT,total INTEGER,status TEXT,created_at TEXT)');
 for(const f of ['schema-members','schema-admin','schema-checkout','schema-payments','schema-commerce','schema-homepage','seed-inventory-staging','seed-products','schema-modules','schema-categories-gifts'])sql.exec(read(`./${f}.sql`));
 const token='a'.repeat(64),later=Math.floor(Date.now()/1000)+3600;sql.prepare('INSERT INTO members VALUES (?,?,?,?,?,?,?,?,?,?,?)').run('owner','owner@example.test','password-hash','owner','1990-01-01','TW','','',1,'2026-09-14','2026-09-14');sql.exec("INSERT INTO admin_members VALUES ('owner',1,'now')");sql.prepare('INSERT INTO admin_sessions VALUES (?,?,?,?)').run(createHash('sha256').update(token).digest('hex'),'owner','password-hash',later);
 const DB={prepare(q){let p=[];return{bind(...v){p=v;return this;},async first(){return sql.prepare(q).get(...p)||null;},async all(){return{results:sql.prepare(q).all(...p)};},async run(){return{meta:{changes:sql.prepare(q).run(...p).changes}};}};},async batch(ss){sql.exec('BEGIN');try{const r=[];for(const s of ss)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 const call=async(path,data)=>{const r=await worker.fetch(new Request('https://shop.test'+path,{method:data?'POST':'GET',headers:{Origin:'https://shop.test','Content-Type':'application/json',Cookie:'__Host-wugong_admin='+token},...(data?{body:JSON.stringify(data)}:{})}),{DB,APP_ENV:'staging'});return{status:r.status,data:await r.json()};};
 return {sql,call};
}
test('colours join separate products, keep their own stock and merge into one storefront card',async()=>{
 const {sql,call}=setup(),draft={family:'',variant:'標準',description:'',category:'craft',price:2200,active:1,images:[],version:0};
 const save=(sku,colour,extra={})=>call('/api/admin/product',{...draft,sku,name:'聯名鋼筆｜'+colour.name,english:{name:'Pen | '+colour.english,variant:'',description:''},colour,...extra});
 assert.equal((await save('amber',{group:'pen',name:'琥珀',english:'Amber'})).status,200);
 assert.equal((await save('sky',{group:'pen',name:'青空',english:'Blue Sky'})).status,200);
 assert.equal((await save('copy',{group:'pen',name:'青空',english:''})).status,409);
 assert.equal((await save('half',{group:'pen',name:'',english:''})).status,400);
 assert.equal((await save('none',{group:'',name:'',english:''})).status,200);assert.equal((await call('/api/catalog?sku=none')).data.products[0].colour,undefined);
 assert.equal((await save('alone',{group:'',name:'檀木',english:'Sandalwood'})).status,200);
 const alone=mergeColours((await call('/api/catalog?sku=alone')).data.products)[0];assert.equal(alone.colourLabel,'款式：檀木');assert.equal(alone.merged,undefined);
 sql.exec("UPDATE inventory SET available=15 WHERE sku='body-amber'");
 const found=(await call('/api/catalog?group=pen')).data.products;
 assert.deepEqual(found.map(p=>[p.sku,p.colour.name,p.available]).sort(),[['amber','琥珀',15],['sky','青空',0]]);
 const merged=mergeColours(found);assert.equal(merged.length,1);assert.equal(merged[0].name,'聯名鋼筆');assert.equal(merged[0].english.name,'Pen');assert.equal(merged[0].sku,'amber');assert.equal(merged[0].available,15);
 assert.equal((await call('/api/admin/product',{...draft,sku:'amber',name:'聯名鋼筆｜琥珀',version:1})).status,200);
 assert.equal((await call('/api/catalog?sku=amber')).data.products[0].colour.name,'琥珀');
 assert.equal((await call('/api/admin/product',{...draft,sku:'amber',name:'聯名鋼筆｜琥珀',version:2,colour:{group:'',name:'',english:''}})).status,200);
 assert.equal((await call('/api/catalog?sku=amber')).data.products[0].colour,undefined);sql.close();
});
test('a colour without photos shares those of another colour on sale in its group; its own record stays empty',async()=>{
 const {sql,call}=setup(),draft={family:'',variant:'標準',description:'',category:'craft',price:700,active:1,images:[],version:0};
 const save=(sku,group,name,extra={})=>call('/api/admin/product',{...draft,sku,name:'彩透｜'+name,colour:{group,name,english:''},...extra});
 const images=async q=>(await call('/api/catalog?'+q)).data.products.map(p=>[p.sku,p.images]).sort();
 for(const r of [await save('blue','see','藍',{images:['28731.jpg']}),await save('green','see','綠'),await save('own','see','灰',{images:['964161_0.jpg']}),await save('other','else','藍'),await save('single','','藍')])assert.equal(r.status,200,JSON.stringify(r.data));
 assert.deepEqual(await images('group=see'),[['blue',['28731.jpg']],['green',['28731.jpg']],['own',['964161_0.jpg']]]);
 assert.deepEqual(await images('sku=green'),[['green',['28731.jpg']]]);assert.deepEqual(await images('sku=other'),[['other',[]]]);assert.deepEqual(await images('sku=single'),[['single',[]]]);
 assert.equal(sql.prepare("SELECT images FROM products WHERE sku='green'").get().images,'[]');
 assert.deepEqual((await call('/api/admin/products?q=green')).data.products[0].images,[]);
 sql.exec("UPDATE products SET active=0 WHERE sku IN ('blue','own')");assert.deepEqual(await images('sku=green'),[['green',[]]]);sql.close();
});
