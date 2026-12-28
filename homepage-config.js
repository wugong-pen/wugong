import {validateSocial} from './homepage-social.js';
import {youtubeId,sourceURL} from './content-model.js';
export const textFields = [
 ['kicker','主視覺上方小標','#home .hero-kicker','HANDCRAFTED IN TAIWAN',14,'#d7b36a','sans'],
 ['title','主標題','#home h1','WUGONG',96,'#f5f1e8','serif'],
 ['subtitle','副標題','#home h2','Handcrafted Writing Instruments',36,'#f0e7d6','serif'],
 ['description','主視覺介紹','#home p','以材質、工藝與時間，打造具有溫度的書寫器物。\n每一支筆，都保留手作的痕跡，也承載屬於使用者自己的故事。',18,'#ddd2bf','sans'],
 ['button','按鈕文字','#home .btn','探索作品',16,'#d7b36a','sans'],
 ['storyKicker','品牌故事小標','#about small','OUR STORY',13,'#d7b36a','sans'],
 ['storyTitle','品牌故事標題','#about h2','以工藝，重新定義書寫',36,'#f5f1e8','serif'],
 ['story','品牌故事內容','#about .intro-wrap','WUGONG 專注於手工鋼筆與書寫器物的設計製作，從材質選擇、金屬加工、木作、銀雕到漆藝，透過不同工藝的交會，讓每件作品成為能被長久使用與收藏的器物。',18,'#ddd2bf','sans'],

 ['shopKicker','品牌商城小標','#shop small','BRAND STORE',13,'#d7b36a','sans'],
 ['shopTitle','吾鋼商店標題','#shop h2','吾鋼 wugong',36,'#f5f1e8','serif'],
 ['craftKicker','工藝介紹小標','#craft small','CRAFTSMANSHIP',13,'#d7b36a','sans'],
 ['craftTitle','工藝介紹標題','#craft h2','材質 × 技藝 × 時間',36,'#f5f1e8','serif'],
 ['craft','工藝介紹內容','#craft > p','真正的工藝不只是外觀，而是對每一道工序的堅持。\n從設計草圖開始，經過加工、研磨、組裝與細節修整，WUGONG 希望讓每一件作品，都能在時間中持續留下質感。',18,'#ddd2bf','sans']
];
export const fonts={sans:'"Noto Sans TC",Arial,sans-serif',serif:'Georgia,"Noto Serif TC",serif',kai:'"標楷體",DFKai-SB,KaiTi,serif'};
export function defaults(){return {logo:'/964161_0.jpg',image:'/28731.jpg',imagePosition:'center',overlay:52,background:'#111111',backgroundImage:'',sectionBackground:'#181818',media:[],imageMobile:'',imageLink:'',slideInterval:5,slides:[],texts:Object.fromEntries(textFields.map(([id,,,text,size,color,font])=>[id,{text,size,color,font}]))};}
const bad=message=>{throw Object.assign(new Error(message),{status:400});};
// Scheduled main photos: dates are whole days in Taiwan, and the last day is included.
export const maxSlides=5;
const taiwanDay=now=>new Date(now+8*3600000).toISOString().slice(0,10);
export const slideActive=(s,now=Date.now())=>!!s.starts&&!!s.ends&&s.starts<=taiwanDay(now)&&taiwanDay(now)<=s.ends;
export const slideState=(s,now=Date.now())=>!s.starts||!s.ends?'請設定刊登日期':slideActive(s,now)?'刊登中':taiwanDay(now)<s.starts?'尚未開始':'已下架（刊登期滿）';
export const publicHomepage=(data,now=Date.now())=>({...data,config:{...data.config,slides:(data.config.slides||[]).filter(s=>slideActive(s,now))}});
export function validateLink(value){
 const text=typeof value==='string'?value.trim():'';if(!text)return '';if(text.length>1000)bad('連結請在 1000 字以內');
 const site='https://wugong-pen.com';let url;try{url=new URL(text.startsWith('/')?site+text:text);}catch{bad('連結請使用本站路徑或完整的 https 網址');}
 if(/^(www\.)?wugong-pen\.com$/.test(url.hostname)&&url.protocol==='https:')return url.pathname.replace(/^\/+/,'/')+url.search+url.hash;
 return sourceURL(text);
}
export function validateHomepage(value){
 if(!value||typeof value!=='object'||Array.isArray(value))bad('首頁設定格式不正確');
 const color=v=>{if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))bad('請選擇有效的顏色');return v;};
 const image=v=>{if(typeof v!=='string'||(v!==''&&!/^\/media\/[a-f0-9]{64}$/.test(v)&&!/^\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(jpg|jpeg|png|webp)$/i.test(v)))bad('請使用本站上傳的照片');return v;};
 if(!['center','top','bottom','left','right'].includes(value.imagePosition))bad('照片位置不正確');
 if(!Number.isInteger(value.overlay)||value.overlay<0||value.overlay>90)bad('照片遮罩請設定在 0 至 90');
 const texts={};for(const [id,label] of textFields){const t=value.texts?.[id];if(!t||typeof t.text!=='string'||t.text.length>2000)bad(label+'請使用 2000 字以內的文字');if(!Number.isInteger(t.size)||t.size<12||t.size>120)bad(label+'字體大小請設定在 12 至 120');if(!Object.hasOwn(fonts,t.font))bad('請選擇提供的字體');texts[id]={text:t.text,size:t.size,color:color(t.color),font:t.font};}
 const list=value.media??[];if(!Array.isArray(list)||list.length>10)bad('首頁最多 10 組幻燈片或影片');let photos=0;
 const media=list.map(block=>{if(!block||typeof block.title!=='string'||block.title.length>120)bad('幻燈片／影片標題請在 120 字以內');
  if(block.type==='youtube')return {type:'youtube',title:block.title,id:youtubeId(block.id)};
  if(block.type!=='slideshow'||!Array.isArray(block.photos)||block.photos.length<1||block.photos.length>12)bad('每組幻燈片請加入 1 至 12 張照片');
  if(typeof block.autoplay!=='boolean'||!Number.isInteger(block.interval)||block.interval<3||block.interval>15)bad('輪播間隔請設定在 3 至 15 秒');
  photos+=block.photos.length;if(photos>36)bad('首頁幻燈片照片合計最多 36 張');
  return {type:'slideshow',title:block.title,autoplay:block.autoplay,interval:block.interval,photos:block.photos.map(p=>{if(!p||!p.src||typeof p.caption!=='string'||p.caption.length>200)bad('請填寫有效照片及 200 字以內的說明');return {src:image(p.src),caption:p.caption};})};
 });
 const place=v=>{if(!['center','top','bottom','left','right'].includes(v))bad('照片位置不正確');return v;},day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 const slideInterval=value.slideInterval??5;if(!Number.isInteger(slideInterval)||slideInterval<3||slideInterval>15)bad('主照片停留秒數請設定在 3 至 15 秒');
 const slideList=value.slides??[];if(!Array.isArray(slideList)||slideList.length>maxSlides)bad('首頁主照片最多 6 張');
 const slides=slideList.map((s,i)=>{const name='第 '+(i+2)+' 張主照片';if(!s||!s.src||typeof s.text!=='boolean'||!['cover','contain'].includes(s.fit)||typeof s.caption!=='string'||s.caption.length>200)bad(name+'設定不完整');if(!day(s.starts)||!day(s.ends))bad(name+'請設定刊登起訖日期');if(s.ends<s.starts)bad(name+'的結束日期不能早於開始日期');return {src:image(s.src),position:place(s.position),fit:s.fit,text:s.text,link:validateLink(s.link),caption:s.caption,starts:s.starts,ends:s.ends,mobile:image(s.mobile??'')};});
 return {logo:image(value.logo===undefined?'/964161_0.jpg':value.logo),image:image(value.image),imageMobile:image(value.imageMobile??''),imagePosition:value.imagePosition,overlay:value.overlay,background:color(value.background),backgroundImage:image(value.backgroundImage),sectionBackground:color(value.sectionBackground),media,imageLink:validateLink(value.imageLink),slideInterval,slides,texts,social:validateSocial(value.social)};
}
export function applyHomepage(config,root=document){
 const c=validateHomepage(config),body=root.querySelector('body'),hero=root.querySelector('#home');
 const logo=root.querySelector('header img');if(logo){logo.hidden=!c.logo;if(c.logo)logo.src=c.logo;else logo.removeAttribute('src');}
 body.style.backgroundColor=c.background;body.style.backgroundImage=c.backgroundImage?`url("${c.backgroundImage}")`:'none';body.style.backgroundSize='cover';
 for(const el of root.querySelectorAll('#about,#shop'))el.style.background='transparent';
 for(const el of root.querySelectorAll('#craft'))el.style.background=c.sectionBackground;
 hero.style.backgroundColor=c.background;hero.style.backgroundImage=c.image?`linear-gradient(rgba(0,0,0,${c.overlay/100}),rgba(0,0,0,${c.overlay/100})),url("${c.image}")`:'none';hero.style.backgroundPosition=c.imagePosition;hero.style.backgroundSize='cover';
 for(const [id,,selector] of textFields){const el=root.querySelector(selector),t=c.texts[id];if(!el)continue;
  const textTarget=id==='shopTitle'?(el.querySelector('#shop-title-wugong')||el):el;
  textTarget.textContent=id==='shopTitle'&&['線上商店','品牌專區','品牌作品'].includes(t.text)?'吾鋼 wugong':id==='shopKicker'&&['ONLINE SHOP','OUR BRANDS','BRAND COLLECTIONS','線上商店','品牌專區'].includes(t.text.trim().toUpperCase())?'BRAND STORE':t.text;
  const baseSize=Math.min(120,Math.max(t.size, id.endsWith('Kicker')||id==='kicker'?16:id==='description'||id==='story'||id==='craft'?20:id==='button'?18: t.size));
  const size=Math.round(baseSize*19/18);
  el.style.setProperty('--home-scaled-size', `${size}px`);
  el.style.fontSize=size>21?`clamp(${Math.max(17,Math.round(size*.65))}px,${size/12}vw,${size}px)`:`${size}px`;el.style.color=t.color;el.style.fontFamily=fonts[t.font];el.style.whiteSpace='pre-wrap';el.style.overflowWrap='anywhere';}
 root.querySelector('#home .btn').style.borderColor=c.texts.button.color;
}
