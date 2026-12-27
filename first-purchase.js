const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
export const giftNotice='如贈品送完，將以其他贈品替代。海外替代贈品不含墨水。';
// Order brands: WUGONG and Chang'e share the gift offer; Mellowisle has its own shipping offer.
export const FIRST_GIFT_MINIMUM=500,FIRST_SHIPPING_OVERSEAS=60;
const mellowItem=i=>!!i.categoryIds?.includes('mellowisle');
const giftItem=i=>!mellowItem(i)&&!!(i.categoryIds?.includes('wugong')||i.categoryIds?.includes('change'));
// Gift-brand merchandise after coupon and membership-card discounts, before shipping.
export function firstGiftAmount(q){
 const gross=q.items.filter(giftItem).reduce((n,i)=>n+i.price*i.quantity,0);
 return Math.max(0,q.memberCard?Math.min(gross,q.memberCard.qualifyingAmount-(q.memberCardDiscount||0)):gross);
}
const inactive="('cancelled','expired','payment_failed')";
// Local numbers use the shipping country. Explicit international numbers retain their country code.
export function giftPhone(value,country){
 if(typeof value!=='string')return '';
 let phone=value.normalize('NFKC').trim().replace(/[\s().-]/g,'');
 if(!/^\+?\d{7,15}$/.test(phone))return '';
 if(phone.startsWith('00'))phone='+'+phone.slice(2);
 const prefix={TW:'886',JP:'81',KR:'82',US:'1',CA:'1',SG:'65',HK:'852',MO:'853',CN:'86',GB:'44',AU:'61',NZ:'64',DE:'49',FR:'33'}[country];
 if(!phone.startsWith('+')){
  if(!prefix)return '';
  if(prefix==='1')phone='+'+(phone.length===11&&phone.startsWith('1')?phone:'1'+phone);
  else if(phone.startsWith(prefix)&&phone.length>({SG:8,HK:8,MO:8}[country]||10))phone='+'+phone;
  else phone='+'+prefix+phone.replace(/^0/,'');
 }
 phone=phone.replace(/^\+(886|81|82|44|61|64|49|33)0/,'+$1');
 return /^\+[1-9]\d{6,14}$/.test(phone)?phone:'';
}
const defaults={TW:{region:'TW',title:'吾鋼・藏娥首購贈品券',description:'wugong 墨水一瓶',kind:'ink',active:1,version:0},overseas:{region:'overseas',title:'吾鋼・藏娥首購贈品券',description:'藏娥筆記本一本',kind:'other',active:1,version:0}};
export async function firstSchema(env){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS first_purchase_codes(code TEXT PRIMARY KEY,title TEXT NOT NULL,description TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('ink','other')),region TEXT NOT NULL CHECK(region IN ('TW','overseas','all')),active INTEGER NOT NULL CHECK(active IN (0,1)),version INTEGER NOT NULL)").run();
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS first_purchase_redemptions(code TEXT NOT NULL REFERENCES first_purchase_codes(code),member_id TEXT NOT NULL,order_number TEXT NOT NULL UNIQUE REFERENCES orders(order_number),PRIMARY KEY(code,member_id))').run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS first_purchase_settings(region TEXT PRIMARY KEY CHECK(region IN ('TW','overseas')),title TEXT NOT NULL,description TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('ink','other')),active INTEGER NOT NULL CHECK(active IN (0,1)),version INTEGER NOT NULL)").run();
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS first_purchase_claims(member_id TEXT PRIMARY KEY,order_number TEXT NOT NULL UNIQUE REFERENCES orders(order_number))').run();
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS first_purchase_gifts(order_number TEXT PRIMARY KEY REFERENCES orders(order_number),title TEXT NOT NULL,description TEXT NOT NULL,kind TEXT NOT NULL,region TEXT NOT NULL)').run();
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS first_purchase_phones(order_number TEXT PRIMARY KEY REFERENCES orders(order_number),phone TEXT NOT NULL)').run();
 await env.DB.prepare('CREATE INDEX IF NOT EXISTS first_purchase_phones_phone ON first_purchase_phones(phone)').run();
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS first_shipping_claims(member_id TEXT PRIMARY KEY,order_number TEXT NOT NULL UNIQUE REFERENCES orders(order_number),phone TEXT NOT NULL UNIQUE,discount INTEGER NOT NULL)').run();
 await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS first_shipping_release AFTER UPDATE OF status ON orders WHEN NEW.status IN ${inactive} BEGIN DELETE FROM first_shipping_claims WHERE order_number=NEW.order_number; END`).run();
 // Release eligibility atomically with cancellation; historical gift snapshots remain intact.
 await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS first_purchase_release AFTER UPDATE OF status ON orders WHEN NEW.status IN ${inactive} BEGIN DELETE FROM first_purchase_claims WHERE order_number=NEW.order_number; DELETE FROM first_purchase_redemptions WHERE order_number=NEW.order_number; END`).run();
 await env.DB.batch([
  env.DB.prepare(`DELETE FROM first_purchase_claims WHERE order_number IN (SELECT order_number FROM orders WHERE status IN ${inactive})`),
  env.DB.prepare(`DELETE FROM first_purchase_redemptions WHERE order_number IN (SELECT order_number FROM orders WHERE status IN ${inactive})`)
 ]);
 // Backfill existing gift orders so changing accounts cannot bypass pre-update history.
 for(;;){const old=(await env.DB.prepare('SELECT o.order_number,o.phone,mo.shipping_country FROM first_purchase_gifts g JOIN orders o ON o.order_number=g.order_number LEFT JOIN member_orders mo ON mo.order_number=o.order_number LEFT JOIN first_purchase_phones p ON p.order_number=o.order_number WHERE p.order_number IS NULL LIMIT 100').all()).results;
  if(!old.length)break;
  await env.DB.batch(old.map(o=>env.DB.prepare('INSERT INTO first_purchase_phones(order_number,phone) VALUES (?,?) ON CONFLICT(order_number) DO NOTHING').bind(o.order_number,giftPhone(o.phone,o.shipping_country))));
 }
}
export async function firstSettings(env){await firstSchema(env);const saved=(await env.DB.prepare('SELECT * FROM first_purchase_settings').all()).results;return Object.values(defaults).map(d=>saved.find(s=>s.region===d.region)||{...d});}
// Cancelled/expired orders do not consume eligibility; held orders reserve it.
// Ordered items keep their brand; older snapshots without one use the product's current brand.
const isMellow=`(EXISTS(SELECT 1 FROM json_each(item.value,'$.categoryIds') b WHERE b.value='mellowisle')
 OR (COALESCE(json_array_length(item.value,'$.categoryIds'),0)=0 AND EXISTS(SELECT 1 FROM product_categories pc JOIN categories k ON k.id=pc.category_id
  WHERE pc.sku=json_extract(item.value,'$.id') AND 'mellowisle' IN (k.id,k.parent))))`;
