import {bundleRecipes} from './product-bundles.js';
import {newCouponCode} from './coupon-code.js';
import {youtubeId} from './content-model.js';
import {translateText} from './i18n.js';
export async function init({api,node,message}){
 const section=new URLSearchParams(location.search).get('section'),view=document.getElementById('manage-view'),editor=document.getElementById('editor');
 if(!['stock','nibs','coupons','categories'].includes(section))return false;
 document.getElementById('heading').textContent={stock:'筆款共用庫存與影片',nibs:'尖型管理',coupons:'優惠券管理',categories:'品牌／商品分類'}[section];
 const button=(label,fn)=>{const b=node('button',label);b.type='button';b.onclick=async()=>{try{await fn();}catch(e){message(e.message);}};return b;};
 function field(f,label,value='',type='text'){const l=node('label',label),i=node(type==='textarea'?'textarea':'input');if(type!=='textarea')i.type=type;i.value=value;l.append(i);f.append(l);return i;}
 function select(f,label,value,options){const l=node('label',label),i=node('select');for(const [v,t]of options){const o=node('option',t);o.value=v;i.append(o);}i.value=value;l.append(i);f.append(l);return i;}
 function form(title){editor.replaceChildren();const f=node('form');f.className='manage-form';f.append(node('h2',title));editor.append(f);f.scrollIntoView({behavior:'smooth'});return f;}
 function submit(f,fn){const b=node('button','儲存設定');b.type='submit';f.append(b);f.onsubmit=async e=>{e.preventDefault();b.disabled=true;try{const note=await fn();editor.replaceChildren();await load();message(typeof note==='string'&&note?note:'設定已儲存。');}catch(e){message(e.message);}finally{b.disabled=false;}};}
 function card(title,detail,fn){const c=node('section');c.className='manage-form';c.append(node('h2',title),node('p',detail),button('管理',fn));view.append(c);}
 async function stock(p){if(bundleRecipes[p.family]){const f=form(p.name+'｜組合庫存');f.append(node('p','此組合依各單品庫存自動計算，請至對應單本或單杯調整實際庫存。組合不另行入庫。'));return;}const f=form(p.name+'｜共用筆身');f.append(node('p',p.confirmed?`可售 ${p.available} 件，已售 ${p.sold} 件。各尖型共用此數量。`:`待核對：舊規格庫存合計 ${p.legacy_available}，僅供查閱，不能視為筆身數量。請填入實際可售筆身數量，排除未完成訂單已保留的筆身。`));
  const delta=field(f,p.confirmed?'增減數量（入庫正數、盤損負數）':'實際可售筆身數量',0,'number');delta.min=p.confirmed?-100000:0;delta.max=100000;
  const reason=field(f,'庫存核對／異動原因','','textarea'),threshold=field(f,'低庫存提醒門檻',p.threshold,'number');threshold.min=0;threshold.max=100000;
  const video=field(f,'YouTube 網址或嵌入碼',p.video?'https://youtu.be/'+p.video:'','textarea');video.maxLength=4000;
  f.append(node('p','影片會直接嵌入商品頁播放。貼上 YouTube 分享網址或 iframe 嵌入程式碼即可；若只更新影片，庫存增減填 0，原因填「更新商品影片」。'));
  const videoPreview=node('div');f.append(button('預覽商品影片',()=>{videoPreview.replaceChildren();if(!video.value.trim())return;const frame=node('iframe');frame.src='https://www.youtube-nocookie.com/embed/'+youtubeId(video.value);frame.title='商品影片預覽';frame.allowFullscreen=true;frame.allow='encrypted-media; picture-in-picture; fullscreen';frame.referrerPolicy='strict-origin-when-cross-origin';frame.style.cssText='width:100%;aspect-ratio:16/9;border:0';videoPreview.append(frame);}),videoPreview);
  submit(f,()=>api('/api/admin/family','POST',{family:p.family,version:p.version,expected:p.available,delta:Number(delta.value),reason:reason.value,threshold:Number(threshold.value),video:video.value,confirm:true}));
 }
 function nib(p={name:'',active:1}){const f=form(p.name?'編輯尖型：'+p.name:'新增尖型'),name=field(f,'尖型名稱',p.name);name.required=true;name.maxLength=100;const known=translateText(p.name),english=field(f,'英文名稱（英文版網站顯示，選填）',p.english||(known!==p.name?known:'')||p.product_english||'');english.maxLength=100;const active=select(f,'是否供商品選用',String(p.active),[['1','啟用'],['0','停用']]);
  if(p.name)f.append(node('p',(p.used?'目前有 '+p.used+' 項商品規格使用此尖型。':'目前沒有商品使用此尖型。')+'更改名稱後，所有使用此尖型的商品與同名的選購指南標題會一起更新；已成立的訂單保留原名稱。改名時請一併確認英文名稱。'));f.append(node('p','停用後不供新訂單選擇，舊訂單規格保留。'));
  submit(f,async()=>{const d=await api('/api/admin/nibs','POST',{previous:p.name,name:name.value,english:english.value,active:Number(active.value)});return d.renamed?'尖型名稱已更新，'+d.products+' 項商品規格'+(d.guides?'與 '+d.guides+' 篇選購指南標題':'')+'已一起更改。':'';});}
 // New coupons start with a generated code; it can be regenerated or typed over. Saved codes never change.
 function codeField(f,label,p){
  const code=field(f,label,p.version?p.code:newCouponCode());code.required=true;code.readOnly=!!p.version;
  if(!p.version){code.minLength=code.maxLength=8;code.pattern='[A-Za-z0-9]{8}';code.title='8 碼英文字母與數字';code.autocomplete='off';code.style.textTransform='uppercase';f.append(node('p','系統已自動產生 8 碼代碼（大寫英文＋數字），也可自行輸入 8 碼。'),button('重新產生代碼',()=>{code.value=newCouponCode();}));}
  return code;
 }
 const localDate=v=>{const d=new Date(v);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
 async function coupon(p={code:'',kind:'fixed',amount:100,minimum:1000,maximum:100,scope:'all',target:'',starts:new Date().toISOString(),ends:new Date(Date.now()+30*86400000).toISOString(),quota:100,active:0,version:0}){
  const f=form('優惠券設定'),code=codeField(f,'折扣碼（建立後固定）',p);
  const kind=select(f,'折抵方式',p.kind,[['fixed','固定金額'],['percent','百分比折抵（10 表示折抵 10%，即九折）'],['gift','贈送商品']]),amount=field(f,'折抵金額／百分比',p.amount,'number'),minimum=field(f,'適用商品最低消費金額',p.minimum,'number'),maximum=field(f,'最高折抵金額',p.maximum,'number');
  const giftText=field(f,'贈品／優惠說明（例如：贈送 wugong 墨水 1 瓶）',p.gift_text||'','textarea');giftText.maxLength=500;
  const giftKind=select(f,'贈品類型',p.gift_kind||'other',[['other','其他贈品'],['ink','墨水（僅寄送台灣）']]);
  function limits(){const gift=kind.value==='gift';amount.min=gift?0:1;maximum.min=gift?0:1;amount.max=kind.value==='percent'?100:10000000;giftText.required=gift;if(gift){amount.value=0;maximum.value=0;}giftKind.parentElement.hidden=!gift;}
  kind.onchange=limits;limits();
  f.append(node('p','贈品券折抵金額及最高折抵金額填 0。贈品說明會記錄於訂單，請人工備貨；不會自動扣除贈品庫存。墨水贈品須選擇墨水類型，海外訂單不可使用。'));
  const categories=(await api('/api/admin/categories')).categories;
  const brands=categories.filter(c=>!c.parent),order=['wugong','change','mellowisle'];brands.sort((a,b)=>(order.indexOf(a.id)+1||99)-(order.indexOf(b.id)+1||99));
  // Older coupons limited to one brand open as a brand coupon with that brand ticked.
  const savedBrands=p.brands||(p.scope==='category'&&brands.some(b=>b.id===p.target)?[p.target]:[]);
  const scope=select(f,'適用範圍',savedBrands.length?'brand':p.scope,[['all','全部商品'],['brand','指定品牌（可複選）'],['category','指定分類'],['family','指定商品']]);const families=(await api('/api/admin/families')).families;
  const brandBox=node('fieldset');brandBox.style.cssText='border:1px solid #75654c;border-radius:4px;padding:12px 16px;margin:0 0 16px';brandBox.append(node('legend','適用品牌（可勾選 1 個或多個）'));
  const brandChecks=brands.map(b=>{const l=node('label'),i=node('input');i.type='checkbox';i.value=b.id;i.checked=savedBrands.includes(b.id);i.style.cssText='width:20px;height:20px;margin:0;flex:none';l.style.cssText='display:flex;align-items:center;gap:10px;margin:8px 0;cursor:pointer';l.append(i,node('span',b.name));brandBox.append(l);return i;});f.append(brandBox);
  const target=select(f,'適用商品／分類','',[]);
  function targets(){
   const options=scope.value==='category'?[['pen','全部手工鋼筆'],['ink','全部手工墨水'],['craft','全部其他商品'],...categories.filter(c=>c.parent).map(c=>[c.id,(brands.find(b=>b.id===c.parent)?.name||'')+'／'+c.name])]:scope.value==='family'?families.map(x=>[x.family,x.name]):[];
   target.replaceChildren(...[['','請選擇'],...options].map(([value,label])=>{const o=node('option',label);o.value=value;return o;}));
   target.value=scope.value===p.scope&&options.some(([value])=>value===p.target)?p.target:'';
   target.parentElement.style.display=options.length?'':'none';brandBox.style.display=scope.value==='brand'?'':'none';
  }
  scope.onchange=targets;targets();
  const starts=field(f,'開始時間（本地時間）',localDate(p.starts),'datetime-local'),ends=field(f,'結束時間（本地時間）',localDate(p.ends),'datetime-local'),quota=field(f,'總使用名額',p.quota,'number'),active=select(f,'狀態',String(p.active),[['0','停用／草稿'],['1','啟用']]);
  f.append(node('p','每筆訂單限一張；每位會員同一張券限一次。僅折抵適用商品，不含運費；未付款保留名額，逾期釋放。折抵後須至少 NT$1。'));
  submit(f,()=>{const chosen=brandChecks.filter(i=>i.checked).map(i=>i.value);if(scope.value==='brand'&&!chosen.length)throw Error('請至少勾選一個適用品牌');return api('/api/admin/coupon','POST',{code:code.value,kind:kind.value,gift_text:giftText.value,gift_kind:giftKind.value,amount:Number(amount.value),minimum:Number(minimum.value),maximum:Number(maximum.value),scope:scope.value,target:target.value,brands:chosen,starts:new Date(starts.value).toISOString(),ends:new Date(ends.value).toISOString(),quota:Number(quota.value),active:Number(active.value),version:p.version});});
  if(p.version){f.append(node('h3','使用／保留紀錄'));const {claims}=await api('/api/admin/coupon?code='+encodeURIComponent(p.code));for(const r of claims){const a=node('a',r.order_number+'｜會員 '+r.member_id+'｜折抵 NT$'+r.discount+'｜'+r.status);a.href='/admin-order-detail.html?order='+encodeURIComponent(r.order_number);const row=node('p');row.append(a);f.append(row);}}
 }
 async function category(p={id:'',name:'',parent:'',kind:'pen',version:0}){
  const categories=(await api('/api/admin/categories')).categories,f=form(p.version?'編輯品牌／分類':'新增品牌／分類');
  const name=field(f,'名稱',p.name);name.required=true;name.maxLength=100;
  const parent=select(f,'所屬品牌（選新增品牌可建立品牌項目）',p.parent||'',[['','新增品牌'],...categories.filter(c=>!c.parent).map(c=>[c.id,c.name])]);
  const kind=select(f,'商品類型',p.kind||'pen',[['pen','鋼筆（選擇尖型）'],['ink','墨水（僅寄送台灣）'],['craft','其他商品（筆記本、工藝收藏等）']]);
  parent.disabled=kind.disabled=!!p.version;const toggle=()=>kind.parentElement.hidden=!parent.value;parent.onchange=toggle;toggle();
  f.append(node('p','品牌下可新增多個分類。儲存後會自動建立分類商品列表網址；商品在商品管理中選擇此分類。商品類型用於尖型選單與墨水寄送限制。'));
  submit(f,()=>api('/api/admin/categories','POST',{id:p.id,name:name.value,parent:parent.value,kind:kind.value,version:p.version}));
 }
 async function firstCode(p={code:'',title:'首購會員贈品券',description:'',region:'TW',kind:'other',active:0,version:0}){
  const f=form(p.version?'修改首購專用券':'新增首購專用券');f.append(node('p','如贈品送完，將以其他贈品替代。海外替代贈品不含墨水。'));const code=codeField(f,'首購券代碼（建立後固定）',p);
  const title=field(f,'首購券名稱',p.title),description=field(f,'贈送商品與數量',p.description,'textarea'),region=select(f,'適用收件地區',p.region,[['TW','台灣'],['overseas','海外'],['all','台灣與海外']]),kind=select(f,'贈品類型',p.kind,[['other','筆記本／其他非墨水商品'],['ink','墨水（僅台灣）']]),active=select(f,'狀態',String(p.active),[['0','停用／草稿'],['1','啟用']]);title.required=description.required=true;title.maxLength=100;description.maxLength=500;
  f.append(node('p','使用資格：首次購買吾鋼或藏娥商品，且兩品牌折扣後合計滿 NT$500；旅鼠宅工坊商品不計入。每位會員、每支收件電話首購優惠合計限一次，更換首購券代碼也不能重複領取。可與一張一般活動優惠券一起使用。'),node('p','會員在結帳頁的「首購券代碼」輸入此代碼。指定首購券會取代原本自動首購贈品，不會重複贈送。修改或重新啟用不會清除使用紀錄，已成立訂單保留原贈品。'));
  submit(f,()=>api('/api/admin/first-coupons','POST',{code:code.value,title:title.value,description:description.value,region:region.value,kind:kind.value,active:Number(active.value),version:p.version}));
 }
 // Automatic first-purchase coupons: no code, one active benefit per brand.
 async function firstOffer(p={id:'',title:'',english:'',description:'',english_description:'',brands:[],kind:'shipping',amount:100,maximum:0,overseas_amount:60,minimum:0,gift_text:'',gift_kind:'other',region:'all',active:0,version:0}){
  const f=form(p.version?'修改首購券':'新增首購券'),title=field(f,'首購券名稱',p.title),english=field(f,'英文名稱（選填）',p.english);title.required=true;title.maxLength=english.maxLength=100;
  const brands=(await api('/api/admin/categories')).categories.filter(c=>!c.parent),box=node('fieldset');box.style.cssText='border:1px solid #75654c;border-radius:4px;padding:12px 16px;margin:0 0 16px';box.append(node('legend','適用品牌（可勾選 1 個或多個；勾選多個時合併計算首購）'));
  const checks=brands.map(b=>{const l=node('label'),i=node('input');i.type='checkbox';i.value=b.id;i.checked=p.brands.includes(b.id);i.style.cssText='width:20px;height:20px;margin:0;flex:none';l.style.cssText='display:flex;align-items:center;gap:10px;margin:8px 0;cursor:pointer';l.append(i,node('span',b.name));box.append(l);return i;});f.append(box);
  const kind=select(f,'折抵方式',p.kind,[['fixed','固定金額'],['percent','百分比折抵（10 表示折抵 10%，即九折）'],['gift','贈送商品'],['shipping','折抵運費（台灣免運，海外折抵固定金額）']]);
  const amount=field(f,'折抵金額／百分比',p.amount||100,'number'),maximum=field(f,'最高折抵金額（0 表示不限）',p.maximum,'number'),overseas=field(f,'海外運費折抵金額（新台幣）',p.overseas_amount||60,'number'),giftText=field(f,'贈送商品與數量',p.gift_text,'textarea'),giftKind=select(f,'贈品類型',p.gift_kind,[['other','其他贈品'],['ink','墨水（僅寄送台灣）']]);giftText.maxLength=300;
  const region=select(f,'適用收件地區',p.region,[['all','台灣與海外'],['TW','台灣'],['overseas','海外']]),minimum=field(f,'適用品牌最低消費（折扣後；0 表示不限金額）',p.minimum,'number');minimum.min=0;
  const description=field(f,'說明文字（顯示於會員中心）',p.description,'textarea'),englishDescription=field(f,'英文說明（選填）',p.english_description,'textarea');description.required=true;description.maxLength=300;englishDescription.maxLength=500;
  const active=select(f,'狀態',String(p.active),[['0','停用／草稿'],['1','啟用']]);
  const toggle=()=>{const k=kind.value,show=(input,on)=>{input.parentElement.style.display=on?'':'none';input.disabled=!on;};show(amount,['fixed','percent'].includes(k));show(maximum,k==='percent');show(overseas,k==='shipping'&&region.value!=='TW');show(giftText,k==='gift');show(giftKind,k==='gift');amount.min=1;amount.max=k==='percent'?99:10000000;maximum.min=0;overseas.min=1;giftText.required=k==='gift';};kind.onchange=region.onchange=toggle;toggle();
  f.append(node('p','符合首購資格時由系統自動套用，會員不用輸入代碼。每位會員、每支收件電話限用一次，可與其他優惠同時使用；訂單取消或逾期後恢復資格。'),node('p','同一品牌只能有一張啟用中的首購券，避免重複優惠。修改只影響之後的新訂單。購物須知的文字不會自動更改。'));
  submit(f,()=>api('/api/admin/first-offers','POST',{id:p.id,version:p.version,title:title.value,english:english.value,description:description.value,english_description:englishDescription.value,brands:checks.filter(i=>i.checked).map(i=>i.value),kind:kind.value,amount:Number(amount.value),maximum:Number(maximum.value),overseas_amount:Number(overseas.value),minimum:Number(minimum.value),gift_text:giftText.value,gift_kind:giftKind.value,region:region.value,active:Number(active.value)}));
 }
 async function firstPurchase(p){
  const settings=(await api('/api/admin/first-purchase')).settings;p=p||settings[0];const f=form('首購贈品優惠券設定');
  f.append(node('p','如贈品送完，將以其他贈品替代。海外替代贈品不含墨水。'));const region=select(f,'適用收件地區',p.region,[['TW','台灣'],['overseas','海外']]);region.onchange=()=>firstPurchase(settings.find(s=>s.region===region.value));
  const title=field(f,'首購優惠券名稱',p.title),description=field(f,'贈送商品與數量',p.description,'textarea'),kind=select(f,'贈品類型',p.kind,[['other','筆記本／其他非墨水商品'],['ink','墨水（僅台灣）']]),active=select(f,'自動贈送狀態',String(p.active),[['1','啟用'],['0','暫停贈送']]);title.required=description.required=true;title.maxLength=100;description.maxLength=500;
  f.append(node('p','首次購買吾鋼或藏娥商品，兩品牌折扣後合計滿 NT$500 時，依實際收件國家自動套用，無需輸入折扣碼。每位會員、每支收件電話國內海外合計限一次。未完成訂單先保留資格，管理員完成訂單後才記為已領取；取消或逾期後恢復資格。'),node('p','每個地區使用一組目前的首購贈品設定；可更改名稱、商品、數量或暫停。只影響後續新訂單，既有訂單的贈品保留。贈品由管理員依訂單備貨，不扣除商品庫存。'),node('p','一般折扣碼每張訂單限一張；首購贈品另行自動套用，可與一般優惠券一起使用。'));
  submit(f,()=>api('/api/admin/first-purchase','POST',{region:p.region,title:title.value,description:description.value,kind:kind.value,active:Number(active.value),version:p.version}));
 }
 async function load(){view.replaceChildren();message('');if(section==='stock'){const {families}=await api('/api/admin/families');view.append(node('p','每個筆款只有一筆共用庫存；舊庫存須核對後才開放購買。'));for(const p of families)card(p.name,bundleRecipes[p.family]?'組合商品｜共用單品庫存':(!p.confirmed?'⚠ 待核對庫存':p.available<=p.threshold?'⚠ 低庫存':'庫存正常')+'｜可售 '+p.available+'｜提醒門檻 '+p.threshold,()=>stock(p));}
  if(section==='categories'){view.append(button('＋ 新增品牌／分類',()=>category()));const {categories}=await api('/api/admin/categories');for(const b of categories.filter(c=>!c.parent)){card(b.name,'品牌',()=>category(b));for(const c of categories.filter(c=>c.parent===b.id)){card(b.name+'／'+c.name,({pen:'鋼筆',ink:'墨水',craft:'其他商品'})[c.kind],()=>category(c));const a=node('a','查看前台分類頁');a.href='/shop.html?category='+encodeURIComponent(c.id);a.target='_blank';a.rel='noopener';view.append(a);}}}
  if(section==='nibs'){view.append(button('＋ 新增尖型',()=>nib()));for(const p of (await api('/api/admin/nibs')).nibs)card(p.name,(p.active?'啟用':'停用')+'｜'+p.used+' 項商品規格使用中',()=>nib(p));}
  if(section==='coupons'){const {stats}=await api('/api/admin/birthday-coupons');view.append(node('h3','生日專屬優惠券（自動發放）'),node('p','當月壽星每人每年一張，吾鋼與藏娥全品項 8 折，不限金額，效期六個月，限用一次。當年度已發放 '+stats.issued+' 張｜已使用／保留 '+stats.claimed+' 張｜祝賀信已送交寄信服務 '+stats.sent+' 封。'));view.append(button('＋ 新增優惠券',()=>coupon()),button('＋ 新增首購券',()=>firstOffer()),button('吾鋼・藏娥首購贈品設定',()=>firstPurchase()),node('p','一般優惠券：會員在結帳頁輸入折扣碼，按「套用／清除優惠券」。首購券：符合資格時由系統自動套用，不用輸入代碼。'));const names=(await api('/api/admin/categories')).categories,named=id=>names.find(c=>c.id===id)?.name||id;view.append(node('h3','首購券（系統自動套用）'));for(const p of (await api('/api/admin/first-offers')).offers)card(p.title,(p.active?'啟用中':'停用')+'｜適用：'+p.brands.map(named).join('、')+'｜'+({fixed:'折抵 NT$'+p.amount,percent:'折抵 '+p.amount+'%',gift:'贈品：'+p.gift_text,shipping:[p.region!=='overseas'&&'台灣免運',p.region!=='TW'&&'海外運費折抵 NT$'+p.overseas_amount].filter(Boolean).join('、')})[p.kind]+'｜已使用 '+p.used+'／保留中 '+p.reserved,()=>firstOffer(p));for(const p of (await api('/api/admin/first-coupons')).coupons)card('首購專用券：'+p.code,p.title+'｜'+(p.active?'啟用':'停用')+'｜已領取 '+p.received+'／保留中 '+p.reserved+'｜'+p.description,()=>firstCode(p));for(const p of (await api('/api/admin/first-purchase')).settings)card(p.title+'（'+(p.region==='TW'?'台灣':'海外')+'）',(p.region==='TW'?'台灣':'海外')+'｜'+(p.active?'自動贈送：':'暫停：')+p.description,()=>firstPurchase(p));view.append(node('h3','一般優惠券'));for(const p of (await api('/api/admin/coupons')).coupons)card(p.code,(p.active?'啟用':'停用')+'｜適用：'+(p.scope==='all'?'全部商品':p.brands?p.brands.map(named).join('、'):p.scope==='family'?'指定商品':({pen:'全部手工鋼筆',ink:'全部手工墨水',craft:'全部其他商品'})[p.target]||named(p.target))+'｜已使用或保留 '+p.used+'/'+p.quota,()=>coupon(p));}
 }await load();return true;
}
