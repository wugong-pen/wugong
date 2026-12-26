import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from './worker.js';
import {checkMac,queryEcpay} from './ecpay.js';
function database(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE orders(id INTEGER PRIMARY KEY AUTOINCREMENT,order_number TEXT UNIQUE,customer_name TEXT,phone TEXT,email TEXT,address TEXT,shipping TEXT,payment TEXT,note TEXT,items TEXT,total REAL,status TEXT,created_at TEXT);');
 sql.exec(readFileSync(new URL('./schema-members.sql',import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('./schema-checkout.sql',import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('./schema-commerce.sql',import.meta.url),'utf8'));

 for(const file of ['schema-payments.sql','schema-checkout.sql','seed-inventory-staging.sql','seed-products.sql'])sql.exec(readFileSync(new URL('./'+file,import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('schema-modules.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('schema-categories-gifts.sql',import.meta.url),'utf8'));sql.exec("UPDATE product_families SET confirmed=1; UPDATE inventory SET available=5 WHERE sku LIKE 'body-%';");
 const prepare=(query)=>{let params=[];return{bind(...values){params=values;return this;},async first(){return sql.prepare(query).get(...params)||null;},async all(){return {results:sql.prepare(query).all(...params)};},async run(){const result=sql.prepare(query).run(...params);return{meta:{changes:result.changes}};}};};
 return{sql,prepare,async batch(statements){sql.exec('BEGIN');try{const results=[];for(const statement of statements)results.push(await statement.run());sql.exec('COMMIT');return results;}catch(e){sql.exec('ROLLBACK');throw e;}}};
}

test('LINE Pay QR checkout creates a real manual attempt, member ownership and deletion remain safe',async()=>{
 const DB=database();DB.sql.exec(readFileSync(new URL('./schema-admin.sql',import.meta.url),'utf8'));
 try{
 const env={DB,APP_ENV:'staging',PAYMENTS_LIVE:'true',PAYMENT_ORIGIN:'https://wugong-test.wugong-pen.workers.dev',MAIL_ORIGIN:'https://shop.test',MAIL_FROM:'shop@example.test'};
 const call=async(path,data,cookie='',key='linepay-test-order-0001')=>{const r=await worker.fetch(new Request('https://shop.test'+path,{method:data?'POST':'GET',headers:{Origin:'https://shop.test','Content-Type':'application/json',Cookie:cookie,'Idempotency-Key':key},...(data?{body:JSON.stringify(data)}:{})}),env);return {status:r.status,headers:r.headers,...await r.json()};};
 const member=await call('/api/member/register',{email:'line@example.test',password:'a long line pay test password9',name:'測試',birthday:'1990-01-01',country:'TW'});
 assert.equal(member.status,200);const cookie=member.headers.get('set-cookie').split(';')[0];
 const methods=await call('/api/payments/methods?country=TW',null,cookie);assert.equal(methods.methods.linepay,true);
 const initialStock=JSON.stringify(DB.sql.prepare('SELECT sku,available,sold FROM inventory ORDER BY sku').all());
 const order=await call('/api/order',{customer:{name:'測試',phone:'0900000000',address:'測試',country:'TW'},items:[{id:'pojun-單尖',nib:'單尖',quantity:1}],payment:'linepay',expectedTotal:25000},cookie);
 assert.equal(order.status,200,JSON.stringify(order));
 const number=order.orderNumber,attempt=DB.sql.prepare('SELECT * FROM payment_attempts WHERE order_number=?').get(number);
 assert.equal(attempt.provider,'linepay');assert.equal(attempt.bank_details,'linepay-qr-v1');
 assert.equal(DB.sql.prepare('SELECT state FROM checkout_reservations WHERE order_number=?').get(number).state,'paying');
 const qr=await call('/api/payments/start',{orderNumber:number},cookie);assert.equal(qr.linepayQr,true,JSON.stringify(qr));
 const other=await call('/api/member/register',{email:'otherline@example.test',password:'a long line pay test password9',name:'測試',birthday:'1990-01-01',country:'TW'});
 const otherCookie=other.headers.get('set-cookie').split(';')[0];
 assert.equal((await call('/api/payments/start',{orderNumber:number},otherCookie)).status,404);
 const report={orderNumber:number,reference:'LP-TEST-12345',date:new Date(Date.now()+8*3600000).toISOString().slice(0,10)};
 assert.equal((await call('/api/payments/linepay/report',report,otherCookie)).status,404);
 assert.equal((await call('/api/payments/linepay/report',report,cookie)).status,200);
 assert.equal(DB.sql.prepare('SELECT status FROM orders WHERE order_number=?').get(number).status,'pending');
 assert.equal((await call('/api/admin/linepay/confirm',{orderNumber:number,amount:25000,reference:report.reference,confirmed:true},cookie)).status,403);
 const deleted=await call('/api/member/orders/delete',{orderNumber:number},cookie);assert.equal(deleted.status,200,JSON.stringify(deleted));
 const stateOf=n=>DB.sql.prepare('SELECT state FROM checkout_reservations WHERE order_number=?').get(n).state,statusOf=n=>DB.sql.prepare('SELECT status FROM orders WHERE order_number=?').get(n).status;
 const stock=()=>JSON.stringify(DB.sql.prepare('SELECT sku,available,sold FROM inventory ORDER BY sku').all());
 // Buyer deletion needs no administrator: cancelled and restocked at once, owner told to check the reported money.
 assert.equal(stateOf(number),'released');assert.equal(statusOf(number),'cancelled');assert.equal(stock(),initialStock);
 assert.equal((await call('/api/member/orders',null,cookie)).orders.length,0);
 const notice=DB.sql.prepare('SELECT payload FROM order_notifications WHERE id=?').get('member-delete/'+number);assert.match(notice.payload,/買家退款/);
 assert.equal((await call('/api/payments/start',{orderNumber:number},cookie)).status,409);
 assert.equal((await call('/api/member/orders/delete',{orderNumber:number},cookie)).status,200);assert.equal(stock(),initialStock);
 const place=async(key,payment)=>{const r=await call('/api/order',{customer:{name:'測試',phone:'0900000000',address:'測試',country:'TW'},items:[{id:'pojun-單尖',nib:'單尖',quantity:1}],payment,expectedTotal:25000},cookie,key);assert.equal(r.status,200,JSON.stringify(r));return r.orderNumber;};
 // Opened but unreported LINE Pay page: no owner notice.
 const plain=await place('linepay-test-order-0002','linepay');assert.notEqual(stock(),initialStock);
 assert.equal((await call('/api/member/orders/delete',{orderNumber:plain},otherCookie)).status,404);assert.equal(statusOf(plain),'pending');
 assert.equal((await call('/api/member/orders/delete',{orderNumber:plain},cookie)).status,200);assert.equal(stock(),initialStock);
 assert.equal(DB.sql.prepare('SELECT count(*) n FROM order_notifications WHERE id=?').get('member-delete/'+plain).n,0);
 // A verified receipt always blocks deletion.
 const paid=await place('linepay-test-order-0003','linepay'),held=stock();
 DB.sql.prepare("INSERT INTO payment_receipts(order_number,provider,transaction_id,amount,currency,verified_at) VALUES (?,'linepay','LP-PAID-1',25000,'TWD',?)").run(paid,new Date().toISOString());
 assert.equal((await call('/api/member/orders/delete',{orderNumber:paid},cookie)).status,409);assert.equal(statusOf(paid),'pending');assert.equal(stateOf(paid),'paying');assert.equal(stock(),held);
 // Card: ECPay is asked first; paid settles and refuses, unavailable cancels, late money only alerts the owner.
 env.ECPAY_MERCHANT_ID='1234567';env.ECPAY_HASH_KEY='private-fixture-key';env.ECPAY_HASH_IV='private-fixture-iv';
 const realFetch=globalThis.fetch;let answer=null;
 globalThis.fetch=async()=>{if(!answer)throw Error('offline');return new Response(new URLSearchParams(answer));};
 try{
  const reply=n=>{const d={MerchantID:env.ECPAY_MERCHANT_ID,MerchantTradeNo:n,TradeAmt:'25000',TradeNo:'9'+n.slice(-9),PaymentType:'Credit_CreditCard',TradeStatus:'1'};d.CheckMacValue=checkMac(d,env.ECPAY_HASH_KEY,env.ECPAY_HASH_IV);return d;};
  const before=stock(),card=await place('linepay-test-order-0004','ecpay');const begun=await call('/api/payments/ecpay/start',{orderNumber:card},cookie);assert.equal(begun.status,200,JSON.stringify(begun));assert.equal(stateOf(card),'paying');
  assert.equal((await call('/api/member/orders/delete',{orderNumber:card},cookie)).status,200);assert.equal(statusOf(card),'cancelled');assert.equal(stock(),before);
  answer=reply(card);await queryEcpay(env,DB.sql.prepare('SELECT * FROM orders WHERE order_number=?').get(card));await queryEcpay(env,DB.sql.prepare('SELECT * FROM orders WHERE order_number=?').get(card));
  assert.equal(statusOf(card),'cancelled');assert.equal(stock(),before);assert.equal(DB.sql.prepare("SELECT count(*) n FROM order_notifications WHERE id LIKE 'late-payment/%'").get().n,1);
  const done=await place('linepay-test-order-0005','ecpay');assert.equal((await call('/api/payments/ecpay/start',{orderNumber:done},cookie)).status,200);
  answer=reply(done);assert.equal((await call('/api/member/orders/delete',{orderNumber:done},cookie)).status,409);assert.equal(statusOf(done),'paid');assert.equal(stateOf(done),'sold');
 }finally{globalThis.fetch=realFetch;}
 }finally{DB.sql.close();}
});