const memberOrders=`SELECT o.status FROM member_orders mo JOIN orders o ON o.order_number=mo.order_number
 WHERE mo.member_id=? AND o.order_number!=? AND o.status NOT IN ${inactive}`;
// Snapshots whose items cannot be read still count as an earlier WUGONG / Chang'e purchase.
const previousGift=memberOrders+` AND CASE WHEN json_valid(o.items) THEN
   CASE WHEN json_type(o.items)='array' AND json_array_length(o.items)>0
   THEN EXISTS(SELECT 1 FROM json_each(o.items) AS item WHERE CASE WHEN item.type='object' THEN NOT ${isMellow} ELSE 1 END)
   ELSE 1 END
 ELSE 1 END`;
const previousMellow=memberOrders+` AND CASE WHEN json_valid(o.items) THEN
   CASE WHEN json_type(o.items)='array' THEN EXISTS(SELECT 1 FROM json_each(o.items) AS item WHERE CASE WHEN item.type='object' THEN ${isMellow} ELSE 0 END) ELSE 0 END
 ELSE 0 END`;
const paidFirst=" ORDER BY CASE WHEN o.status IN ('paid','test_paid','shipped','completed') THEN 0 ELSE 1 END LIMIT 1";
const purchasedStatuses=['paid','test_paid','shipped','completed'];
async function memberGiftState(env,member){
 const claim=await env.DB.prepare('SELECT o.status FROM first_purchase_claims c JOIN orders o ON o.order_number=c.order_number WHERE c.member_id=?').bind(member).first();
 if(claim)return claim.status==='completed'?'used':'reserved';
 const previous=await env.DB.prepare(previousGift+paidFirst).bind(member,'').first();
 return previous?(purchasedStatuses.includes(previous.status)?'ineligible':'reserved'):'available';
}
async function memberShippingState(env,member){
 const claim=await env.DB.prepare('SELECT o.status FROM first_shipping_claims c JOIN orders o ON o.order_number=c.order_number WHERE c.member_id=?').bind(member).first();
 if(claim)return claim.status==='completed'?'used':'reserved';
 const previous=await env.DB.prepare(previousMellow+paidFirst).bind(member,'').first();
 return previous?(purchasedStatuses.includes(previous.status)?'ineligible':'reserved'):'available';
}
// Applied automatically: free Taiwan delivery, or NT$60 off overseas delivery. The phone is checked once it is entered.
export async function firstShippingDetails(env,items,member,country,phone=''){
 if(!items.some(mellowItem))return {offer:false,reason:'brand'};
 if(!country)return {offer:false,reason:'country'};
 await firstSchema(env);const state=await memberShippingState(env,member);
 if(state!=='available')return {offer:false,reason:state};
 const normalized=phone?giftPhone(phone,country):'';
 if(phone&&!normalized)fail(400,'請填寫完整收件電話；海外電話建議使用 +國碼格式');
 if(normalized&&await env.DB.prepare('SELECT 1 FROM first_shipping_claims WHERE phone=?').bind(normalized).first())return {offer:false,reason:'phone'};
 return {offer:true,reason:normalized?null:'enterPhone'};
}
export function firstShippingStatements(env,discount,member,order,phone){if(!discount)return[];if(!phone)fail(400,'首購免運券需要完整收件電話');return[
 env.DB.prepare('INSERT INTO catalog_checks(ok) SELECT CASE WHEN NOT EXISTS('+previousMellow+') THEN 1 ELSE 0 END').bind(member,order),
 env.DB.prepare('INSERT INTO first_shipping_claims(member_id,order_number,phone,discount) VALUES (?,?,?,?)').bind(member,order,phone,discount)
];}
export async function memberFirstGifts(env,member){
 const settings=await firstSettings(env),state=await memberGiftState(env,member);
 return {state,shippingState:await memberShippingState(env,member),offers:settings.map(({region,title,description,active})=>({region,title,description,active:!!active}))};
}
export async function firstGiftDetails(env,q,member,country,code='',phone=''){
 if(typeof code!=='string'||code.length>40)fail(400,'請確認首購券代碼');code=code.trim().toUpperCase();
 const eligible=q.items.some(giftItem),enough=firstGiftAmount(q)>=FIRST_GIFT_MINIMUM;
 if(!country||!enough){
  if(code)fail(400,'首購券須選擇收件國家，且吾鋼與藏娥商品折扣後合計滿 NT$500');
  return {gift:null,reason:!eligible?'brand':!enough?'minimum':'country'};
 }
 const settings=await firstSettings(env),normalized=phone?giftPhone(phone,country):'';
 if(phone&&!normalized)fail(400,'請填寫完整收件電話；海外電話建議使用 +國碼格式');
 const state=await memberGiftState(env,member);
 if(state!=='available'){if(code)fail(409,'首購優惠僅適用首次購買吾鋼或藏娥商品，且每位會員限一次');return {gift:null,reason:state};}
 if(normalized&&await env.DB.prepare(`SELECT 1 FROM first_purchase_phones p JOIN orders o ON o.order_number=p.order_number WHERE p.phone=? AND o.status NOT IN ${inactive}`).bind(normalized).first()){if(code)fail(409,'此電話的首購贈品已領取或由其他訂單保留，每支電話限一次');return {gift:null,reason:'phone'};}
 if(code){const c=await env.DB.prepare('SELECT * FROM first_purchase_codes WHERE code=?').bind(code).first();if(!c||!c.active)fail(409,'首購券不存在或已停用');if(c.region!=='all'&&c.region!==(country==='TW'?'TW':'overseas'))fail(400,'此首購券不適用目前收件國家');if(c.kind==='ink'&&country!=='TW')fail(400,'墨水贈品僅寄送台灣');if(await env.DB.prepare('SELECT 1 FROM first_purchase_redemptions WHERE code=? AND member_id=?').bind(code,member).first())fail(409,'此首購券已使用或保留中');return {gift:c,reason:normalized?null:'enterPhone'};}
 const s=settings.find(s=>s.region===(country==='TW'?'TW':'overseas'));
 return s.active?{gift:s,reason:normalized?null:'enterPhone'}:{gift:null,reason:'disabled'};
}
export async function firstGiftQuote(...args){
 return (await firstGiftDetails(...args)).gift;
}
export const firstGiftKey=gift=>gift?(gift.code?'code:'+gift.code:'region:'+gift.region)+'@'+gift.version:'';
export function firstGiftStatements(env,gift,member,order,phone){if(!gift)return[];if(!phone)fail(400,'首購贈品需要完整收件電話');return[
 env.DB.prepare('INSERT INTO catalog_checks(ok) SELECT CASE WHEN NOT EXISTS('+previousGift+') THEN 1 ELSE 0 END').bind(member,order),
 env.DB.prepare(`INSERT INTO catalog_checks(ok) SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM first_purchase_phones p JOIN orders o ON o.order_number=p.order_number WHERE p.phone=? AND o.status NOT IN ${inactive}) THEN 1 ELSE 0 END`).bind(phone),
 env.DB.prepare('INSERT INTO first_purchase_phones(order_number,phone) VALUES (?,?)').bind(order,phone),
 ...(gift.code?[env.DB.prepare('INSERT INTO catalog_checks(ok) SELECT CASE WHEN EXISTS(SELECT 1 FROM first_purchase_codes WHERE code=? AND version=? AND active=1) THEN 1 ELSE 0 END').bind(gift.code,gift.version),env.DB.prepare('INSERT INTO first_purchase_redemptions(code,member_id,order_number) VALUES (?,?,?)').bind(gift.code,member,order)]:[env.DB.prepare("INSERT INTO catalog_checks(ok) SELECT CASE WHEN (?=0 AND NOT EXISTS(SELECT 1 FROM first_purchase_settings WHERE region=?)) OR EXISTS(SELECT 1 FROM first_purchase_settings WHERE region=? AND version=? AND active=1) THEN 1 ELSE 0 END").bind(gift.version,gift.region,gift.region,gift.version)]),
 env.DB.prepare('INSERT INTO first_purchase_claims(member_id,order_number) VALUES (?,?)').bind(member,order),
 env.DB.prepare('INSERT INTO first_purchase_gifts(order_number,title,description,kind,region) VALUES (?,?,?,?,?)').bind(order,gift.title,gift.description,gift.kind,gift.region)
];}
export async function firstGiftForOrder(env,order){try{const gift=await env.DB.prepare(`SELECT g.title,g.description,g.kind,CASE WHEN o.status='completed' THEN 'received' WHEN o.status IN ${inactive} THEN 'released' ELSE 'reserved' END AS state FROM first_purchase_gifts g JOIN orders o ON o.order_number=g.order_number WHERE g.order_number=?`).bind(order).first();return gift?{...gift,notice:giftNotice}:null;}catch(e){if(!e.message.includes('no such table'))throw e;return null;}}
export async function manageFirstGift(request,env,url,m,body){
 if(url.pathname==='/api/admin/first-coupons')return manageFirstCodes(request,env,m,body);
 if(url.pathname!=='/api/admin/first-purchase')return null;
 if(request.method==='GET')return{settings:await firstSettings(env)};
 if(request.method!=='POST')return null;
 const d=await body(request);if(!['TW','overseas'].includes(d.region)||!['ink','other'].includes(d.kind)||![0,1].includes(d.active)||!Number.isSafeInteger(d.version)||d.version<0)fail(400,'請確認首購優惠券設定');
 for(const [key,max]of [['title',100],['description',500]])if(typeof d[key]!=='string'||!d[key].trim()||d[key].length>max)fail(400,'請填寫優惠券名稱及贈品說明');
 if(d.region==='overseas'&&d.kind==='ink')fail(400,'海外首購贈品不能設定為墨水');
 const old=(await firstSettings(env)).find(s=>s.region===d.region);if(old.version!==d.version)fail(409,'首購優惠券已更新，請重新載入');
 const next={region:d.region,title:d.title.trim(),description:d.description.trim(),kind:d.kind,active:d.active,version:d.version+1};
 const stmt=d.version===0?env.DB.prepare('INSERT INTO first_purchase_settings(region,title,description,kind,active,version) VALUES (?,?,?,?,?,1) ON CONFLICT(region) DO NOTHING').bind(d.region,next.title,next.description,d.kind,d.active):env.DB.prepare('UPDATE first_purchase_settings SET title=?,description=?,kind=?,active=?,version=version+1 WHERE region=? AND version=?').bind(next.title,next.description,d.kind,d.active,d.region,d.version);
 await env.DB.batch([stmt,env.DB.prepare('INSERT INTO catalog_checks(ok) SELECT CASE WHEN changes()=1 THEN 1 ELSE 0 END'),env.DB.prepare('INSERT INTO commerce_audit VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),m.id,'coupon.first-purchase',d.region,JSON.stringify(old),JSON.stringify(next),'首購贈品優惠券設定',new Date().toISOString())]);return{setting:next};
}

async function manageFirstCodes(request,env,m,body){
 await firstSchema(env);
 if(request.method==='GET')return{coupons:(await env.DB.prepare("SELECT c.*,(SELECT count(*) FROM first_purchase_redemptions r JOIN orders o ON o.order_number=r.order_number WHERE r.code=c.code AND o.status NOT IN ('cancelled','expired','payment_failed')) AS used,(SELECT count(*) FROM first_purchase_redemptions r JOIN orders o ON o.order_number=r.order_number WHERE r.code=c.code AND o.status='completed') AS received,(SELECT count(*) FROM first_purchase_redemptions r JOIN orders o ON o.order_number=r.order_number WHERE r.code=c.code AND o.status NOT IN ('cancelled','expired','payment_failed','completed')) AS reserved FROM first_purchase_codes c ORDER BY code LIMIT 500").all()).results};
 if(request.method!=='POST')return null;
 const d=await body(request);if(typeof d.code!=='string'||!/^[-A-Za-z0-9_]{1,40}$/.test(d.code)||!['TW','overseas','all'].includes(d.region)||!['ink','other'].includes(d.kind)||![0,1].includes(d.active)||!Number.isSafeInteger(d.version)||d.version<0)fail(400,'請確認首購券代碼、收件地區與設定');
 for(const [key,max]of [['title',100],['description',500]])if(typeof d[key]!=='string'||!d[key].trim()||d[key].length>max)fail(400,'請填寫優惠券名稱及贈品說明');
 if(d.kind==='ink'&&d.region!=='TW')fail(400,'墨水首購券只能設定為台灣收件');
 const code=d.code.toUpperCase();if(code.startsWith('BDAY-'))fail(400,'生日券代碼由系統保留');const old=await env.DB.prepare('SELECT * FROM first_purchase_codes WHERE code=?').bind(code).first();if((old?.version||0)!==d.version)fail(409,'首購券已更新，請重新載入');
 if(await env.DB.prepare('SELECT 1 FROM promotions WHERE code=?').bind(code).first())fail(400,'此代碼已用於一般優惠券，請使用不同代碼');
 const next={code,title:d.title.trim(),description:d.description.trim(),region:d.region,kind:d.kind,active:d.active,version:d.version+1};
 const stmt=old?env.DB.prepare('UPDATE first_purchase_codes SET title=?,description=?,region=?,kind=?,active=?,version=version+1 WHERE code=? AND version=?').bind(next.title,next.description,d.region,d.kind,d.active,code,d.version):env.DB.prepare('INSERT INTO first_purchase_codes(title,description,region,kind,active,code,version) VALUES (?,?,?,?,?,?,1)').bind(next.title,next.description,d.region,d.kind,d.active,code);
 await env.DB.batch([stmt,env.DB.prepare('INSERT INTO catalog_checks(ok) SELECT CASE WHEN changes()=1 THEN 1 ELSE 0 END'),env.DB.prepare('INSERT INTO commerce_audit VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),m.id,'coupon.first-code',code,JSON.stringify(old||null),JSON.stringify(next),'首購專用券新增／修改',new Date().toISOString())]);return{coupon:next};
}
