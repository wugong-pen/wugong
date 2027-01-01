import {productTranslations} from './product-translations.js';
import {firstGiftForOrder} from './first-purchase.js';
import {COUNTRY_CODES} from './countries.js';
import {manageModules} from './modules.js';
import {nibSchema,nibColumns,formerNibs,bundleParts,bundleAvailability,listingSchema,listingOpen,salesSchema,activeSales,withSale,salePrice,saleStart,saleEnd,saleDays} from './product-bundles.js';
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const stamp=()=>new Date().toISOString();
const str=(v,max=200)=>{if(typeof v!=='string'||v.length>max)fail(400,'文字欄位格式或長度不正確');return v.trim();};
const integer=(v,min,max)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail(400,'請確認數字範圍');return v;};
const page=url=>integer(Number(url.searchParams.get('page')||1),1,100000);
const pattern=url=>'%'+str(url.searchParams.get('q')||'',100).replace(/[\\%_]/g,'\\$&')+'%';
const imagePath=v=>typeof v==='string'&&(/^\/media\/[a-f0-9]{64}$/.test(v)||/^\/?[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/i.test(v));
const publicProduct=p=>({sku:p.sku,family:p.family,name:p.name,variant:p.variant,description:p.description,category:p.category,category_id:p.category_id||'',price:p.price,images:JSON.parse(p.group_images||p.images),available:p.available,version:p.version,video:p.video||'',english:{name:p.en_source_name===p.name?p.en_name||'':'',variant:p.en_source_variant===p.variant?p.en_variant||'':'',description:p.en_source_description===p.description?p.en_description||'':''},...(p.nib_english?{nib_english:p.nib_english}:{}),...(formerNibs(p).length?{nib_former:formerNibs(p)}:{}),...(p.colour_name?{colour:{group:p.colour_group,name:p.colour_name,english:p.colour_english}}:{})});
const rows=async(env,query,...params)=>(await env.DB.prepare(query).bind(...params).all()).results;
const assertion=env=>env.DB.prepare('INSERT INTO catalog_checks(ok) SELECT CASE WHEN changes()=1 THEN 1 ELSE 0 END');
const adminSale=s=>s?{name:s.name,english:s.english,kind:s.kind,value:s.value,...saleDays(s),state:s.ends_at<=stamp()?'ended':s.starts_at>stamp()?'planned':'running'}:null;
function audit(env,m,action,target,before,after,reason){return env.DB.prepare('INSERT INTO commerce_audit VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),m.id,action,target,JSON.stringify(before),JSON.stringify(after),reason,stamp());}


async function englishSchema(env){await env.DB.prepare("CREATE TABLE IF NOT EXISTS product_english(sku TEXT PRIMARY KEY,name TEXT NOT NULL,variant TEXT NOT NULL,description TEXT NOT NULL,source_name TEXT NOT NULL,source_variant TEXT NOT NULL,source_description TEXT NOT NULL)").run();}
// Same pen in several colours: each colour keeps its own stock and photos, joined by a shared group.
async function colourSchema(env){await env.DB.prepare('CREATE TABLE IF NOT EXISTS product_colours(family TEXT PRIMARY KEY,grp TEXT NOT NULL,name TEXT NOT NULL,english TEXT NOT NULL)').run();}
const colourColumns=',k.grp AS colour_group,k.name AS colour_name,k.english AS colour_english',colourJoin=' LEFT JOIN product_colours k ON k.family=p.family';
// A colour without photos shows those of another colour on sale in the same group.
const groupImages=",CASE WHEN p.images='[]' AND k.grp<>'' THEN (SELECT s.images FROM product_colours g JOIN products s ON s.family=g.family WHERE g.grp=k.grp AND s.active=1 AND s.images<>'[]' ORDER BY s.sku LIMIT 1) END AS group_images";
const englishColumns=',e.name AS en_name,e.variant AS en_variant,e.description AS en_description,e.source_name AS en_source_name,e.source_variant AS en_source_variant,e.source_description AS en_source_description';

async function serviceSchema(env){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS member_service (member_id TEXT PRIMARY KEY REFERENCES members(id),member_number TEXT UNIQUE,version INTEGER NOT NULL,updated_at TEXT NOT NULL)").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS member_warranties (id TEXT PRIMARY KEY,member_id TEXT NOT NULL REFERENCES members(id),product TEXT NOT NULL,card TEXT NOT NULL UNIQUE,start_date TEXT NOT NULL,end_date TEXT NOT NULL,order_number TEXT NOT NULL DEFAULT '',note TEXT NOT NULL DEFAULT '')").run();
 await env.DB.prepare('CREATE INDEX IF NOT EXISTS member_warranties_owner ON member_warranties(member_id)').run();
}
async function memberService(env,id){
 try{const service=await env.DB.prepare('SELECT member_number,version FROM member_service WHERE member_id=?').bind(id).first();const warranties=await rows(env,'SELECT id,product,card,start_date,end_date,order_number,note FROM member_warranties WHERE member_id=? ORDER BY start_date DESC,id LIMIT 201',id);return {member_number:service?.member_number||'',version:service?.version||0,warranties};}
 catch(e){if(!/no such table: member_(service|warranties)/.test(e.message))throw e;return {member_number:'',version:0,warranties:[]};}
}
function warrantyDate(v){v=str(v,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)fail(400,'請輸入有效保固日期（年-月-日）');return v;}

export async function catalogQuote(env,items){
 if(!Array.isArray(items)||items.length<1||items.length>50)fail(400,'請確認購物車商品');
 await listingSchema(env);await nibSchema(env);const counts=new Map(),result=[],sales=await activeSales(env);
 // One query for the whole cart keeps large carts within the database's per-request limit.
 for(const item of items)if(!item||typeof item!=='object')fail(400,'請確認購物車商品');
 const listed=new Map((await rows(env,"SELECT p.*,f.stock_sku,f.confirmed,c.id AS brand_category,c.parent AS brand_parent,EXISTS(SELECT 1 FROM nib_types n WHERE n.name=p.variant AND n.active=1) AS nib_active"+nibColumns+" FROM products p LEFT JOIN product_families f ON f.family=p.family LEFT JOIN product_categories pc ON pc.sku=p.sku LEFT JOIN categories c ON c.id=pc.category_id WHERE p.sku IN (SELECT value FROM json_each(?)) AND p.active=1 AND "+listingOpen('p.family'),JSON.stringify(items.map(item=>str(item.id,100))))).map(p=>[p.sku,p]));
 for(const item of items){
  if(!item||typeof item!=='object')fail(400,'請確認購物車商品');
  const sku=str(item.id,100),p=listed.get(sku);
  if(!p||(item.nib!==p.variant&&!formerNibs(p).includes(item.nib)))fail(409,'商品已下架或規格已變更，請重新加入購物車');
  if(p.confirmed!==1)fail(409,'此筆款正在核對庫存，暫時無法訂購');
  if(p.category==='pen'&&!p.nib_active)fail(409,'此尖型已停用');
  const quantity=integer(item.quantity,1,99),count=(counts.get(sku)||0)+quantity;integer(count,1,99);counts.set(sku,count);
  const parts=await bundleParts(env,sku);
  if(parts?.some(part=>!part.ready))fail(409,'組合內商品暫時無法訂購，請重新選擇');
  const sale=sales.get(p.family),reduced=sale&&salePrice(p.price,sale);
  result.push({id:sku,product:p.name,nib:p.variant,price:reduced||p.price,...(reduced?{originalPrice:p.price,promotion:sale.name,promotionVersion:sale.version}:{}),quantity,category:p.category,categoryIds:p.brand_category?[p.brand_category,p.brand_parent]:[],catalogVersion:p.version,family:p.family,stockId:p.stock_sku,...(parts?{stockComponents:parts.map(part=>({id:part.sku,stockId:part.stock_sku,units:part.units,version:part.version,family:part.family}))}:{})});
 }
 return {items:result,total:result.reduce((s,i)=>s+i.price*i.quantity,0),shippingFee:0,currency:'TWD'};
}
export function catalogGuards(env,items){return items.flatMap(i=>[
 env.DB.prepare("INSERT INTO catalog_checks(ok) SELECT CASE WHEN EXISTS(SELECT 1 FROM products WHERE sku=? AND version=? AND active=1 AND price=? AND "+listingOpen('products.family')+" AND (category!='pen' OR EXISTS(SELECT 1 FROM nib_types n WHERE n.name=products.variant AND n.active=1))) THEN 1 ELSE 0 END").bind(i.id,i.catalogVersion,i.originalPrice??i.price),
 ...(i.originalPrice?[env.DB.prepare('INSERT INTO catalog_checks(ok) SELECT CASE WHEN EXISTS(SELECT 1 FROM product_sales WHERE family=? AND version=?) THEN 1 ELSE 0 END').bind(i.family,i.promotionVersion)]:[]),
 ...(i.stockComponents||[]).map(p=>env.DB.prepare('INSERT INTO catalog_checks(ok) SELECT CASE WHEN EXISTS(SELECT 1 FROM products p JOIN product_families f ON f.family=p.family WHERE p.sku=? AND p.version=? AND p.active=1 AND '+listingOpen('p.family')+' AND f.confirmed=1 AND f.stock_sku=?) THEN 1 ELSE 0 END').bind(p.id,p.version,p.stockId))
 ]);}
export async function publicCommerce(request,env,url){
 if(url.pathname.startsWith('/media/')&&request.method==='GET'){
  const id=url.pathname.slice(7);if(!/^[a-f0-9]{64}$/.test(id))return new Response(null,{status:404});
  const f=await env.DB.prepare('SELECT mime,data FROM product_images WHERE id=?').bind(id).first();return f?new Response(new Uint8Array(f.data),{headers:{'Content-Type':f.mime,'Cache-Control':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'"}}):new Response(null,{status:404});
 }
 if(url.pathname==='/api/categories'&&request.method==='GET')return{categories:await rows(env,'SELECT * FROM categories ORDER BY parent,name')};
 if(url.pathname==='/api/catalog'&&request.method==='GET'){
  await englishSchema(env);await listingSchema(env);await colourSchema(env);await nibSchema(env);
  let query="SELECT p.*,CASE WHEN f.confirmed=1 THEN i.available ELSE 0 END AS available,f.video"+englishColumns+colourColumns+groupImages+nibColumns+" FROM products p LEFT JOIN product_english e ON e.sku=p.sku"+colourJoin+" JOIN product_families f ON f.family=p.family JOIN inventory i ON i.sku=f.stock_sku WHERE p.active=1 AND "+listingOpen('p.family')+" AND (p.category!='pen' OR EXISTS(SELECT 1 FROM nib_types n WHERE n.name=p.variant AND n.active=1))",params=[];
  for(const key of ['sku','family'])if(url.searchParams.get(key)){query+=` AND p.${key}=?`;params.push(str(url.searchParams.get(key),100));}
  if(url.searchParams.get('group')){query+=' AND k.grp=?';params.push(str(url.searchParams.get('group'),100));}
  if(url.searchParams.get('category')){query+=" AND (p.category=? OR EXISTS(SELECT 1 FROM product_categories pc JOIN categories c ON c.id=pc.category_id WHERE pc.sku=p.sku AND (c.id=? OR c.parent=?)))";const c=str(url.searchParams.get('category'),100);params.push(c,c,c);}
  if(url.searchParams.get('q')){const q=str(url.searchParams.get('q'),100).toLowerCase(),names=Object.entries(productTranslations).filter(([source,en])=>source.length<=100&&!source.includes('\n')&&en.toLowerCase().includes(q)).map(([source])=>source);query+=" AND (p.name LIKE ? ESCAPE '\\' OR e.name LIKE ? ESCAPE '\\'"+(names.length?' OR p.name IN ('+names.map(()=>'?').join(',')+')':'')+')';params.push(pattern(url),pattern(url),...names);}
  if(!url.searchParams.get('sku')&&!url.searchParams.get('family')&&!url.searchParams.get('group'))query+=' GROUP BY p.family HAVING p.sku=min(p.sku)';
  params.push((page(url)-1)*24);const result=await rows(env,query+' ORDER BY p.name,p.sku LIMIT 25 OFFSET ?',...params);const sales=await activeSales(env);return{products:await Promise.all(result.slice(0,24).map(async p=>withSale(publicProduct(await bundleAvailability(env,p)),sales))),hasMore:result.length>24};
 }return null;
}
async function upload(request,env){
 const mime=request.headers.get('Content-Type');if(!['image/jpeg','image/png','image/webp'].includes(mime))fail(415,'請上傳 JPG、PNG 或 WebP 照片');
 if(Number(request.headers.get('Content-Length'))>1048576)fail(413,'照片請小於 1 MB');
 const reader=request.body?.getReader();if(!reader)fail(400,'缺少照片');let size=0;const chunks=[];
 for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>1048576){await reader.cancel();fail(413,'照片請小於 1 MB');}chunks.push(r.value);}
 const data=new Uint8Array(size);let pos=0;for(const c of chunks){data.set(c,pos);pos+=c.length;}
 const signature=mime==='image/jpeg'?data[0]===255&&data[1]===216&&data[2]===255:mime==='image/png'?data.slice(0,8).join(',')==='137,80,78,71,13,10,26,10':new TextDecoder().decode(data.slice(0,4))==='RIFF'&&new TextDecoder().decode(data.slice(8,12))==='WEBP';
 if(size<24||!signature)fail(400,'照片格式無效');
 const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
 await env.DB.prepare('INSERT OR IGNORE INTO product_images VALUES (?,?,?,?)').bind(id,mime,data,stamp()).run();return{url:'/media/'+id};
}
export async function manageCommerce(request,env,url,m,body){
 const extension=await manageModules(request,env,url,m,body);if(extension!==null)return extension;
 const path=url.pathname,method=request.method;
 if(path.startsWith('/api/admin/member'))await env.DB.prepare("CREATE TABLE IF NOT EXISTS member_contacts(member_id TEXT PRIMARY KEY REFERENCES members(id),offline INTEGER NOT NULL DEFAULT 0,email TEXT NOT NULL DEFAULT '',purchases TEXT NOT NULL DEFAULT '[]',version INTEGER NOT NULL DEFAULT 1)").run();
 if(path==='/api/admin/images'&&method==='POST')return upload(request,env);
 if(path==='/api/admin/products'&&method==='GET'){
  await englishSchema(env);await listingSchema(env);await colourSchema(env);
  const brand=str(url.searchParams.get('brand')||'',100),filter=brand==='unclassified'?' AND NOT EXISTS(SELECT 1 FROM product_categories pc JOIN categories c ON c.id=pc.category_id WHERE pc.sku=p.sku AND c.parent IS NOT NULL)':brand?' AND EXISTS(SELECT 1 FROM product_categories pc JOIN categories c ON c.id=pc.category_id WHERE pc.sku=p.sku AND c.parent=?)':'';
  const r=await rows(env,"SELECT p.*,(SELECT category_id FROM product_categories WHERE sku=p.sku) AS category_id,(SELECT ends_at FROM product_listing WHERE family=p.family) AS ends_at,(SELECT starts_at FROM product_opening WHERE family=p.family) AS starts_at,i.available,i.sold"+englishColumns+colourColumns+" FROM products p LEFT JOIN product_english e ON e.sku=p.sku"+colourJoin+" JOIN product_families f ON f.family=p.family JOIN inventory i ON i.sku=f.stock_sku WHERE (p.name LIKE ? ESCAPE '\\' OR p.sku LIKE ? ESCAPE '\\')"+filter+" ORDER BY p.updated_at DESC,p.sku LIMIT 21 OFFSET ?",pattern(url),pattern(url),...(brand&&brand!=='unclassified'?[brand]:[]),(page(url)-1)*20);await salesSchema(env);const sales=new Map((await rows(env,'SELECT * FROM product_sales')).map(s=>[s.family,s]));return{products:await Promise.all(r.slice(0,20).map(async p=>({...publicProduct(await bundleAvailability(env,p)),active:p.active,sold:p.sold,ends_at:p.ends_at||'',ended:!!p.ends_at&&p.ends_at<=stamp(),starts_at:p.starts_at>stamp()?p.starts_at:'',sale:adminSale(sales.get(p.family))}))),hasMore:r.length>20};
 }
 if(path==='/api/admin/product'&&method==='POST'){
  await englishSchema(env);await listingSchema(env);await colourSchema(env);
  const d=await body(request),sku=str(d.sku,100);if(!/^[a-zA-Z0-9\u3400-\u9fff_-]{1,100}$/.test(sku))fail(400,'商品代碼僅能使用中英文字、數字、底線或連字號');
  const old=await env.DB.prepare('SELECT * FROM products WHERE sku=?').bind(sku).first();if((old?.version||0)!==d.version)fail(409,'商品已更新，請重新載入');
  const p={sku,family:str(d.family||sku,100),name:str(d.name,200),variant:str(d.variant,100),description:str(d.description||'',12000),category:str(d.category,20),category_id:str(d.category_id||'',100),price:integer(d.price,1,10000000),active:integer(d.active,0,1),images:d.images};
  if(p.category_id){const c=await env.DB.prepare('SELECT kind FROM categories WHERE id=? AND parent IS NOT NULL').bind(p.category_id).first();if(!c)fail(400,'請選擇有效的商品子分類');p.category=c.kind;}
  if(!p.name||!p.variant||!['pen','ink','craft'].includes(p.category)||!Array.isArray(p.images)||p.images.length>6||!p.images.every(imagePath))fail(400,'請確認名稱、規格、分類與照片（最多六張）');
  for(const path of p.images.filter(i=>i.startsWith('/media/')))if(!await env.DB.prepare('SELECT id FROM product_images WHERE id=?').bind(path.slice(7)).first())fail(400,'照片不存在，請重新上傳');
  if(old&&p.family!==old.family)fail(400,'商品群組建立後不可變更');
  const listed=(await env.DB.prepare('SELECT ends_at FROM product_listing WHERE family=?').bind(p.family).first())?.ends_at||'';let ends=listed;
  if(d.ends_at!==undefined){
   ends=str(d.ends_at||'',40);if(ends){if(!Number.isFinite(Date.parse(ends)))fail(400,'請填寫有效的自動下架時間');ends=new Date(ends).toISOString();}
   if(p.active&&ends&&ends!==listed&&ends<=stamp())fail(400,'自動下架時間須晚於現在，或選擇不限時間');
  }
  const opening=(await env.DB.prepare('SELECT starts_at FROM product_opening WHERE family=?').bind(p.family).first())?.starts_at||'';let starts=opening;
  if(d.starts_at!==undefined){
   starts=str(d.starts_at||'',40);if(starts){if(!Number.isFinite(Date.parse(starts)))fail(400,'請填寫有效的自動上架時間');starts=new Date(starts).toISOString();}
   if(p.active&&starts&&starts!==opening&&starts<=stamp())fail(400,'自動上架時間須晚於現在，或選擇立即上架');
  }
  if(starts>stamp()&&ends&&ends<=starts&&(starts!==opening||ends!==listed))fail(400,'自動下架時間須晚於自動上架時間');
  await salesSchema(env);const oldSale=await env.DB.prepare('SELECT * FROM product_sales WHERE family=?').bind(p.family).first();let sale;
  if(d.sale!==undefined&&d.sale!==null){
   if(typeof d.sale!=='object'||Array.isArray(d.sale))fail(400,'優惠活動欄位格式不正確');
   sale={name:str(d.sale.name||'',60),english:str(d.sale.english||'',100),kind:str(d.sale.kind||'',20)};
   if(!sale.name)fail(400,'請填寫優惠活動名稱');
   if(!['percent','amount'].includes(sale.kind))fail(400,'請選擇優惠方式');
   sale.value=integer(d.sale.value,1,sale.kind==='percent'?99:10000000);
   for(const key of ['starts','ends']){const day=str(d.sale[key]||'',10);if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day)fail(400,'請填寫有效的活動開始與結束日期');}
   sale.starts_at=saleStart(d.sale.starts);sale.ends_at=saleEnd(d.sale.ends);
   if(sale.ends_at<=sale.starts_at)fail(400,'活動結束日期不能早於開始日期');
   if(sale.ends_at<=stamp()&&sale.ends_at!==oldSale?.ends_at)fail(400,'活動結束日期不能早於今天');
   const prices=[p.price,...(await rows(env,'SELECT price FROM products WHERE family=? AND sku<>?',p.family,sku)).map(r=>r.price)];
   if(prices.some(n=>salePrice(n,sale)===null))fail(400,'優惠價須至少 NT$1 且低於原價，請確認折數或折抵金額（同商品所有規格都適用）');
  }else if(d.sale===null)sale=null;
  if(p.category==='pen'&&!await env.DB.prepare('SELECT name FROM nib_types WHERE name=? AND active=1').bind(p.variant).first())fail(400,'請先在尖型管理新增或啟用此尖型');
  const statements=old?[env.DB.prepare('UPDATE products SET family=?,name=?,variant=?,description=?,category=?,price=?,images=?,active=?,version=version+1,updated_at=? WHERE sku=? AND version=?').bind(p.family,p.name,p.variant,p.description,p.category,p.price,JSON.stringify(p.images),p.active,stamp(),sku,d.version)]:[env.DB.prepare('INSERT INTO inventory(sku,available) VALUES (?,0)').bind(sku),env.DB.prepare('INSERT INTO products(sku,family,name,variant,description,category,price,images,active,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(sku,p.family,p.name,p.variant,p.description,p.category,p.price,JSON.stringify(p.images),p.active,stamp())];
  statements.push(assertion(env),env.DB.prepare('INSERT OR IGNORE INTO inventory(sku,available) VALUES (?,0)').bind('body-'+p.family),env.DB.prepare('INSERT OR IGNORE INTO product_families(family,stock_sku,confirmed) VALUES (?,?,1)').bind(p.family,'body-'+p.family));
  if(p.category_id)statements.push(env.DB.prepare('INSERT INTO product_categories VALUES (?,?) ON CONFLICT(sku) DO UPDATE SET category_id=excluded.category_id').bind(sku,p.category_id));else statements.push(env.DB.prepare('DELETE FROM product_categories WHERE sku=?').bind(sku));
  if(d.english!==undefined){if(!d.english||typeof d.english!=='object'||Array.isArray(d.english))fail(400,'英文欄位格式不正確');const en={name:str(d.english.name||'',200),variant:str(d.english.variant||'',100),description:str(d.english.description||'',12000)};statements.push(env.DB.prepare('INSERT INTO product_english VALUES (?,?,?,?,?,?,?) ON CONFLICT(sku) DO UPDATE SET name=excluded.name,variant=excluded.variant,description=excluded.description,source_name=excluded.source_name,source_variant=excluded.source_variant,source_description=excluded.source_description').bind(sku,en.name,en.variant,en.description,p.name,p.variant,p.description));}
  if(d.colour!==undefined){
   if(!d.colour||typeof d.colour!=='object'||Array.isArray(d.colour))fail(400,'款式欄位格式不正確');
   const colour={group:str(d.colour.group||'',100),name:str(d.colour.name||'',50),english:str(d.colour.english||'',50)};
   if(colour.group&&!colour.name)fail(400,'填寫同款代碼時，請一併填寫款式');
   if(colour.name){
    if(colour.group&&!/^[a-zA-Z0-9\u3400-\u9fff_-]{1,100}$/.test(colour.group))fail(400,'同款代碼僅能使用中英文字、數字、底線或連字號');
    if(colour.group&&await env.DB.prepare('SELECT family FROM product_colours WHERE grp=? AND name=? AND family<>?').bind(colour.group,colour.name,p.family).first())fail(409,'同款商品已有這個款式');
    statements.push(env.DB.prepare('INSERT INTO product_colours(family,grp,name,english) VALUES (?,?,?,?) ON CONFLICT(family) DO UPDATE SET grp=excluded.grp,name=excluded.name,english=excluded.english').bind(p.family,colour.group,colour.name,colour.english));
   }else statements.push(env.DB.prepare('DELETE FROM product_colours WHERE family=?').bind(p.family));
  }
  if(starts!==opening)statements.push(starts?env.DB.prepare('INSERT INTO product_opening(family,starts_at) VALUES (?,?) ON CONFLICT(family) DO UPDATE SET starts_at=excluded.starts_at').bind(p.family,starts):env.DB.prepare('DELETE FROM product_opening WHERE family=?').bind(p.family));
  if(ends!==listed)statements.push(ends?env.DB.prepare('INSERT INTO product_listing(family,ends_at) VALUES (?,?) ON CONFLICT(family) DO UPDATE SET ends_at=excluded.ends_at').bind(p.family,ends):env.DB.prepare('DELETE FROM product_listing WHERE family=?').bind(p.family));
  if(sale===null&&oldSale)statements.push(env.DB.prepare('DELETE FROM product_sales WHERE family=?').bind(p.family));
  if(sale)statements.push(env.DB.prepare('INSERT INTO product_sales(family,name,english,kind,value,starts_at,ends_at,version) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(family) DO UPDATE SET name=excluded.name,english=excluded.english,kind=excluded.kind,value=excluded.value,starts_at=excluded.starts_at,ends_at=excluded.ends_at,version=excluded.version').bind(p.family,sale.name,sale.english,sale.kind,sale.value,sale.starts_at,sale.ends_at,Date.now()));
  statements.push(audit(env,m,old?'product.update':'product.create',sku,old?{version:old.version,price:old.price,active:old.active,starts_at:opening,ends_at:listed,sale:oldSale}:null,{version:(old?.version||0)+1,price:p.price,active:p.active,starts_at:starts,ends_at:ends,sale:sale===undefined?oldSale:sale},'商品編輯'));await env.DB.batch(statements);return{sku};
 }
 if(path==='/api/admin/stock'&&method==='POST'){fail(409,'請改用筆款共用庫存管理');
  const d=await body(request),sku=str(d.sku,100),delta=integer(d.delta,-100000,100000),expected=integer(d.expected,0,100000000),reason=str(d.reason,500);if(!delta||!reason||expected+delta<0)fail(400,'請填寫增減數量與原因，可售庫存不能小於零');
  await env.DB.batch([env.DB.prepare('UPDATE inventory SET available=available+? WHERE sku=? AND available=? AND available+?>=0').bind(delta,sku,expected,delta),assertion(env),audit(env,m,'stock.adjust',sku,{available:expected},{available:expected+delta},reason)]);return{available:expected+delta};
 }
 if(path==='/api/admin/members'&&method==='GET'){
  const r=await rows(env,"SELECT m.id,m.name,CASE WHEN c.offline=1 THEN c.email ELSE m.email END AS email,COALESCE(c.offline,0) AS offline,json_array_length(COALESCE(c.purchases,'[]')) AS manual_count,m.phone,m.country,m.active,m.created_at,(SELECT count(*) FROM member_orders mo WHERE mo.member_id=m.id) AS order_count,EXISTS(SELECT 1 FROM admin_members a WHERE a.member_id=m.id AND a.active=1) AS is_admin FROM members m LEFT JOIN member_contacts c ON c.member_id=m.id WHERE (CASE WHEN c.offline=1 THEN c.email ELSE m.email END LIKE ? ESCAPE '\\' OR m.name LIKE ? ESCAPE '\\') ORDER BY m.created_at DESC,m.id LIMIT 21 OFFSET ?",pattern(url),pattern(url),(page(url)-1)*20);return{members:r.slice(0,20),hasMore:r.length>20};
 }
 if(path==='/api/admin/member'&&method==='GET'){
  const id=str(url.searchParams.get('id')||'',100),member=await env.DB.prepare('SELECT id,name,email,phone,address,birthday,country,active,created_at,updated_at FROM members WHERE id=?').bind(id).first();if(!member)fail(404,'找不到會員');
  const orders=await rows(env,'SELECT o.order_number,o.total,o.status,o.created_at,o.items FROM orders o JOIN member_orders mo ON mo.order_number=o.order_number WHERE mo.member_id=? ORDER BY o.created_at DESC LIMIT 21 OFFSET ?',id,(page(url)-1)*20);const contact=await env.DB.prepare('SELECT * FROM member_contacts WHERE member_id=?').bind(id).first();if(contact?.offline)member.email=contact.email;return{profile_version:contact?.version||0,offline:!!contact?.offline,purchases:JSON.parse(contact?.purchases||'[]'),member,orders:orders.slice(0,20),hasMore:orders.length>20,service:await memberService(env,id)};
 }

 if(path==='/api/admin/member-profile'&&method==='POST'){
  const d=await body(request),creating=!d.id,id=creating?crypto.randomUUID():str(d.id,100),old=creating?null:await env.DB.prepare('SELECT * FROM members WHERE id=?').bind(id).first();if(!creating&&!old)fail(404,'找不到會員');if(old&&d.updated_at!==old.updated_at)fail(409,'基本資料已更新，請重新開啟會員');
  const contact=creating?null:await env.DB.prepare('SELECT * FROM member_contacts WHERE member_id=?').bind(id).first(),version=integer(d.version,0,1000000);if(version!==(contact?.version||0))fail(409,'資料已更新，請重新開啟會員');
  const name=str(d.name,100),birthday=str(d.birthday||'',10),country=str(d.country||'',2),phone=str(d.phone||'',40),address=str(d.address||'',500),email=str(d.email||'',254).toLowerCase();
  if(!name)fail(400,'請填寫姓名');if(birthday&&(warrantyDate(birthday)<'1900-01-01'||birthday>stamp().slice(0,10)))fail(400,'請確認生日，不能是未來日期');if(country&&!COUNTRY_CODES.includes(country))fail(400,'請選擇有效國家');if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail(400,'請確認電子郵件');if(old&&!contact?.offline&&email!==old.email.toLowerCase())fail(400,'網站登入信箱不可在此更改');
  if(!Array.isArray(d.purchases)||d.purchases.length>100)fail(400,'最多可登錄 100 筆購買紀錄');
  const purchases=d.purchases.map(p=>{const product=str(p.product,200),date=warrantyDate(p.date),quantity=integer(p.quantity,1,9999),amount=p.amount===''?'':integer(p.amount,0,100000000),source=str(p.source||'',200),note=str(p.note||'',1000),pid=p.id?str(p.id,100):crypto.randomUUID();if(!product)fail(400,'請填寫購買商品');return{id:pid,product,date,quantity,amount,source,note};});
  if(new Set(purchases.map(p=>p.id)).size!==purchases.length)fail(400,'購買紀錄不可重複');if(JSON.parse(contact?.purchases||'[]').some(p=>!purchases.some(n=>n.id===p.id)))fail(400,'請保留既有購買紀錄，可修改內容或備註');
  const updated=stamp(),offline=creating||!!contact?.offline;
  const statements=creating?[env.DB.prepare('INSERT INTO members(id,email,password_hash,name,birthday,country,phone,address,active,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,0,?,?)').bind(id,id+'@offline.invalid','offline-contact',name,birthday,country,phone,address,updated,updated)]:[env.DB.prepare('UPDATE members SET name=?,birthday=?,country=?,phone=?,address=?,updated_at=? WHERE id=? AND updated_at=?').bind(name,birthday,country,phone,address,updated,id,old.updated_at),assertion(env)];
  statements.push(version===0?env.DB.prepare('INSERT INTO member_contacts(member_id,offline,email,purchases,version) VALUES (?,?,?,?,1) ON CONFLICT(member_id) DO NOTHING').bind(id,offline?1:0,email,JSON.stringify(purchases)):env.DB.prepare('UPDATE member_contacts SET email=?,purchases=?,version=version+1 WHERE member_id=? AND version=?').bind(email,JSON.stringify(purchases),id,version),assertion(env),audit(env,m,creating?'member.create':'member.profile',id,{version},{version:version+1,name,purchase_count:purchases.length},'會員基本資料與手動購買紀錄'));
  await env.DB.batch(statements);return{id};
 }

 if(path==='/api/admin/member-service'&&method==='POST'){
  const d=await body(request),id=str(d.id,100),number=str(d.member_number,60),version=integer(d.version,0,1000000);
  if(!await env.DB.prepare('SELECT id FROM members WHERE id=?').bind(id).first())fail(404,'找不到會員');
  if(!Array.isArray(d.warranties)||d.warranties.length>100)fail(400,'每位會員最多登錄 100 筆保固');
  const warranties=d.warranties.map(w=>{const product=str(w.product,200),card=str(w.card,100),start_date=warrantyDate(w.start_date),end_date=warrantyDate(w.end_date),order_number=str(w.order_number||'',60),note=str(w.note||'',1000),wid=w.id?str(w.id,100):crypto.randomUUID();if(!product||!card)fail(400,'請填寫商品名稱與保固卡編號');if(end_date<start_date)fail(400,'保固到期日不能早於開始日');return {id:wid,product,card,start_date,end_date,order_number,note};});
  if(new Set(warranties.map(w=>w.card)).size!==warranties.length||new Set(warranties.map(w=>w.id)).size!==warranties.length)fail(400,'保固卡編號不能重複');
  for(const w of warranties)if(w.order_number&&!await env.DB.prepare('SELECT order_number FROM member_orders WHERE member_id=? AND order_number=?').bind(id,w.order_number).first())fail(400,'關聯訂單必須屬於這位會員；舊購買資料請將訂單欄留空並填入備註');
  await serviceSchema(env);const old=await memberService(env,id);if(old.version!==version)fail(409,'會員保固資料已更新，請重新開啟後再修改');
  if(old.warranties.some(w=>!warranties.some(n=>n.id===w.id)))fail(400,'既有保固紀錄須保留，可編輯內容及備註');
  const updated={member_number:number,version:version+1,warranties};
  try{await env.DB.batch([
   ...(version===0?[env.DB.prepare('INSERT INTO member_service(member_id,member_number,version,updated_at) VALUES (?,?,1,?) ON CONFLICT(member_id) DO NOTHING').bind(id,number||null,stamp())]:[env.DB.prepare('UPDATE member_service SET member_number=?,version=version+1,updated_at=? WHERE member_id=? AND version=?').bind(number||null,stamp(),id,version)]),assertion(env),
   env.DB.prepare('DELETE FROM member_warranties WHERE member_id=?').bind(id),
   ...warranties.map(w=>env.DB.prepare('INSERT INTO member_warranties(id,member_id,product,card,start_date,end_date,order_number,note) VALUES (?,?,?,?,?,?,?,?)').bind(w.id,id,w.product,w.card,w.start_date,w.end_date,w.order_number,w.note)),
   audit(env,m,'member.service',id,old,updated,'會員編號與保固資料')
  ]);}catch(e){if(e.message?.includes('UNIQUE constraint failed'))fail(409,'會員編號或保固卡編號已被使用，請確認後再儲存');throw e;}
  return {service:updated};
 }

 if(path==='/api/admin/member'&&method==='PATCH'){
  const d=await body(request),id=str(d.id,100),next=integer(d.active,0,1),expected=integer(d.expected,0,1),reason=str(d.reason,500);if(!reason||id===m.id||await env.DB.prepare('SELECT member_id FROM admin_members WHERE member_id=? AND active=1').bind(id).first())fail(400,'不能從會員管理停用自己或管理員，請填寫一般會員異動原因');
  await env.DB.batch([env.DB.prepare('UPDATE members SET active=?,updated_at=? WHERE id=? AND active=?').bind(next,stamp(),id,expected),assertion(env),env.DB.prepare('DELETE FROM member_sessions WHERE member_id=?').bind(id),env.DB.prepare('DELETE FROM admin_sessions WHERE member_id=?').bind(id),audit(env,m,'member.status',id,{active:expected},{active:next},reason)]);return{};
 }
 if(path==='/api/admin/order-management'&&method==='GET'){
  const number=str(url.searchParams.get('order')||'',60);if(!await env.DB.prepare('SELECT order_number FROM orders WHERE order_number=?').bind(number).first())fail(404,'找不到訂單');
  const management=await env.DB.prepare('SELECT * FROM order_management WHERE order_number=?').bind(number).first();const remittance=await env.DB.prepare("SELECT provider,remittance_last5,remittance_date,reported_at,due_at FROM payment_attempts WHERE order_number=? AND (provider='bank' OR (provider='linepay' AND bank_details='linepay-qr-v1'))").bind(number).first();return{management:management||{admin_note:'',carrier:'',tracking:'',version:0},remittance,firstGift:await firstGiftForOrder(env,number),gift:await (async()=>{const regular=await env.DB.prepare('SELECT * FROM order_gifts WHERE order_number=?').bind(number).first(),first=await firstGiftForOrder(env,number);return first?{description:[regular?.description,'首購贈品：'+first.description].filter(Boolean).join('；'),kind:first.kind}:regular;})(),discount:await env.DB.prepare('SELECT * FROM order_discounts WHERE order_number=?').bind(number).first()};
 }
 if(path==='/api/admin/order-management'&&method==='POST'){
  const d=await body(request),number=str(d.orderNumber,60),note=str(d.admin_note||'',4000),carrier=str(d.carrier||'',100),tracking=str(d.tracking||'',100),version=integer(d.version,0,1000000);if(!await env.DB.prepare('SELECT order_number FROM orders WHERE order_number=?').bind(number).first())fail(404,'找不到訂單');
  const old=await env.DB.prepare('SELECT * FROM order_management WHERE order_number=?').bind(number).first();if((old?.version||0)!==version)fail(409,'訂單備註已變更，請重新載入');
  const stmt=old?env.DB.prepare('UPDATE order_management SET admin_note=?,carrier=?,tracking=?,version=version+1,updated_at=? WHERE order_number=? AND version=?').bind(note,carrier,tracking,stamp(),number,version):env.DB.prepare('INSERT INTO order_management(order_number,admin_note,carrier,tracking,updated_at) VALUES (?,?,?,?,?)').bind(number,note,carrier,tracking,stamp());await env.DB.batch([stmt,assertion(env),audit(env,m,'order.notes',number,{version},{version:version+1},'更新內部備註與物流資料')]);return{};
 }
 if(path==='/api/admin/audit'&&method==='GET'){const r=await rows(env,'SELECT * FROM commerce_audit ORDER BY created_at DESC,id DESC LIMIT 21 OFFSET ?',(page(url)-1)*20);return{records:r.slice(0,20),hasMore:r.length>20};}
 return null;
}
