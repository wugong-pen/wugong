import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {birthdayPeriod,birthdaySchema,memberBirthdayCoupons,queueBirthdayGreetings,birthdayUnsubscribe,birthdayAdminStats} from './birthday-coupons.js';
import {discountQuote,memberCardQuote,memberCardSchema,couponStatements} from './modules.js';
import {drainNotifications,notificationStatus} from './order-notifications.js';
function setup(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE orders(order_number TEXT PRIMARY KEY,status TEXT,phone TEXT);CREATE TABLE order_discounts(order_number TEXT PRIMARY KEY,code TEXT,subtotal INTEGER,discount INTEGER);CREATE TABLE catalog_checks(ok INTEGER CHECK(ok=1));');
 sql.exec(readFileSync(new URL('schema-members.sql',import.meta.url),'utf8'));
 for(const statement of readFileSync(new URL('schema-categories-gifts.sql',import.meta.url),'utf8').match(/CREATE TABLE IF NOT EXISTS (?:promotions|promotion_claims|order_gifts)\([\s\S]*?;/g))sql.exec(statement);
 const DB={prepare(q){let args=[];return {bind(...v){args=v;return this;},async first(){return sql.prepare(q).get(...args)||null;},async all(){return {results:sql.prepare(q).all(...args)};},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}};}};},async batch(ss){sql.exec('BEGIN');try{for(const s of ss)await s.run();sql.exec('COMMIT');}catch(e){sql.exec('ROLLBACK');throw e;}}};
 const env={DB,APP_ENV:'production',RESEND_API_KEY:'fake',MAIL_FROM:'WUGONG <noreply@example.test>',MAIL_ORIGIN:'https://shop.example.test'};
 const add=(id,birthday,verified=true,active=1)=>{sql.prepare('INSERT INTO members(id,email,password_hash,name,birthday,country,active,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)').run(id,id+'@example.test','hash',id,birthday,'TW',active,'2026-01-01','2026-01-01');if(verified)sql.prepare('INSERT INTO member_email_verified VALUES (?,?)').run(id,1);};
 return {sql,env,add};
}
const months=stamp=>birthdayPeriod(stamp).month;
test('Taipei month boundary and six calendar months clamp month-end dates',()=>{
 assert.equal(months(Date.parse('2027-01-31T15:59:59Z')),'01');assert.equal(months(Date.parse('2027-01-31T16:00:00Z')),'02');
 assert.equal(birthdayPeriod(Date.parse('2027-08-31T01:00:00Z')).ends,'2028-02-29T01:00:00.000Z');
 assert.equal(birthdayPeriod(Date.parse('2026-08-31T01:00:00Z')).ends,'2027-02-28T01:00:00.000Z');
});
test('birthday wallet and email queue issue once per year, verified mail only, next year recurs',async()=>{
 const {sql,env,add}=setup();add('a','1990-01-27');add('b','1990-01-12',false);add('c','1990-02-01');add('d','1990-01-01',true,0);
 const jan=Date.parse('2027-01-01T00:00:00+08:00');await queueBirthdayGreetings(env,jan);await queueBirthdayGreetings(env,jan+300000);
 assert.equal(sql.prepare('SELECT count(*) n FROM birthday_coupon_grants').get().n,2);
 assert.equal(sql.prepare('SELECT count(*) n FROM order_notifications').get().n,1);
 const gift=(await memberBirthdayCoupons(env,'a',jan))[0];assert.match(gift.code,/^[A-Z0-9]{8}$/);assert.equal(gift.state,'available');assert.equal(gift.ends,'2027-06-30T16:00:00.000Z');
 const out=JSON.parse(sql.prepare('SELECT payload FROM order_notifications').get().payload);assert.match(out.subject,/生日快樂/);assert.match(out.text,new RegExp(gift.code));assert.match(out.text,/20% off/);
 sql.prepare('INSERT INTO member_email_verified VALUES (?,?)').run('b',2);await queueBirthdayGreetings(env,jan+300000);assert.equal(sql.prepare('SELECT count(*) n FROM order_notifications').get().n,2);
 add('late','1992-01-30');const late=(await memberBirthdayCoupons(env,'late',jan+10*86400000))[0];assert.ok(late.code);await queueBirthdayGreetings(env,jan+11*86400000);assert.equal(sql.prepare('SELECT count(*) n FROM order_notifications').get().n,3);
 sql.exec("UPDATE members SET birthday='1990-02-27' WHERE id='a'");await queueBirthdayGreetings(env,Date.parse('2027-02-01T00:00:00+08:00'));assert.equal(sql.prepare("SELECT count(*) n FROM birthday_coupon_grants WHERE member_id='a'").get().n,1);
 await queueBirthdayGreetings(env,Date.parse('2028-02-01T00:00:00+08:00'));assert.equal(sql.prepare("SELECT count(*) n FROM birthday_coupon_grants WHERE member_id='a'").get().n,2);sql.close();
});
test('birthday discount applies only to both brands, no minimum or cap, bound to owner, single claim and eligible after cancellation release',async()=>{
 const {sql,env,add}=setup(),stamp=Date.now()-1000;add('a','1990-'+months(stamp)+'-15');add('other','1990-'+months(stamp)+'-15');const gift=(await memberBirthdayCoupons(env,'a',stamp))[0];
 const items=[{price:3000,quantity:2,category:'pen',categoryIds:['wugong']},{price:1000,quantity:1,category:'ink',categoryIds:['wugong']},{price:350,quantity:1,category:'craft',categoryIds:['change']},{price:9000,quantity:1,category:'pen',categoryIds:['mellowisle']}];
 const fresh=(xs=items)=>({items:xs,total:xs.reduce((n,i)=>n+i.price*i.quantity,0)});
 await assert.rejects(()=>discountQuote(env,fresh(),gift.code,'other'),{status:409});await assert.rejects(()=>discountQuote(env,fresh([items[3]]),gift.code,'a'),{status:409});
 const small=await discountQuote(env,fresh([items[2]]),gift.code,'a');assert.equal(small.discount,70);
 await memberCardSchema(env);await env.DB.prepare("INSERT INTO physical_member_cards VALUES ('a','CARD','active',NULL,'now')").run();
 const q=await memberCardQuote(env,await discountQuote(env,fresh(),gift.code,'a'),'a');assert.equal(q.discount,1470);assert.equal(q.memberCardDiscount,0);assert.equal(q.memberCard.qualifyingAmount,5880);assert.equal(q.total,14880);
 sql.exec("INSERT INTO orders(order_number,status) VALUES ('order','pending')");await env.DB.batch(couponStatements(env,q,'a','order'));
 await assert.rejects(()=>discountQuote(env,fresh(),gift.code,'a'),{status:409});assert.equal((await memberBirthdayCoupons(env,'a',stamp))[0].state,'reserved');
 sql.exec("UPDATE orders SET status='paid' WHERE order_number='order'");assert.equal((await memberBirthdayCoupons(env,'a',stamp))[0].state,'used');
 sql.exec("UPDATE orders SET status='cancelled' WHERE order_number='order';DELETE FROM promotion_claims WHERE order_number='order'");assert.equal((await memberBirthdayCoupons(env,'a',stamp))[0].state,'available');
 sql.prepare('UPDATE promotions SET ends=? WHERE code=?').run(new Date(stamp-1000).toISOString(),gift.code);await assert.rejects(()=>discountQuote(env,fresh(),gift.code,'a'),{status:409});sql.close();
});
test('birthday unsubscribe confirms before updating, cancels queued email without revoking coupon; delivery deduplicated',async()=>{
 const {sql,env,add}=setup(),stamp=Date.now()-1000;add('a','1990-'+months(stamp)+'-15');add('b','1990-'+months(stamp)+'-20');await queueBirthdayGreetings(env,stamp);
 const {token}=sql.prepare("SELECT token FROM birthday_mail_preferences WHERE member_id='a'").get(),url=env.MAIL_ORIGIN+'/birthday-greetings/unsubscribe?token='+token;
 assert.equal((await birthdayUnsubscribe(new Request(url),env)).status,200);assert.equal(sql.prepare("SELECT enabled FROM birthday_mail_preferences WHERE member_id='a'").get().enabled,1);
 assert.equal((await birthdayUnsubscribe(new Request(url,{method:'POST',headers:{Origin:'https://evil.test'}}),env)).status,403);
 assert.equal((await birthdayUnsubscribe(new Request(url,{method:'POST',headers:{Origin:env.MAIL_ORIGIN}}),env)).status,200);
 const sent=[];const send=async(u,o)=>{sent.push(JSON.parse(o.body));return Response.json({id:'receipt'});};await drainNotifications(env,send);await queueBirthdayGreetings(env,stamp);await drainNotifications(env,send);
 assert.equal(sent.length,1);assert.deepEqual(sent[0].to,['b@example.test']);assert.equal((await memberBirthdayCoupons(env,'a',stamp))[0].state,'available');assert.equal((await birthdayAdminStats(env)).sent,1);assert.ok((await notificationStatus(env)).notifications.every(n=>n.kind==='buyer_birthday'));sql.close();
});

