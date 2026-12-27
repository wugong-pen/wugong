import {slideState,maxSlides} from './homepage-config.js';
import {allContentKinds} from './content-model.js';
import {upload} from './admin-home-media.js';
let articles;
async function readArticles(){const list=[];for(let page=1;page<=10;page++){const r=await fetch('/api/content?page='+page),d=await r.json();if(!r.ok)break;list.push(...d.entries);if(!d.hasMore)break;}return list;}
export function renderSlidesEditor({parent,draft,node,field,button,changed,run,message,photo}){
 draft.slides??=[];draft.imageLink??='';draft.slideInterval??=5;const root=node('section');root.id='homepage-slides-editor';parent.append(root);
 const positions=[['center','置中'],['top','靠上'],['bottom','靠下'],['left','靠左'],['right','靠右']];
 function linkFields(box,value,set){
  const input=field(box,'點擊照片前往的連結（選填，可貼本站或 https 網址）',value,'text',set,{maxLength:1000});
  const pick=field(box,'或直接選擇網站上的活動／文章','','select',v=>{if(v){input.value=v;set(v);}},{choices:[['','請選擇…']]});
  (articles??=readArticles().catch(()=>[])).then(list=>{for(const a of list){const o=node('option',allContentKinds[a.kind]+'｜'+a.title);o.value='/article.html?id='+a.id;pick.append(o);}pick.value=[...pick.options].some(o=>o.value===input.value)?input.value:'';});
 }
 function phonePhoto(box,target,key){photo(box,key,'手機專用照片（選填）',target);box.append(node('p','直式手機會改用這張，建議直式 1080 × 1920 像素，文字放在中間。沒有上傳時，手機沿用上面的照片。'));}
 function draw(){
  root.replaceChildren(node('h2','首頁主照片幻燈片'),node('p','最多 6 張。第 1 張永久顯示；第 2 至 6 張須設定刊登起訖日期，開始日 00:00 自動上架，結束日 23:59 過後自動下架（台灣時間）。修改後請按「儲存首頁」。'));
  const common=node('div');common.className='form-grid';root.append(common);
  field(common,'每張停留秒數（3 至 15）',draft.slideInterval,'number',v=>draft.slideInterval=v,{min:3,max:15});
  field(common,'照片暗色遮罩（0 至 90，越大越暗；用於有首頁文字的照片）',draft.overlay,'number',v=>draft.overlay=v,{min:0,max:90});
  const first=node('div');first.className='home-media-block';first.append(node('h3','第 1 張｜永久顯示'));root.append(first);photo(first,'image','主照片');phonePhoto(first,draft,'imageMobile');
  field(first,'照片裁切位置',draft.imagePosition,'select',v=>draft.imagePosition=v,{choices:positions});linkFields(first,draft.imageLink,v=>draft.imageLink=v);
  for(const [i,s] of draft.slides.entries()){
   const box=node('div');box.className='home-media-block';const title=node('h3'),state=()=>title.textContent=`第 ${i+2} 張｜${slideState(s)}`;state();box.append(title);
   const img=node('img');img.className='home-photo';img.src=s.src;img.alt=s.caption||'第 '+(i+2)+' 張照片';box.append(img);phonePhoto(box,s,'mobile');
   const dates=node('div');dates.className='form-grid';box.append(dates);
   for(const [key,label] of [['starts','刊登開始日期'],['ends','刊登結束日期（當天仍顯示）']])field(dates,label,s[key],'date',v=>{s[key]=v;state();}).required=true;
   linkFields(box,s.link,v=>s.link=v);
   const look=node('div');look.className='form-grid';box.append(look);
   field(look,'首頁文字與遮罩',String(s.text),'select',v=>s.text=v==='true',{choices:[['false','隱藏，只顯示照片（適合活動海報）'],['true','顯示在照片上']]});
   field(look,'照片顯示方式',s.fit,'select',v=>s.fit=v,{choices:[['cover','填滿畫面（可能裁切邊緣）'],['contain','完整顯示照片（可能留邊）']]});
   field(look,'照片裁切位置',s.position,'select',v=>s.position=v,{choices:positions});
   field(look,'照片說明（選填，供視障讀者與搜尋引擎使用）',s.caption,'text',v=>s.caption=v,{maxLength:200});
   const actions=node('div');actions.className='form-actions';const move=d=>{[draft.slides[i+d],draft.slides[i]]=[draft.slides[i],draft.slides[i+d]];draw();changed();};
   if(i)actions.append(button('往前移',()=>move(-1)));if(i<draft.slides.length-1)actions.append(button('往後移',()=>move(1)));actions.append(button('移除這張照片',()=>{draft.slides.splice(i,1);draw();changed();}));box.append(actions);root.append(box);
  }
  if(draft.slides.length<maxSlides){const files=field(root,`＋ 加入幻燈片照片（還可加入 ${maxSlides-draft.slides.length} 張，可多選，每張最多 20 MB）`,'','file',()=>{}, {accept:'image/jpeg,image/png,image/webp'});files.multiple=true;
   files.onchange=()=>{const chosen=[...files.files];if(!chosen.length)return;run(async()=>{if(draft.slides.length+chosen.length>maxSlides)throw Error('主照片最多 6 張，還可加入 '+(maxSlides-draft.slides.length)+' 張');for(const file of chosen){draft.slides.push({src:await upload(file),position:'center',fit:'cover',text:false,link:'',caption:'',starts:'',ends:'',mobile:''});changed();}message('照片已加入，請設定刊登日期後儲存首頁。');}).finally(()=>draw());};
  }else root.append(node('p','已達 6 張上限。移除一張後才能再加入。'));
 }draw();
}
