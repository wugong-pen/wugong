import {memberBirthdayCoupons,birthdaySchema,birthdayCode,birthdayEligible,birthdayTarget,birthdayAdminStats} from './birthday-coupons.js';
import {couponCodeValid} from './coupon-code.js';
import {bundleRecipes,nibSchema} from './product-bundles.js';
import {manageShipping} from './shipping.js';
import {manageFirstGift,firstSchema} from './first-purchase.js';
import {youtubeId} from './content-model.js';
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const num=(v,min,max)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail(400,'數字範圍不正確');return v;};
const text=(v,max=200)=>{if(typeof v!=='string'||v.length>max)fail(400,'文字格式不正確');return v.trim();};
const check=env=>env.DB.prepare('INSERT INTO catalog_checks(ok) SELECT CASE WHEN changes()=1 THEN 1 ELSE 0 END');
const audit=(env,m,action,target,before,after)=>env.DB.prepare('INSERT INTO commerce_audit VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),m.id,action,target,JSON.stringify(before),JSON.stringify(after),'模組管理',new Date().toISOString());
export function youtube(value){return value?youtubeId(value):'';}
// Several brands are stored as category scope with target "brands:a,b"; category codes never contain a colon.
const brandPrefix='brands:';
// Guides titled with a nib name follow it; a note in brackets, such as another name for the nib, stays.
async function nibGuideUpdates(env,previous,name,english){
 let rows=[];try{rows=(await env.DB.prepare('SELECT id,data,version FROM nib_guides').all()).results;}catch(e){if(!String(e.message).includes('no such table: nib_guides'))throw e;}
 const updates=[];
 for(const row of rows){
  const data=JSON.parse(row.data),title=data.zh.name,exact=title===previous;if(!exact&&!['（','('].some(b=>title.startsWith(previous+b)))continue;
  const note=title.slice(previous.length),next=name+note;
  const zh=exact||name===previous?name+note:note.slice(1,-1)===name||next.length>100?name:next,en=english&&(exact||!data.en.name)?english:data.en.name;
  if(zh!==title||en!==data.en.name)updates.push({id:row.id,version:row.version,data:JSON.stringify({...data,zh:{...data.zh,name:zh},en:{...data.en,name:en}})});
 }
 return updates;
}
const couponBrands=c=>c.scope==='category'&&c.target.startsWith(brandPrefix)?c.target.slice(brandPrefix.length).split(','):null;
const brandRows=async env=>(await env.DB.prepare('SELECT id,name FROM categories WHERE parent IS NULL ORDER BY CASE id WHEN \'wugong\' THEN 0 WHEN \'change\' THEN 1 WHEN \'mellowisle\' THEN 2 ELSE 3 END,id').all()).results;
// Limited-time offer items take no coupon or membership-card discount; the first-purchase offers are separate.
const onSale=i=>!!i.originalPrice;
const couponItem=(c,i)=>!onSale(i)&&couponMatch(c,i);
const couponMatch=(c,i)=>c.target===birthdayTarget?birthdayEligible(i):couponBrands(c)?couponBrands(c).some(b=>i.categoryIds?.includes(b)):c.scope==='all'||(c.scope==='family'?i.family===c.target:(i.category===c.target||i.categoryIds?.includes(c.target)));
export async function discountQuote(env,q,code,member){
 q.subtotal=q.total;q.discount=0;q.coupon=null;if(!code)return q;
 code=text(code,40).toUpperCase();await firstSchema(env);if(await env.DB.prepare('SELECT 1 FROM first_purchase_codes WHERE code=?').bind(code).first())fail(400,'這是首購券，請填入首購券代碼欄位');const c=await env.DB.prepare('SELECT * FROM promotions WHERE code=?').bind(code).first(),now=new Date().toISOString();
 if(!c||!c.active||c.starts>now||c.ends<=now)fail(409,'優惠券不存在、未開始或已到期');
 if(birthdayCode(code)||c.target===birthdayTarget){await birthdaySchema(env);if(c.target!==birthdayTarget||!await env.DB.prepare('SELECT 1 FROM birthday_coupon_grants WHERE code=? AND member_id=?').bind(code,member).first())fail(409,'此生日優惠券僅限獲贈會員使用');}
 if(await env.DB.prepare('SELECT 1 FROM promotion_claims WHERE code=? AND member_id=?').bind(code,member).first())fail(409,'此優惠券已使用或有未完成訂單保留中');
 const count=await env.DB.prepare('SELECT count(*) AS n FROM promotion_claims WHERE code=?').bind(code).first();if(count.n>=c.quota)fail(409,'優惠券名額已用完');
 const eligible=q.items.filter(i=>couponItem(c,i)).reduce((sum,i)=>sum+i.price*i.quantity,0);
 if(!eligible&&couponBrands(c)&&!q.items.some(i=>couponMatch(c,i))){const names=(await brandRows(env)).filter(b=>couponBrands(c).includes(b.id)).map(b=>b.name);fail(409,'此優惠券僅限以下品牌商品使用：'+names.join('、'));}
 if(!eligible||eligible<c.minimum)fail(409,'適用商品金額未達優惠券最低消費');
 q.discount=c.kind==='gift'?0:Math.min(c.maximum,eligible,c.kind==='fixed'?c.amount:Math.floor(eligible*c.amount/100));
 q.gift=c.kind==='gift'?c.gift_text:'';
 if((c.kind!=='gift'&&q.discount<1)||q.total-q.discount<1)fail(400,'折抵後訂單金額須至少為 NT$1');
 q.total-=q.discount;q.coupon=c;return q;
}
// Coupons this member can still redeem, for the checkout menu. Cart eligibility is checked by the quote.
export async function memberSelectableCoupons(env,member){
 const now=new Date().toISOString();
 const birthday=(await memberBirthdayCoupons(env,member)).filter(c=>c.state==='available').map(c=>({code:c.code,birthday:true}));
 const general=(await env.DB.prepare('SELECT c.code,c.kind,c.amount,c.minimum,c.gift_text,c.scope,c.target FROM promotions c WHERE c.active=1 AND c.starts<=? AND c.ends>? AND c.target!=? AND (SELECT count(*) FROM promotion_claims r WHERE r.code=c.code)<c.quota AND NOT EXISTS(SELECT 1 FROM promotion_claims r WHERE r.code=c.code AND r.member_id=?) ORDER BY c.ends,c.code LIMIT 100').bind(now,now,birthdayTarget,member).all()).results;
 const brands=await brandRows(env);
 return [...birthday,...general.map(({scope,target,...c})=>{const ids=couponBrands({scope,target})||(scope==='category'?[target]:[]);return {...c,brands:brands.filter(b=>ids.includes(b.id)).map(b=>b.name)};})];
}
const couponValue=(c,items)=>{
 const eligible=items.filter(i=>couponItem(c,i)).reduce((n,i)=>n+i.price*i.quantity,0);if(!eligible||eligible<c.minimum)return null;
 return c.kind==='gift'?0:Math.min(c.maximum,eligible,c.kind==='fixed'?c.amount:Math.floor(eligible*c.amount/100));
};
// Which single choice costs this member least, shipping included: a coupon code, 'CARD', or null. Only a hint; nothing is applied.
export async function recommendedBenefit(env,q,member){
 const codes=(await memberSelectableCoupons(env,member)).map(c=>c.code),details=new Map((await env.DB.prepare('SELECT * FROM promotions WHERE code IN (SELECT value FROM json_each(?))').bind(JSON.stringify(codes)).all()).results.map(c=>[c.code,c]));
 const goods=q.items.reduce((n,i)=>n+i.price*i.quantity,0)-(q.firstDiscount||0),taiwan=q.shippingCountry==='TW',waived=taiwan&&q.firstShippingDiscount>0;
 const cost=d=>goods-d+(taiwan&&!waived&&goods-d<q.shippingFreeOver?q.shippingBaseFee||0:0);
 let best=null,lowest=cost(0),gift=null;
 if(q.memberCard.available>0&&cost(q.memberCard.available)<lowest){best='CARD';lowest=cost(q.memberCard.available);}
 for(const code of codes){
  const c=details.get(code),value=c&&couponValue(c,q.items);if(value===null||value===undefined||!c)continue;
  if(c.kind==='gift'){if(!(c.gift_kind==='ink'&&q.shippingCountry&&!taiwan))gift??=code;}
  else if(value>0&&goods-value>=1&&cost(value)<lowest){best=code;lowest=cost(value);}
 }
 return best||gift;
}
export function couponStatements(env,q,member,order){if(!q.coupon)return [];const c=q.coupon,now=new Date().toISOString();return [
 env.DB.prepare('INSERT INTO catalog_checks(ok) SELECT CASE WHEN EXISTS(SELECT 1 FROM promotions WHERE code=? AND version=? AND active=1 AND starts<=? AND ends>?) AND (SELECT count(*) FROM promotion_claims WHERE code=?)<? AND NOT EXISTS(SELECT 1 FROM promotion_claims WHERE code=? AND member_id=?) THEN 1 ELSE 0 END').bind(c.code,c.version,now,now,c.code,c.quota,c.code,member),
 ...(c.target===birthdayTarget?[env.DB.prepare('INSERT INTO catalog_checks(ok) SELECT CASE WHEN EXISTS(SELECT 1 FROM birthday_coupon_grants WHERE code=? AND member_id=?) THEN 1 ELSE 0 END').bind(c.code,member)]:[]),
 env.DB.prepare('INSERT INTO promotion_claims VALUES (?,?,?,?)').bind(c.code,member,order,q.discount),env.DB.prepare('INSERT INTO order_discounts VALUES (?,?,?,?)').bind(order,c.code,q.subtotal,q.discount),...(c.kind==='gift'?[env.DB.prepare('INSERT INTO order_gifts VALUES (?,?,?)').bind(order,c.gift_text,c.gift_kind)]:[])];}
export async function manageModules(request,env,url,m,body){
 const shipping=await manageShipping(request,env,url,m,body);if(shipping!==null)return shipping;
 const first=await manageFirstGift(request,env,url,m,body);if(first!==null)return first;
 const path=url.pathname,method=request.method;
 if(path==='/api/admin/brand-setup'&&method==='POST'){
  const existing=await env.DB.prepare('SELECT id FROM categories WHERE id=? AND parent IS NULL').bind('mellowisle').first();
  if(!existing&&await env.DB.prepare('SELECT id FROM categories WHERE id=?').bind('mellowisle').first())fail(409,'旅鼠宅工坊分類代碼已被使用');
  await env.DB.batch([
   env.DB.prepare('INSERT OR IGNORE INTO categories(id,name,parent,kind) VALUES (?,?,NULL,NULL)').bind('mellowisle','旅鼠宅工坊'),
   env.DB.prepare('INSERT OR IGNORE INTO categories(id,name,parent,kind) VALUES (?,?,?,?)').bind('mellowisle-pens','精選鋼筆','mellowisle','pen'),
   env.DB.prepare('INSERT OR IGNORE INTO categories(id,name,parent,kind) VALUES (?,?,?,?)').bind('mellowisle-collaborations','名家聯名','mellowisle','pen')
  ]);return{};
 }
 if(path==='/api/admin/categories'){
  if(method==='GET')return{categories:(await env.DB.prepare('SELECT * FROM categories ORDER BY parent,name').all()).results};
  if(method==='POST'){
   const d=await body(request),id=text(d.id||'cat-'+crypto.randomUUID(),100),name=text(d.name,100),parent=d.parent?text(d.parent,100):null,kind=parent?text(d.kind,20):null;
   if(!name||! /^[a-zA-Z0-9_-]+$/.test(id))fail(400,'請填寫分類名稱');
   if(parent){const brand=await env.DB.prepare('SELECT * FROM categories WHERE id=? AND parent IS NULL').bind(parent).first();if(!brand||!['pen','ink','craft'].includes(kind))fail(400,'請選擇品牌及商品類型');}
   const old=await env.DB.prepare('SELECT * FROM categories WHERE id=?').bind(id).first();if((old?.version||0)!==d.version)fail(409,'分類已更新，請重新載入');
   if(old&&(old.parent!==parent||old.kind!==kind))fail(400,'分類建立後品牌與商品類型固定，可修改名稱或新增分類');
   if(await env.DB.prepare('SELECT id FROM categories WHERE name=? AND parent IS ? AND id!=?').bind(name,parent,id).first())fail(400,'此品牌內已有同名分類');
   const stmt=old?env.DB.prepare('UPDATE categories SET name=?,version=version+1 WHERE id=? AND version=?').bind(name,id,d.version):env.DB.prepare('INSERT INTO categories(id,name,parent,kind) VALUES (?,?,?,?)').bind(id,name,parent,kind);
   await env.DB.batch([stmt,check(env),audit(env,m,'category.update',id,old,{name,parent,kind})]);return{id};
  }
 }

 if(path==='/api/admin/copy-product'&&method==='POST'){
  const d=await body(request),family=text(d.family,100),source=(await env.DB.prepare('SELECT * FROM products WHERE family=? ORDER BY sku').bind(family).all()).results;if(!source.length)fail(404,'找不到商品');
  const target='item-'+crypto.randomUUID(),ss=[env.DB.prepare('INSERT INTO inventory(sku,available) VALUES (?,0)').bind('body-'+target),env.DB.prepare('INSERT INTO product_families(family,stock_sku,confirmed,video,threshold) SELECT ?,?,1,video,threshold FROM product_families WHERE family=?').bind(target,'body-'+target,family),check(env)];
  for(const [i,p] of source.entries()){const sku=target+'-'+i;ss.push(env.DB.prepare('INSERT INTO inventory(sku,available) VALUES (?,0)').bind(sku),env.DB.prepare('INSERT INTO products(sku,family,name,variant,description,category,price,images,active,updated_at) VALUES (?,?,?,?,?,?,?,?,0,?)').bind(sku,target,p.name+'（副本）',p.variant,p.description,p.category,p.price,p.images,new Date().toISOString()));}
  for(let i=0;i<source.length;i++){ss.push(env.DB.prepare('INSERT INTO product_categories(sku,category_id) SELECT ?,category_id FROM product_categories WHERE sku=?').bind(target+'-'+i,source[i].sku));}
  ss.push(audit(env,m,'product.copy',target,{family},{variants:source.length,available:0}));await env.DB.batch(ss);return{family:target};
 }
 if(path==='/api/admin/nibs'){
  await nibSchema(env);await env.DB.prepare("CREATE TABLE IF NOT EXISTS product_english(sku TEXT PRIMARY KEY,name TEXT NOT NULL,variant TEXT NOT NULL,description TEXT NOT NULL,source_name TEXT NOT NULL,source_variant TEXT NOT NULL,source_description TEXT NOT NULL)").run();
  if(method==='GET')return{nibs:(await env.DB.prepare("SELECT n.name,n.active,COALESCE(e.english,'') AS english,(SELECT count(*) FROM products p WHERE p.category='pen' AND p.variant=n.name) AS used,COALESCE((SELECT x.variant FROM product_english x JOIN products p ON p.sku=x.sku WHERE p.category='pen' AND p.variant=n.name AND x.source_variant=p.variant AND x.variant<>'' ORDER BY p.sku LIMIT 1),'') AS product_english FROM nib_types n LEFT JOIN nib_english e ON e.name=n.name ORDER BY n.name").all()).results};
  if(method==='POST'){
   const d=await body(request),name=text(d.name,100),active=num(d.active,0,1),previous=text(d.previous||'',100),english=d.english===undefined?null:text(d.english,100),renamed=!!previous&&previous!==name;if(!name)fail(400,'請填寫尖型名稱');
   const exists=n=>env.DB.prepare('SELECT 1 FROM nib_types WHERE name=?').bind(n).first();
   if(previous&&!await exists(previous))fail(409,'此尖型已更新，請重新整理後再編輯');
   if(renamed&&await exists(name))fail(409,'已有相同名稱的尖型，請使用其他名稱');
   const pens="SELECT sku FROM products WHERE category='pen' AND variant=?",used=(await env.DB.prepare("SELECT count(*) AS n FROM products WHERE category='pen' AND variant=?").bind(previous||name).first()).n;
   // Renaming moves every product, English copy and earlier name together; placed orders keep the name they were sold under.
   const ss=renamed?[env.DB.prepare('UPDATE nib_types SET name=?,active=? WHERE name=?').bind(name,active,previous),check(env),
    env.DB.prepare("UPDATE products SET variant=?,version=version+1,updated_at=? WHERE category='pen' AND variant=?").bind(name,new Date().toISOString(),previous),
    env.DB.prepare('UPDATE product_english SET source_variant=? WHERE source_variant=? AND sku IN ('+pens+')').bind(name,previous,name),
    env.DB.prepare('DELETE FROM nib_english WHERE name=?').bind(name),env.DB.prepare('UPDATE nib_english SET name=? WHERE name=?').bind(name,previous),
    env.DB.prepare('UPDATE nib_renames SET name=? WHERE name=?').bind(name,previous),env.DB.prepare('INSERT INTO nib_renames(former,name) VALUES (?,?) ON CONFLICT(former) DO UPDATE SET name=excluded.name').bind(previous,name)]
    :[env.DB.prepare('INSERT INTO nib_types VALUES (?,?) ON CONFLICT(name) DO UPDATE SET active=excluded.active').bind(name,active)];
   ss.push(env.DB.prepare('DELETE FROM nib_renames WHERE former=?').bind(name));
   if(english)ss.push(env.DB.prepare('INSERT INTO nib_english(name,english) VALUES (?,?) ON CONFLICT(name) DO UPDATE SET english=excluded.english').bind(name,english),env.DB.prepare('UPDATE product_english SET variant=? WHERE sku IN ('+pens+')').bind(english,name));
   else if(english==='')ss.push(env.DB.prepare('DELETE FROM nib_english WHERE name=?').bind(name));
   const guides=previous?await nibGuideUpdates(env,previous,name,english):[];
   for(const g of guides)ss.push(env.DB.prepare('UPDATE nib_guides SET data=?,version=version+1,updated_at=? WHERE id=? AND version=?').bind(g.data,new Date().toISOString(),g.id,g.version),check(env));
   ss.push(audit(env,m,renamed?'nib.rename':'nib.update',name,renamed?{name:previous}:null,{active,...(english===null?{}:{english}),...(renamed?{products:used}:{}),...(guides.length?{guides:guides.map(g=>g.id)}:{})}));await env.DB.batch(ss);return{renamed,products:renamed?used:0,guides:guides.length};
  }
 }
 if(path==='/api/admin/families'&&method==='GET')return{families:(await env.DB.prepare('SELECT f.*,i.available,i.sold,(SELECT name FROM products WHERE family=f.family LIMIT 1) AS name,(SELECT sum(available) FROM inventory WHERE sku IN(SELECT sku FROM products WHERE family=f.family)) AS legacy_available FROM product_families f JOIN inventory i ON i.sku=f.stock_sku ORDER BY f.family').all()).results};
 if(path==='/api/admin/family'&&method==='POST'){
  const d=await body(request),family=text(d.family,100),old=await env.DB.prepare('SELECT f.*,i.available FROM product_families f JOIN inventory i ON i.sku=f.stock_sku WHERE family=?').bind(family).first();if(!old||old.version!==d.version)fail(409,'筆款資料已更新，請重新載入');
  const threshold=num(d.threshold,0,100000),video=youtube(d.video),delta=num(d.delta||0,-100000,100000),reason=text(d.reason||'',500);
  if(bundleRecipes[family]&&delta)fail(400,'組合共用單品庫存，請調整對應單本或單杯庫存');
  if((delta||!old.confirmed)&&!reason)fail(400,'請填寫庫存核對或異動原因');if(!old.confirmed&&d.confirm!==true)fail(400,'請先核對實際可售筆身數量');
  if(old.available!==d.expected||old.available+delta<0)fail(409,'庫存已變更或不足，請重新載入');
  await env.DB.batch([env.DB.prepare('UPDATE product_families SET threshold=?,video=?,confirmed=1,version=version+1 WHERE family=? AND version=?').bind(threshold,video,family,d.version),check(env),env.DB.prepare('UPDATE inventory SET available=available+? WHERE sku=? AND available=? AND available+?>=0').bind(delta,old.stock_sku,d.expected,delta),check(env),audit(env,m,'family.stock',family,{available:old.available},{available:old.available+delta,threshold,video,reason})]);return{};
 }
 if(path==='/api/admin/birthday-coupons'&&method==='GET')return{stats:await birthdayAdminStats(env)};
 if(path==='/api/admin/coupons'&&method==='GET')return{coupons:(await env.DB.prepare("SELECT c.*,(SELECT count(*) FROM promotion_claims r WHERE r.code=c.code) AS used FROM promotions c WHERE c.target!='birthday-wugong-change' ORDER BY code LIMIT 500").all()).results.map(c=>({...c,brands:couponBrands(c)}))};
 if(path==='/api/admin/coupon'&&method==='GET'){const code=text(url.searchParams.get('code')||'',40);return{claims:(await env.DB.prepare('SELECT r.member_id,r.order_number,r.discount,o.status FROM promotion_claims r JOIN orders o ON o.order_number=r.order_number WHERE r.code=? ORDER BY o.created_at DESC LIMIT 100').bind(code).all()).results};}
 if(path==='/api/admin/coupon'&&method==='POST'){
  const d=await body(request),code=text(d.code,40).toUpperCase();if(birthdayCode(code))fail(400,'生日券由系統自動發放，不可手動建立或修改');if(!/^[A-Z0-9_-]{1,40}$/.test(code))fail(400,'折扣碼請使用英文字母、數字、底線或連字號');if(d.version===0&&!couponCodeValid(code))fail(400,'折扣碼須為 8 碼大寫英文字母與數字');
  const kind=text(d.kind,20);let scope=text(d.scope,20),target=text(d.target||'',100);
  if(scope==='brand'){
   const chosen=Array.isArray(d.brands)?[...new Set(d.brands)]:[],known=(await brandRows(env)).map(b=>b.id);
   if(!chosen.length||!chosen.every(b=>known.includes(b)))fail(400,'請至少勾選一個適用品牌');
   scope='category';target=brandPrefix+known.filter(b=>chosen.includes(b)).join(',');
  }else if(target===birthdayTarget||target.startsWith(brandPrefix))fail(400,'此分類代碼保留給生日券');if(!['fixed','percent','gift'].includes(kind)||!['all','family','category'].includes(scope))fail(400,'優惠券設定不正確');
  if(scope==='category'&&!target.startsWith(brandPrefix)&&!['pen','ink','craft'].includes(target)&&!await env.DB.prepare('SELECT id FROM categories WHERE id=?').bind(target).first())fail(400,'請選擇適用分類');if(scope==='family'&&!await env.DB.prepare('SELECT family FROM product_families WHERE family=?').bind(target).first())fail(400,'請選擇適用商品');
  const amount=num(d.amount,kind==='gift'?0:1,kind==='percent'?100:10000000),minimum=num(d.minimum,0,10000000),maximum=num(d.maximum,kind==='gift'?0:1,10000000),quota=num(d.quota,1,1000000),active=num(d.active,0,1),gift_text=text(d.gift_text||'',500),gift_kind=text(d.gift_kind||'other',20);
  if(!['ink','other'].includes(gift_kind)||kind==='gift'&&(!gift_text||amount!==0||maximum!==0))fail(400,'贈品券請填寫贈品說明，折抵金額與上限須為 0');
  let starts,ends;try{starts=new Date(d.starts).toISOString();ends=new Date(d.ends).toISOString();}catch{fail(400,'請填寫有效起訖時間');}if(ends<=starts)fail(400,'結束時間須晚於開始時間');
  await firstSchema(env);if(await env.DB.prepare('SELECT 1 FROM first_purchase_codes WHERE code=?').bind(code).first())fail(400,'此代碼已用於首購券');
  const old=await env.DB.prepare('SELECT * FROM promotions WHERE code=?').bind(code).first();if(old?.target===birthdayTarget)fail(400,'此代碼已用於生日券，請使用不同代碼');if((old?.version||0)!==d.version)fail(409,'優惠券已更新，請重新載入');
  const values=[kind,amount,minimum,maximum,scope,target,starts,ends,quota,active,gift_text,gift_kind];const stmt=old?env.DB.prepare('UPDATE promotions SET kind=?,amount=?,minimum=?,maximum=?,scope=?,target=?,starts=?,ends=?,quota=?,active=?,gift_text=?,gift_kind=?,version=version+1 WHERE code=? AND version=?').bind(...values,code,d.version):env.DB.prepare('INSERT INTO promotions(kind,amount,minimum,maximum,scope,target,starts,ends,quota,active,gift_text,gift_kind,code) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(...values,code);
  await env.DB.batch([stmt,check(env),audit(env,m,'coupon.update',code,old,{...d,code})]);return{};
 }
 return null;
}

// Physical membership cards are independent of account IDs and warranty card numbers.
const cardReady=new WeakSet();
export async function memberCardSchema(env){
 if(cardReady.has(env.DB))return;
 await env.DB.batch([
  env.DB.prepare("CREATE TABLE IF NOT EXISTS physical_member_cards(member_id TEXT PRIMARY KEY,card_number TEXT NOT NULL COLLATE NOCASE,state TEXT NOT NULL CHECK(state IN ('pending','prepared','active')),issue_order TEXT,updated_at TEXT NOT NULL)"),
  env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS physical_cards_unique ON physical_member_cards(card_number COLLATE NOCASE) WHERE state IN ('prepared','active')"),
  env.DB.prepare("CREATE TABLE IF NOT EXISTS physical_card_orders(order_number TEXT PRIMARY KEY,member_id TEXT NOT NULL,qualifying_amount INTEGER NOT NULL,discount INTEGER NOT NULL,qualifies INTEGER NOT NULL,card_number TEXT)"),
 ]);cardReady.add(env.DB);
}
export function normalizeCardNumber(v){
 if(v===undefined||v===null||v==='')return '';
 if(typeof v!=='string'||v.trim().length>60||!/^[\p{L}\p{N} _.-]+$/u.test(v.trim()))fail(400,'請確認吾鋼會員卡編號');
 return v.trim().toUpperCase();
}
export async function readMemberCard(env,id){
 await memberCardSchema(env);
 return await env.DB.prepare('SELECT card_number,state,issue_order,updated_at FROM physical_member_cards WHERE member_id=?').bind(id).first()||null;
}
export function cardRegistrationStatement(env,id,number){
 return env.DB.prepare("INSERT INTO physical_member_cards(member_id,card_number,state,updated_at) SELECT ?,?,'pending',? WHERE EXISTS(SELECT 1 FROM members WHERE id=?)").bind(id,number,new Date().toISOString(),id);
}
export function cardEligibleItem(i){return i.categoryIds?.includes('wugong')||i.categoryIds?.includes('change');}
export function cardDiscountRate(i){
 if(onSale(i))return 0;
 if(i.categoryIds?.includes('mellowisle'))return 0;
 if(i.categoryIds?.includes('change'))return 10;
 if(i.categoryIds?.includes('wugong'))return i.category==='pen'?5:i.category==='ink'?10:0;
 return 0;
}
export async function physicalCardOrder(env,number){
 await memberCardSchema(env);
 const row=await env.DB.prepare('SELECT c.member_id,c.qualifying_amount,c.discount,c.qualifies,c.card_number,o.status FROM physical_card_orders c JOIN orders o ON o.order_number=c.order_number WHERE c.order_number=?').bind(number).first();
 if(!row)return null;
 const card=await readMemberCard(env,row.member_id);
 return {...row,card,needsCard:!!row.qualifies&&card?.state!=='active'};
}
export async function savePhysicalCard(env,admin,d){
 const id=text(d.memberId,100),number=normalizeCardNumber(d.cardNumber);
 if(!number)fail(400,'請填寫吾鋼會員卡編號');
 const old=await readMemberCard(env,id);
 if(!await env.DB.prepare('SELECT id FROM members WHERE id=? AND active=1').bind(id).first())fail(404,'找不到有效會員');
 if(old?.state==='active')fail(409,'此會員已有啟用的會員卡，請勿重複發卡');
 let state='active',issueOrder=null;
 if(d.orderNumber){
  issueOrder=text(d.orderNumber,60);const o=await physicalCardOrder(env,issueOrder);
  if(!o?.qualifies||o.member_id!==id||o.status!=='paid')fail(409,'僅能為已付款且符合發卡條件的訂單登錄會員卡');
  if(old?.state==='prepared'&&old.issue_order!==issueOrder)fail(409,'此會員已有其他待寄發會員卡訂單');
  state='prepared';
 }else{
  if(old?.state==='prepared')fail(409,'新會員卡須隨指定訂單寄出後才啟用');
  if(!old||old.state!=='pending')fail(409,'會員尚未提出舊卡資料');
 }
 try{await env.DB.batch([
  env.DB.prepare("INSERT INTO physical_member_cards(member_id,card_number,state,issue_order,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(member_id) DO UPDATE SET card_number=excluded.card_number,state=excluded.state,issue_order=excluded.issue_order,updated_at=excluded.updated_at WHERE physical_member_cards.state!='active' AND physical_member_cards.updated_at IS ?").bind(id,number,state,issueOrder,new Date().toISOString(),old?.updated_at||null),
  check(env),audit(env,admin,'physical-card.save',id,old,{card_number:number,state,issue_order:issueOrder})
 ]);}catch(e){if(String(e.message).includes('UNIQUE constraint failed'))fail(409,'此會員卡編號已使用，請核對');throw e;}
 return readMemberCard(env,id);
}
export async function memberCardQuote(env,q,member){
 const card=await readMemberCard(env,member),eligible=q.items.filter(cardEligibleItem),gross=eligible.reduce((n,i)=>n+i.price*i.quantity,0);
 // One benefit per order: a coupon the member picked replaces the membership-card discount, gift coupons included.
 const possible=card?.state==='active'?Math.floor(q.items.reduce((n,i)=>n+i.price*i.quantity*cardDiscountRate(i),0)/100):0;
 const rateDiscount=q.coupon?0:possible;
 // Allocate coupon discounts proportionally within the coupon's eligible lines only.
 const c=q.coupon,scope=c?q.items.filter(i=>couponItem(c,i)):[];
 const scoped=scope.reduce((n,i)=>n+i.price*i.quantity,0),scopedMember=scope.filter(cardEligibleItem).reduce((n,i)=>n+i.price*i.quantity,0);
 const couponEligibleDiscount=scoped?Math.ceil(q.discount*scopedMember/scoped):0;
 const qualifyingAmount=Math.max(0,gross-couponEligibleDiscount);
 q.total-=rateDiscount;
 // What each line still costs after this benefit; first-purchase coupons are worked out from it.
 q.lineNet=q.items.map(i=>{const gross=i.price*i.quantity;return gross-(rateDiscount?gross*cardDiscountRate(i)/100:0)-(scoped&&scope.includes(i)?q.discount*gross/scoped:0);});
 q.memberCardDiscount=rateDiscount;q.memberCard={state:card?.state||'none',qualifyingAmount,qualifies:card?.state!=='active'&&qualifyingAmount>=6000,available:possible};
 q.memberCardVersion=card?.state==='active'?card.card_number:'';
 return q;
}
export function memberCardOrderStatements(env,q,id,number){
 return [
  env.DB.prepare("INSERT INTO catalog_checks(ok) SELECT CASE WHEN COALESCE((SELECT card_number FROM physical_member_cards WHERE member_id=? AND state='active'),'')=? THEN 1 ELSE 0 END").bind(id,q.memberCardVersion),
  env.DB.prepare('INSERT INTO physical_card_orders(order_number,member_id,qualifying_amount,discount,qualifies,card_number) VALUES (?,?,?,?,?,?)').bind(number,id,q.memberCard.qualifyingAmount,q.memberCardDiscount,q.memberCard.qualifies?1:0,q.memberCardVersion||null)
 ];
}
export async function memberCardShipment(env,number){
 const info=await physicalCardOrder(env,number);
 if(!info?.qualifies)return [];
 if(info.card?.state==='active')return [];
 if(info.card?.state!=='prepared'||info.card.issue_order!==number)fail(409,'此訂單符合吾鋼會員卡資格，請先登錄隨貨寄出的實體會員卡編號');
 return [
  env.DB.prepare("UPDATE physical_member_cards SET state='active',updated_at=? WHERE member_id=? AND state='prepared' AND issue_order=? AND EXISTS(SELECT 1 FROM orders WHERE order_number=? AND status='shipped')").bind(new Date().toISOString(),info.member_id,number,number),
  check(env)
 ];
}