test('a birthday code already in use is replaced, and long codes issued earlier still redeem',async()=>{
 const {sql,env,add}=setup(),stamp=Date.now()-1000;add('a','1990-'+months(stamp)+'-15');add('b','1990-'+months(stamp)+'-15');
 const original=crypto.getRandomValues,bytes=[0,0,0,0,0,0,0,24];let calls=0;
 sql.exec("INSERT INTO promotions(code,kind,amount,minimum,maximum,scope,target,starts,ends,quota,active) VALUES ('AAAAAAA2','fixed',1,0,1,'all','','2020','2099',1,1)");
 crypto.getRandomValues=a=>calls++?original.call(crypto,a):(a.set(bytes),a);
 let gift;try{gift=(await memberBirthdayCoupons(env,'a',stamp))[0];}finally{crypto.getRandomValues=original;}
 assert.ok(calls>1);assert.match(gift.code,/^[A-Z0-9]{8}$/);assert.notEqual(gift.code,'AAAAAAA2');
 const old='BDAY-0123456789ABCDEF0123456789ABCDEF',mine=(await memberBirthdayCoupons(env,'b',stamp))[0].code;sql.prepare('UPDATE birthday_coupon_grants SET code=? WHERE code=?').run(old,mine);sql.prepare('UPDATE promotions SET code=? WHERE code=?').run(old,mine);
 const cart=()=>({items:[{price:1000,quantity:1,category:'pen',categoryIds:['wugong']}],total:1000});
 assert.equal((await discountQuote(env,cart(),old,'b')).discount,200);await assert.rejects(()=>discountQuote(env,cart(),old,'a'),{status:409});sql.close();
});
