import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {DatabaseSync} from 'node:sqlite';import {createHash} from 'node:crypto';import worker from './worker.js';
const read=f=>readFileSync(new URL(f,import.meta.url),'utf8');
function setup(){
 const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE orders(id INTEGER PRIMARY KEY,order_number TEXT UNIQUE,customer_name TEXT,phone TEXT,email TEXT,address TEXT,shipping TEXT,payment TEXT,note TEXT,items TEXT,total INTEGER,status TEXT,created_at TEXT)');
 for(const f of ['schema-members','schema-admin','schema-checkout','schema-payments','schema-commerce','schema-homepage','seed-inventory-staging','seed-products','schema-modules','schema-categories-gifts'])sql.exec(read(`./${f}.sql`));
 sql.exec("UPDATE product_families SET confirmed=1; UPDATE inventory SET available=5 WHERE sku LIKE 'body-%'; UPDATE inventory SET available=0 WHERE sku='body-product-fuji';");
 const token='a'.repeat(64);sql.prepare('INSERT INTO members VALUES (?,?,?,?,?,?,?,?,?,?,?)').run('customer','customer@example.test','x','王小明','1990-01-01','TW','0912345678','',1,'2026-09-14','2026-09-14');sql.prepare('INSERT INTO member_sessions VALUES (?,?,?)').run(createHash('sha256').update(token).digest('hex'),'customer',Math.floor(Date.now()/1000)+3600);
 const DB={prepare(q){let p=[];return{bind(...v){p=v;return this;},async first(){return sql.prepare(q).get(...p)||null;},async all(){return{results:sql.prepare(q).all(...p)};},async run(){return{meta:{changes:sql.prepare(q).run(...p).changes}};}};},async batch(ss){const r=[];for(const s of ss)r.push(await s.run());return r;}};
 const call=async(data,member=false,extra={})=>{const r=await worker.fetch(new Request('https://shop.test/api/restock',{method:'POST',headers:{Origin:'https://shop.test','Content-Type':'application/json',Cookie:member?'__Host-wugong_session='+token:'',...extra},body:JSON.stringify(data)}),{DB,APP_ENV:'staging'});return r.status;};
 const mails=()=>sql.prepare("SELECT payload FROM order_notifications WHERE id LIKE 'restock/%'").all().map(r=>JSON.parse(r.payload));
 return {sql,call,mails,soldOut:sql.prepare("SELECT sku FROM products WHERE family='product-fuji'").get().sku,inStock:sql.prepare("SELECT sku FROM products WHERE family='product-egypt'").get().sku};
}
test('members and guests can request restock mail to the owner, once per day per product',async()=>{
 const {sql,call,mails,soldOut,inStock}=setup();
 assert.equal(await call({sku:soldOut},true),200);assert.equal(await call({sku:soldOut},true),200);
 assert.equal(mails().length,1);let [mail]=mails();
 assert.deepEqual(mail.to,['wugong.pen@gmail.com']);assert.equal(mail.reply_to,'customer@example.test');assert.match(mail.text,/王小明[\s\S]*0912345678[\s\S]*會員/);
 const guest={sku:soldOut,name:'Guest',email:'guest@example.test',consent:true,website:'',language:'en'};
 assert.equal(await call(guest),200);mail=mails().find(m=>m.reply_to===guest.email);assert.match(mail.text,/訪客[\s\S]*英文/);
 for(const bad of [{consent:false},{email:'bad'},{name:''},{name:'a\nb'},{website:'spam'}])assert.equal(await call({...guest,...bad}),400);
 assert.equal(await call({...guest,sku:inStock}),409);assert.equal(await call({...guest,sku:'missing'}),404);
 assert.equal(await call(guest,false,{Origin:'https://evil.test'}),403);assert.equal(mails().length,2);sql.close();
});
