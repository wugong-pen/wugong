import {newCouponCode} from './coupon-code.js';
import {notificationSchema,notificationConfigured,ADMIN_EMAIL} from './order-notifications.js';
// Birthday coupons are recognised by their target; codes issued before 2027-01 also start with this prefix.
const H=8*3600000, prefix='BDAY-';
export const birthdayTarget='birthday-wugong-change';
export const birthdayCode=code=>typeof code==='string'&&code.startsWith(prefix);
export const birthdayEligible=i=>!i.categoryIds?.includes('mellowisle')&&(i.categoryIds?.includes('wugong')||i.categoryIds?.includes('change'));
const localDate=stamp=>new Date(stamp+H);
export function birthdayPeriod(stamp=Date.now()){
 const date=localDate(stamp),year=date.getUTCFullYear(),month=String(date.getUTCMonth()+1).padStart(2,'0');
 const end=new Date(date);const day=end.getUTCDate();end.setUTCDate(1);end.setUTCMonth(end.getUTCMonth()+6);const last=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate();end.setUTCDate(Math.min(day,last));
 return {year,month,starts:new Date(stamp).toISOString(),ends:new Date(end.getTime()-H).toISOString()};
}
const birthdayReady=new WeakSet();
export async function birthdaySchema(env){
 if(birthdayReady.has(env.DB))return;
 await env.DB.batch([
  env.DB.prepare('CREATE TABLE IF NOT EXISTS birthday_coupon_grants(member_id TEXT NOT NULL,year INTEGER NOT NULL,month TEXT NOT NULL,code TEXT NOT NULL UNIQUE,PRIMARY KEY(member_id,year))'),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS birthday_mail_preferences(member_id TEXT PRIMARY KEY,token TEXT NOT NULL UNIQUE,enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)))')
 ]);
 birthdayReady.add(env.DB);
}
const uuid=()=>crypto.randomUUID().replaceAll('-','');
async function issueBirthday(env,id,period){
 // A code already used by another coupon rolls the whole batch back; try again with a new one.
 for(let attempt=1;;attempt++)try{return await grantBirthday(env,id,period,newCouponCode());}catch(e){if(attempt>=3||!/UNIQUE constraint failed: promotions\.code/.test(String(e.message)))throw e;}
}
async function grantBirthday(env,id,period,code){
 await env.DB.batch([
  env.DB.prepare(`INSERT OR IGNORE INTO birthday_coupon_grants(member_id,year,month,code) SELECT id,?,?,? FROM members WHERE id=? AND active=1 AND substr(birthday,6,2)=? AND length(birthday)=10`).bind(period.year,period.month,code,id,period.month),
  env.DB.prepare(`INSERT INTO promotions(code,kind,amount,minimum,maximum,scope,target,starts,ends,quota,active) SELECT code,'percent',20,0,9007199254740991,'category',?,?,?,1,1 FROM birthday_coupon_grants WHERE member_id=? AND year=? AND code=?`).bind(birthdayTarget,period.starts,period.ends,id,period.year,code),
  env.DB.prepare('INSERT OR IGNORE INTO birthday_mail_preferences(member_id,token) SELECT member_id,? FROM birthday_coupon_grants WHERE member_id=? AND year=?').bind(uuid(),id,period.year)
 ]);
}
export async function memberBirthdayCoupons(env,id,stamp=Date.now()){
 await birthdaySchema(env);const period=birthdayPeriod(stamp);
 const row=await env.DB.prepare('SELECT id FROM members WHERE id=? AND active=1 AND substr(birthday,6,2)=? AND length(birthday)=10 AND NOT EXISTS(SELECT 1 FROM birthday_coupon_grants WHERE member_id=? AND year=?)').bind(id,period.month,id,period.year).first();
 if(row)await issueBirthday(env,id,period);
 return (await env.DB.prepare(`SELECT g.year,g.code,p.starts,p.ends,CASE WHEN p.active=0 THEN 'inactive' WHEN EXISTS(SELECT 1 FROM promotion_claims r WHERE r.code=g.code) THEN CASE WHEN EXISTS(SELECT 1 FROM promotion_claims r JOIN orders o ON o.order_number=r.order_number WHERE r.code=g.code AND o.status IN ('paid','shipped','completed')) THEN 'used' ELSE 'reserved' END WHEN p.ends<=? THEN 'expired' ELSE 'available' END AS state FROM birthday_coupon_grants g JOIN promotions p ON p.code=g.code WHERE g.member_id=? ORDER BY g.year DESC LIMIT 5`).bind(period.starts,id).all()).results;
}
const formatDate=iso=>new Date(iso).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
export function birthdayPayload(env,row){
 const site='https://wugong-pen.com',stop=`${env.MAIL_ORIGIN||site}/birthday-greetings/unsubscribe?token=${row.token}`;
 return {from:env.MAIL_FROM,to:[row.email],reply_to:ADMIN_EMAIL,subject:'WUGONG 吾鋼｜生日快樂・專屬壽星禮 / Happy Birthday',text:`親愛的會員，生日快樂！\n\n在屬於您的生日月份，吾鋼獻上最誠摯的祝福。願每一次落筆，都寫下心中的美好，讓書寫陪伴您迎接新一歲的精彩。\n\n特別為您準備生日禮：吾鋼與藏娥全品項 8 折優惠，不限消費金額。\n專屬優惠碼：${row.code}\n有效至（台灣時間）：${formatDate(row.ends)}\n每位會員每年一張，限使用一次；旅鼠宅工坊商品及運費不適用。金額折價券與會員卡優惠擇優，不重複折抵。\n登入會員中心查看優惠券：${site}/member.html#memberCoupons\n\nHappy birthday! May every stroke of your pen bring joy and beautiful memories in the year ahead. Enjoy 20% off all WUGONG and Chang’e products with no minimum spend. Your personal coupon code is ${row.code}, valid for six months until ${formatDate(row.ends)} (Taipei time). One use per member per year; Mellowisle products and shipping are excluded. Not combinable with other monetary coupons or physical membership card discounts.\n\nWUGONG 吾鋼 敬上\n\n停止生日祝賀 Email（不影響生日券）/ Stop birthday emails (your coupon remains available):\n${stop}`};
}
export async function queueBirthdayGreetings(env,stamp=Date.now()){
 // Do not issue a marketing benefit on disconnected test environments.
 if(env.APP_ENV==='staging'&&env.PAYMENTS_LIVE!=='true')return;
 const period=birthdayPeriod(stamp);await birthdaySchema(env);
 const rows=(await env.DB.prepare(`SELECT id FROM members m WHERE active=1 AND length(birthday)=10 AND substr(birthday,6,2)=? AND NOT EXISTS(SELECT 1 FROM birthday_coupon_grants g WHERE g.member_id=m.id AND g.year=?) ORDER BY id LIMIT 10`).bind(period.month,period.year).all()).results;
 for(const {id} of rows)await issueBirthday(env,id,period);
 if(!notificationConfigured(env))return;
 await notificationSchema(env);
 const recipients=(await env.DB.prepare(`SELECT g.member_id,g.code,p.ends,m.email,b.token FROM birthday_coupon_grants g JOIN promotions p ON p.code=g.code JOIN members m ON m.id=g.member_id JOIN member_email_verified v ON v.member_id=m.id JOIN birthday_mail_preferences b ON b.member_id=m.id WHERE g.year=? AND g.month=? AND m.active=1 AND b.enabled=1 AND p.active=1 AND p.ends>? AND NOT EXISTS(SELECT 1 FROM order_notifications n WHERE n.id='buyer-birthday/'||g.year||'/'||g.member_id) ORDER BY g.member_id LIMIT 10`).bind(period.year,period.month,period.starts).all()).results;
 if(recipients.length)await env.DB.batch(recipients.map(row=>env.DB.prepare('INSERT INTO order_notifications(id,payload,created_at) VALUES (?,?,?) ON CONFLICT(id) DO NOTHING').bind(`buyer-birthday/${period.year}/${row.member_id}`,JSON.stringify(birthdayPayload(env,row)),period.starts)));
}
export async function birthdayUnsubscribe(request,env){
 const url=new URL(request.url),token=url.searchParams.get('token')||'',headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
 if(!/^[a-f0-9]{32}$/.test(token))return new Response('連結無效 / Invalid link',{status:400,headers});
 if(!['GET','POST'].includes(request.method))return new Response('Method not allowed',{status:405,headers});
 await birthdaySchema(env);const row=await env.DB.prepare('SELECT enabled FROM birthday_mail_preferences WHERE token=?').bind(token).first();if(!row)return new Response('連結無效 / Invalid link',{status:404,headers});
 if(request.method==='POST'){if(request.headers.get('Origin')!==url.origin)return new Response('請由確認頁送出 / Use the confirmation page',{status:403,headers});await env.DB.prepare('UPDATE birthday_mail_preferences SET enabled=0 WHERE token=?').bind(token).run();}
 const stopped=!row.enabled||request.method==='POST';return new Response(`<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>WUGONG 生日祝賀 / Birthday greetings</title><body style="max-width:640px;margin:64px auto;padding:24px;font:18px/1.8 sans-serif"><h1>WUGONG 吾鋼</h1><h2>${stopped?'已停止生日祝賀信 / Unsubscribed':'停止生日祝賀信 / Unsubscribe'}</h2><p>不影響生日優惠券及必要訂單通知。 / Your birthday coupon and essential notices are unaffected.</p>${stopped?'':'<form method="post"><button type="submit">確認停止 / Confirm unsubscribe</button></form>'}</body></html>`,{headers});
}
export async function birthdayAdminStats(env){
 await birthdaySchema(env);await notificationSchema(env);const year=birthdayPeriod().year;
 return await env.DB.prepare(`SELECT count(*) AS issued,COALESCE(sum(CASE WHEN EXISTS(SELECT 1 FROM promotion_claims c WHERE c.code=g.code) THEN 1 ELSE 0 END),0) AS claimed,COALESCE(sum(CASE WHEN EXISTS(SELECT 1 FROM order_notifications n WHERE n.id='buyer-birthday/'||g.year||'/'||g.member_id AND n.state='sent') THEN 1 ELSE 0 END),0) AS sent FROM birthday_coupon_grants g WHERE g.year=?`).bind(year).first();
}
