// Canonical recipes: checkout derives these parts on the server, never from the cart.
export const notebookColours = {amber:'琥珀褐',pine:'松菸翠',blue:'天青釉'};
const colours=Object.keys(notebookColours);
export const notebookSingles=['large','small'].flatMap(size=>colours.map(colour=>`change-tr-${size}-${colour}`));
export const bundleRecipes={
 'change-tr-small-three':colours.map(colour=>({sku:`change-tr-small-${colour}`,units:1})),
 'change-tr-large-three':colours.map(colour=>({sku:`change-tr-large-${colour}`,units:1})),
 ...Object.fromEntries(colours.flatMap(large=>colours.map(small=>[`change-tr-mix-${large}-${small}`,[{sku:`change-tr-large-${large}`,units:1},{sku:`change-tr-small-${small}`,units:1}]]))),
 'change-mug-pair':[{sku:'change-mug-single',units:2}]
};
export const notebookSkus=[...notebookSingles,...Object.keys(bundleRecipes).filter(s=>s.startsWith('change-tr-'))];
export const mugSkus=['change-mug-single','change-mug-pair'];
// Listing times cover every variant of a product. No row means no start time or no deadline.
const listingReady=new WeakSet();
export async function listingSchema(env){
 if(listingReady.has(env.DB))return;
 await env.DB.batch([env.DB.prepare('CREATE TABLE IF NOT EXISTS product_listing(family TEXT PRIMARY KEY,ends_at TEXT NOT NULL)'),env.DB.prepare('CREATE TABLE IF NOT EXISTS product_opening(family TEXT PRIMARY KEY,starts_at TEXT NOT NULL)')]);listingReady.add(env.DB);
}
export const listingOpen=family=>`(NOT EXISTS(SELECT 1 FROM product_listing l WHERE l.family=${family} AND l.ends_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now')) AND NOT EXISTS(SELECT 1 FROM product_opening o WHERE o.family=${family} AND o.starts_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')))`;
// One English name per nib, plus earlier names so carts filled before a rename still check out.
const nibReady=new WeakSet();
export async function nibSchema(env){
 if(nibReady.has(env.DB))return;
 await env.DB.batch([env.DB.prepare('CREATE TABLE IF NOT EXISTS nib_english(name TEXT PRIMARY KEY,english TEXT NOT NULL)'),env.DB.prepare('CREATE TABLE IF NOT EXISTS nib_renames(former TEXT PRIMARY KEY,name TEXT NOT NULL)')]);nibReady.add(env.DB);
}
export const nibColumns=",CASE WHEN p.category='pen' THEN (SELECT english FROM nib_english WHERE name=p.variant) END AS nib_english,CASE WHEN p.category='pen' THEN (SELECT json_group_array(former) FROM nib_renames WHERE name=p.variant) END AS nib_former";
export const formerNibs=p=>JSON.parse(p.nib_former||'[]');
export async function bundleParts(env,sku){
 const recipe=bundleRecipes[sku];if(!recipe)return null;await listingSchema(env);
 return Promise.all(recipe.map(async part=>{
  const p=await env.DB.prepare('SELECT p.sku,p.version,p.active,p.family,f.stock_sku,f.confirmed,i.available,'+listingOpen('p.family')+' AS open FROM products p JOIN product_families f ON f.family=p.family JOIN inventory i ON i.sku=f.stock_sku WHERE p.sku=?').bind(part.sku).first();
  return {...part,...p,ready:!!p&&p.active===1&&p.open===1&&p.confirmed===1};
 }));
}
export function bundleAvailable(parts){return parts.every(p=>p.ready)?Math.max(0,Math.min(...parts.map(p=>Math.floor(p.available/p.units)))):0;}
export async function bundleAvailability(env,p){const parts=await bundleParts(env,p.sku);return parts?{...p,available:bundleAvailable(parts)}:p;}
export function stockCounts(items){
 const counts=new Map();
 for(const item of items)for(const part of item.stockComponents||[{stockId:item.stockId||item.id,units:1}]){
  counts.set(part.stockId,(counts.get(part.stockId)||0)+item.quantity*part.units);
 }
 return counts;
}

// Limited-time offers cover every variant of a product; dates are whole days in Taiwan time.
// kind 'percent' stores the share still paid (80 = 8 折); kind 'amount' stores the NT$ taken off.
const salesReady=new WeakSet();
export async function salesSchema(env){
 if(salesReady.has(env.DB))return;
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS product_sales(family TEXT PRIMARY KEY,name TEXT NOT NULL,english TEXT NOT NULL DEFAULT '',kind TEXT NOT NULL CHECK(kind IN ('percent','amount')),value INTEGER NOT NULL CHECK(value>0),starts_at TEXT NOT NULL,ends_at TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1)").run();salesReady.add(env.DB);
}
const DAY=86400000,taiwanDay=stamp=>new Date(stamp+8*3600000).toISOString().slice(0,10);
export const saleStart=day=>new Date(Date.parse(day+'T00:00:00+08:00')).toISOString();
export const saleEnd=day=>new Date(Date.parse(day+'T00:00:00+08:00')+DAY).toISOString();
export const saleDays=s=>({starts:taiwanDay(Date.parse(s.starts_at)),ends:taiwanDay(Date.parse(s.ends_at)-1)});
export function salePrice(price,sale){
 const n=sale.kind==='percent'?Math.round(price*sale.value/100):price-sale.value;
 return n>=1&&n<price?n:null;
}
export async function activeSales(env,stamp=Date.now()){
 await salesSchema(env);const now=new Date(stamp).toISOString();
 return new Map((await env.DB.prepare('SELECT * FROM product_sales WHERE starts_at<=? AND ends_at>?').bind(now,now).all()).results.map(s=>[s.family,s]));
}
export function withSale(product,sales){
 const sale=sales.get(product.family),price=sale&&salePrice(product.price,sale);
 return price?{...product,price,sale:{original:product.price,name:sale.name,english:sale.english,...saleDays(sale)}}:product;
}
