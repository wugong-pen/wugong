import {couponCodeValid} from './coupon-code.js';
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
export const giftNotice='如贈品送完，將以其他贈品替代。海外替代贈品不含墨水。';
// Order brands: WUGONG and Chang'e share the gift offer; Mellowisle has its own shipping offer.
export const FIRST_GIFT_MINIMUM=500;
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
// Set up once per running instance and in one round trip: the database limits how many queries a request may send.
const firstReady=new WeakSet();
export async function firstSchema(env){
 if(firstReady.has(env.DB))return;
 await env.DB.batch([
  env.DB.prepare("CREATE TABLE IF NOT EXISTS first_purchase_codes(code TEXT PRIMARY KEY,title TEXT NOT NULL,description TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('ink','other')),region TEXT NOT NULL CHECK(region IN ('TW','overseas','all')),active INTEGER NOT NULL CHECK(active IN (0,1)),version INTEGER NOT NULL)"),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS first_purchase_redemptions(code TEXT NOT NULL REFERENCES first_purchase_codes(code),member_id TEXT NOT NULL,order_number TEXT NOT NULL UNIQUE REFERENCES orders(order_number),PRIMARY KEY(code,member_id))'),
  env.DB.prepare("CREATE TABLE IF NOT EXISTS first_purchase_settings(region TEXT PRIMARY KEY CHECK(region IN ('TW','overseas')),title TEXT NOT NULL,description TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('ink','other')),active INTEGER NOT NULL CHECK(active IN (0,1)),version INTEGER NOT NULL)"),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS first_purchase_claims(member_id TEXT PRIMARY KEY,order_number TEXT NOT NULL UNIQUE REFERENCES orders(order_number))'),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS first_purchase_gifts(order_number TEXT PRIMARY KEY REFERENCES orders(order_number),title TEXT NOT NULL,description TEXT NOT NULL,kind TEXT NOT NULL,region TEXT NOT NULL)'),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS first_purchase_phones(order_number TEXT PRIMARY KEY REFERENCES orders(order_number),phone TEXT NOT NULL)'),
  env.DB.prepare('CREATE INDEX IF NOT EXISTS first_purchase_phones_phone ON first_purchase_phones(phone)'),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS first_shipping_claims(member_id TEXT PRIMARY KEY,order_number TEXT NOT NULL UNIQUE REFERENCES orders(order_number),phone TEXT NOT NULL UNIQUE,discount INTEGER NOT NULL)'),
  env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS first_shipping_release AFTER UPDATE OF status ON orders WHEN NEW.status IN ${inactive} BEGIN DELETE FROM first_shipping_claims WHERE order_number=NEW.order_number; END`),
  // Automatic first-purchase coupons. The Mellowisle shipping coupon is the first of them; its earlier uses are carried over.
  env.DB.prepare("CREATE TABLE IF NOT EXISTS first_offers(id TEXT PRIMARY KEY,title TEXT NOT NULL,english TEXT NOT NULL DEFAULT '',description TEXT NOT NULL,english_description TEXT NOT NULL DEFAULT '',brands TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('fixed','percent','gift','shipping')),amount INTEGER NOT NULL DEFAULT 0,maximum INTEGER NOT NULL DEFAULT 0,overseas_amount INTEGER NOT NULL DEFAULT 0,minimum INTEGER NOT NULL DEFAULT 0,gift_text TEXT NOT NULL DEFAULT '',gift_kind TEXT NOT NULL DEFAULT 'other' CHECK(gift_kind IN ('ink','other')),region TEXT NOT NULL CHECK(region IN ('TW','overseas','all')),active INTEGER NOT NULL CHECK(active IN (0,1)),version INTEGER NOT NULL)"),
  env.DB.prepare("CREATE TABLE IF NOT EXISTS first_offer_claims(offer_id TEXT NOT NULL REFERENCES first_offers(id),member_id TEXT NOT NULL,order_number TEXT NOT NULL REFERENCES orders(order_number),phone TEXT NOT NULL,value INTEGER NOT NULL,PRIMARY KEY(offer_id,member_id),UNIQUE(offer_id,phone))"),
  env.DB.prepare("INSERT OR IGNORE INTO first_offers(id,title,english,description,english_description,brands,kind,overseas_amount,region,active,version) VALUES ('mellowisle-shipping','旅鼠宅工坊首購免運券','Mellowisle First-Purchase Free Shipping','首次購買旅鼠宅工坊商品，不限金額即可使用。','For your first purchase of Mellowisle products, with no minimum spend.','mellowisle','shipping',60,'all',1,1)"),
  env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS first_offer_release AFTER UPDATE OF status ON orders WHEN NEW.status IN ${inactive} BEGIN DELETE FROM first_offer_claims WHERE order_number=NEW.order_number; END`),
  env.DB.prepare(`INSERT OR IGNORE INTO first_offer_claims(offer_id,member_id,order_number,phone,value) SELECT 'mellowisle-shipping',c.member_id,c.order_number,c.phone,c.discount FROM first_shipping_claims c JOIN orders o ON o.order_number=c.order_number WHERE o.status NOT IN ${inactive}`),
  // Release eligibility atomically with cancellation; historical gift snapshots remain intact.
  env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS first_purchase_release AFTER UPDATE OF status ON orders WHEN NEW.status IN ${inactive} BEGIN DELETE FROM first_purchase_claims WHERE order_number=NEW.order_number; DELETE FROM first_purchase_redemptions WHERE order_number=NEW.order_number; END`),
  env.DB.prepare(`DELETE FROM first_purchase_claims WHERE order_number IN (SELECT order_number FROM orders WHERE status IN ${inactive})`),
  env.DB.prepare(`DELETE FROM first_purchase_redemptions WHERE order_number IN (SELECT order_number FROM orders WHERE status IN ${inactive})`)
 ]);
 // Backfill existing gift orders so changing accounts cannot bypass pre-update history.
 for(;;){const old=(await env.DB.prepare('SELECT o.order_number,o.phone,mo.shipping_country FROM first_purchase_gifts g JOIN orders o ON o.order_number=g.order_number LEFT JOIN member_orders mo ON mo.order_number=o.order_number LEFT JOIN first_purchase_phones p ON p.order_number=o.order_number WHERE p.order_number IS NULL LIMIT 100').all()).results;
  if(!old.length)break;
  await env.DB.batch(old.map(o=>env.DB.prepare('INSERT INTO first_purchase_phones(order_number,phone) VALUES (?,?) ON CONFLICT(order_number) DO NOTHING').bind(o.order_number,giftPhone(o.phone,o.shipping_country))));
 }
 firstReady.add(env.DB);
}
export async function firstSettings(env){await firstSchema(env);const saved=(await env.DB.prepare('SELECT * FROM first_purchase_settings').all()).results;return Object.values(defaults).map(d=>saved.find(s=>s.region===d.region)||{...d});}
// Cancelled/expired orders do not consume eligibility; held orders reserve it.
// Ordered items keep their brand; older snapshots without one use the product's current brand.
const brandList=ids=>{if(!ids.length||!ids.every(id=>/^[a-zA-Z0-9_-]+$/.test(id)))throw new Error('Invalid brand');return ids.map(id=>`'${id}'`).join(',');};
const fromBrands=ids=>`(EXISTS(SELECT 1 FROM json_each(item.value,'$.categoryIds') b WHERE b.value IN (${brandList(ids)}))
 OR (COALESCE(json_array_length(item.value,'$.categoryIds'),0)=0 AND EXISTS(SELECT 1 FROM product_categories pc JOIN categories k ON k.id=pc.category_id
  WHERE pc.sku=json_extract(item.value,'$.id') AND (k.id IN (${brandList(ids)}) OR k.parent IN (${brandList(ids)})))))`;
const isMellow=fromBrands(['mellowisle']);
const memberOrders=`SELECT o.status FROM member_orders mo JOIN orders o ON o.order_number=mo.order_number
 WHERE mo.member_id=? AND o.order_number!=? AND o.status NOT IN ${inactive}`;
// Snapshots whose items cannot be read still count as an earlier WUGONG / Chang'e purchase.
const previousGift=memberOrders+` AND CASE WHEN json_valid(o.items) THEN
   CASE WHEN json_type(o.items)='array' AND json_array_length(o.items)>0
   THEN EXISTS(SELECT 1 FROM json_each(o.items) AS item WHERE CASE WHEN item.type='object' THEN NOT ${isMellow} ELSE 1 END)
   ELSE 1 END
 ELSE 1 END`;
const previousBrands=ids=>memberOrders+` AND CASE WHEN json_valid(o.items) THEN
   CASE WHEN json_type(o.items)='array' THEN EXISTS(SELECT 1 FROM json_each(o.items) AS item WHERE CASE WHEN item.type='object' THEN ${fromBrands(ids)} ELSE 0 END) ELSE 0 END
 ELSE 0 END`;
const paidFirst=" ORDER BY CASE WHEN o.status IN ('paid','test_paid','shipped','completed') THEN 0 ELSE 1 END LIMIT 1";
const purchasedStatuses=['paid','test_paid','shipped','completed'];
async function memberGiftState(env,member){
 const claim=await env.DB.prepare('SELECT o.status FROM first_purchase_claims c JOIN orders o ON o.order_number=c.order_number WHERE c.member_id=?').bind(member).first();
 if(claim)return claim.status==='completed'?'used':'reserved';
 const previous=await env.DB.prepare(previousGift+paidFirst).bind(member,'').first();
 return previous?(purchasedStatuses.includes(previous.status)?'ineligible':'reserved'):'available';
}
const offerBrands=o=>o.brands.split(',');
async function offerState(env,offer,member){
 const claim=await env.DB.prepare('SELECT o.status FROM first_offer_claims c JOIN orders o ON o.order_number=c.order_number WHERE c.offer_id=? AND c.member_id=?').bind(offer.id,member).first();
 if(claim)return claim.status==='completed'?'used':'reserved';
 const previous=await env.DB.prepare(previousBrands(offerBrands(offer))+paidFirst).bind(member,'').first();
 return previous?(purchasedStatuses.includes(previous.status)?'ineligible':'reserved'):'available';
}
const publicOffer=o=>({id:o.id,title:o.title,english:o.english,description:o.description,englishDescription:o.english_description,kind:o.kind,amount:o.amount,overseasAmount:o.overseas_amount,gift:o.gift_text,region:o.region});
// Every active coupon whose brands are in the cart, with the reason when it cannot be used. The phone is checked once it is entered.
export async function firstOffers(env,q,member,country,phone=''){
 await firstSchema(env);const result=[];
 for(const offer of (await env.DB.prepare('SELECT * FROM first_offers WHERE active=1 ORDER BY id').all()).results){
  const lines=q.items.map((item,i)=>offerBrands(offer).some(b=>item.categoryIds?.includes(b))?q.lineNet?.[i]??item.price*item.quantity:null).filter(n=>n!==null);
  if(!lines.length)continue;
  const entry={offer,applied:false,value:0,net:Math.floor(lines.reduce((a,b)=>a+b,0)+1e-6),reason:null};result.push(entry);
  if(!country){entry.reason='country';continue;}
  if(offer.region!=='all'&&offer.region!==(country==='TW'?'TW':'overseas')||offer.kind==='gift'&&offer.gift_kind==='ink'&&country!=='TW'){entry.reason='region';continue;}
  if(entry.net<offer.minimum){entry.reason='minimum';continue;}
  const state=await offerState(env,offer,member);if(state!=='available'){entry.reason=state;continue;}
  const normalized=phone?giftPhone(phone,country):'';
  if(phone&&!normalized)fail(400,'請填寫完整收件電話；海外電話建議使用 +國碼格式');
  if(normalized&&await env.DB.prepare('SELECT 1 FROM first_offer_claims WHERE offer_id=? AND phone=?').bind(offer.id,normalized).first()){entry.reason='phone';continue;}
  entry.applied=true;entry.reason=normalized?null:'enterPhone';
 }
 // Money off comes before shipping is worked out; the goods never drop below NT$1.
 q.firstDiscount=0;
 for(const e of result.filter(e=>e.applied&&['fixed','percent'].includes(e.offer.kind))){
  e.value=Math.max(0,Math.min(e.net,q.total-1,e.offer.kind==='fixed'?e.offer.amount:Math.floor(e.net*e.offer.amount/100),e.offer.maximum||Infinity));
  if(!e.value)e.applied=false;q.total-=e.value;q.firstDiscount+=e.value;
 }
 return result;
}
export const appliedOffers=list=>list.filter(e=>e.applied&&(e.value>0||e.offer.kind==='gift'));
export const publicOffers=list=>appliedOffers(list).map(e=>({...publicOffer(e.offer),value:e.value}));
export const offerNote=e=>'\n首購券「'+e.offer.title+'」：'+(e.offer.kind==='gift'?'贈送 '+e.offer.gift_text:(e.offer.kind==='shipping'?'折抵運費':'折抵')+' NT$'+e.value);
export function firstOfferStatements(env,list,member,order,phone){return appliedOffers(list).flatMap(({offer,value})=>{if(!phone)fail(400,'首購免運券需要完整收件電話');return[
 env.DB.prepare('INSERT INTO catalog_checks(ok) SELECT CASE WHEN NOT EXISTS('+previousBrands(offerBrands(offer))+') THEN 1 ELSE 0 END').bind(member,order),
 env.DB.prepare('INSERT INTO catalog_checks(ok) SELECT CASE WHEN EXISTS(SELECT 1 FROM first_offers WHERE id=? AND version=? AND active=1) THEN 1 ELSE 0 END').bind(offer.id,offer.version),
 env.DB.prepare('INSERT INTO first_offer_claims(offer_id,member_id,order_number,phone,value) VALUES (?,?,?,?,?)').bind(offer.id,member,order,phone,value)
];});}
export async function memberFirstGifts(env,member){
 const settings=await firstSettings(env),state=await memberGiftState(env,member);
 const automatic=[];for(const o of (await env.DB.prepare('SELECT * FROM first_offers WHERE active=1 ORDER BY id').all()).results)automatic.push({...publicOffer(o),state:await offerState(env,o,member)});
 return {state,automatic,offers:settings.map(({region,title,description,active})=>({region,title,description,active:!!active}))};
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
 if(url.pathname==='/api/admin/first-offers')return manageFirstOffers(request,env,m,body);
 if(url.pathname==='/api/admin/first-coupons')return manageFirstCodes(request,env,m,body);
 if(url.pathname!=='/api/admin/first-purchase')return null;
 if(request.method==='GET')return{settings:await firstSettings(env)};
 if(request.method!=='POST')return null;
 const d=await body(request);if(!['TW','overseas'].includes(d.region)||!['ink','other'].includes(d.kind)||![0,1].includes(d.active)||!Number.isSafeInteger(d.version)||d.version<0)fail(400,'請確認首購優惠券設定');
 for(const [key,max]of [['title',100],['description',500]])if(typeof d[key]!=='string'||!d[key].trim()||d[key].length>max)fail(400,'請填寫優惠券名稱及贈品說明');
 if(d.region==='overseas'&&d.kind==='ink')fail(400,'海外首購贈品不能設定為墨水');
 if(d.active){const clash=(await env.DB.prepare('SELECT title,brands FROM first_offers WHERE active=1').all()).results.find(o=>offerBrands(o).some(b=>giftBrands.includes(b)));if(clash)fail(409,'吾鋼／藏娥已有啟用中的首購券「'+clash.title+'」，請先停用，避免同一品牌重複優惠');}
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
 const code=d.code.toUpperCase();if(code.startsWith('BDAY-'))fail(400,'生日券代碼由系統保留');if(d.version===0&&!couponCodeValid(code))fail(400,'首購券代碼須為 8 碼大寫英文字母與數字');const old=await env.DB.prepare('SELECT * FROM first_purchase_codes WHERE code=?').bind(code).first();if((old?.version||0)!==d.version)fail(409,'首購券已更新，請重新載入');
 if(await env.DB.prepare('SELECT 1 FROM promotions WHERE code=?').bind(code).first())fail(400,'此代碼已用於一般優惠券，請使用不同代碼');
 const next={code,title:d.title.trim(),description:d.description.trim(),region:d.region,kind:d.kind,active:d.active,version:d.version+1};
 const stmt=old?env.DB.prepare('UPDATE first_purchase_codes SET title=?,description=?,region=?,kind=?,active=?,version=version+1 WHERE code=? AND version=?').bind(next.title,next.description,d.region,d.kind,d.active,code,d.version):env.DB.prepare('INSERT INTO first_purchase_codes(title,description,region,kind,active,code,version) VALUES (?,?,?,?,?,?,1)').bind(next.title,next.description,d.region,d.kind,d.active,code);
 await env.DB.batch([stmt,env.DB.prepare('INSERT INTO catalog_checks(ok) SELECT CASE WHEN changes()=1 THEN 1 ELSE 0 END'),env.DB.prepare('INSERT INTO commerce_audit VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),m.id,'coupon.first-code',code,JSON.stringify(old||null),JSON.stringify(next),'首購專用券新增／修改',new Date().toISOString())]);return{coupon:next};
}
// The automatic gift covers WUGONG and Chang'e. One brand may have only one active first-purchase benefit.
const giftBrands=['wugong','change'];
async function manageFirstOffers(request,env,m,body){
 await firstSchema(env);
 if(request.method==='GET')return{offers:(await env.DB.prepare("SELECT f.*,(SELECT count(*) FROM first_offer_claims c JOIN orders o ON o.order_number=c.order_number WHERE c.offer_id=f.id AND o.status='completed') AS used,(SELECT count(*) FROM first_offer_claims c JOIN orders o ON o.order_number=c.order_number WHERE c.offer_id=f.id AND o.status!='completed') AS reserved FROM first_offers f ORDER BY f.active DESC,f.id").all()).results.map(o=>({...o,brands:offerBrands(o)}))};
 if(request.method!=='POST')return null;
 const d=await body(request),words=(key,max,need)=>{const v=d[key]??'';if(typeof v!=='string'||v.length>max||need&&!v.trim())fail(400,'請填寫首購券名稱與說明');return v.trim();},whole=(key,min,max)=>{const v=d[key]??0;if(!Number.isSafeInteger(v)||v<min||v>max)fail(400,'請確認首購券金額或百分比');return v;};
 const known=(await env.DB.prepare('SELECT id FROM categories WHERE parent IS NULL').all()).results.map(r=>r.id),brands=Array.isArray(d.brands)?[...new Set(d.brands)]:[];
 if(!brands.length||!brands.every(b=>known.includes(b)))fail(400,'請至少勾選一個適用品牌');
 if(!['fixed','percent','gift','shipping'].includes(d.kind)||!['TW','overseas','all'].includes(d.region)||![0,1].includes(d.active))fail(400,'請確認折抵方式、收件地區與狀態');
 const old=d.id?await env.DB.prepare('SELECT * FROM first_offers WHERE id=?').bind(String(d.id)).first():null;if(d.id&&!old)fail(404,'找不到首購券');
 if((old?.version||0)!==(d.version||0))fail(409,'首購券已更新，請重新載入');
 const money=['fixed','percent'].includes(d.kind),next={id:old?.id||'first-'+crypto.randomUUID(),title:words('title',100,true),english:words('english',100),description:words('description',300,true),english_description:words('english_description',500),brands:known.filter(b=>brands.includes(b)).join(','),kind:d.kind,
  amount:money?whole('amount',1,d.kind==='percent'?99:10000000):0,maximum:d.kind==='percent'?whole('maximum',0,10000000):0,overseas_amount:d.kind==='shipping'?whole('overseas_amount',d.region==='TW'?0:1,100000):0,minimum:whole('minimum',0,10000000),
  gift_text:d.kind==='gift'?words('gift_text',300,true):'',gift_kind:d.kind==='gift'&&d.gift_kind==='ink'?'ink':'other',region:d.region,active:d.active,version:(old?.version||0)+1};
 if(next.gift_kind==='ink'&&next.region!=='TW')fail(400,'墨水贈品僅寄送台灣，收件地區請選台灣');
 if(next.active){
  const clash=(await env.DB.prepare('SELECT title,brands FROM first_offers WHERE active=1 AND id!=?').bind(next.id).all()).results.find(o=>offerBrands(o).some(b=>brands.includes(b)));
  if(clash)fail(409,'所選品牌已有啟用中的首購券「'+clash.title+'」，請先停用，避免同一品牌重複優惠');
  if(brands.some(b=>giftBrands.includes(b))&&(await firstSettings(env)).some(x=>x.active))fail(409,'吾鋼／藏娥目前使用「吾鋼・藏娥首購贈品設定」，請先將台灣與海外的贈品設為暫停，再啟用此券');
 }
 const keys=Object.keys(next),stmt=old?env.DB.prepare('UPDATE first_offers SET '+keys.slice(1).map(k=>k+'=?').join(',')+' WHERE id=? AND version=?').bind(...keys.slice(1).map(k=>next[k]),next.id,old.version):env.DB.prepare('INSERT INTO first_offers('+keys.join(',')+') VALUES ('+keys.map(()=>'?').join(',')+')').bind(...keys.map(k=>next[k]));
 await env.DB.batch([stmt,env.DB.prepare('INSERT INTO catalog_checks(ok) SELECT CASE WHEN changes()=1 THEN 1 ELSE 0 END'),env.DB.prepare('INSERT INTO commerce_audit VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),m.id,'coupon.first-offer',next.id,JSON.stringify(old),JSON.stringify(next),'首購券新增／修改',new Date().toISOString())]);return{offer:next};
}
