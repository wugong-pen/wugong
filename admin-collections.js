import {collectionCategories,collectionImages} from './homepage-collections.js';
import {upload} from './admin-home-media.js';
export function renderCollectionsEditor({parent,draft,node,field,button,changed,run,message}){
 const root=node('section');root.id='collections-editor';parent.append(root);
 function draw(){
  root.replaceChildren(node('h2','作品系列：獨立圖文介紹'),node('p','手工鋼筆、手工墨水、工藝收藏皆可直接新增作品介紹及照片，不需上架商品、連結商品或設定售價。首頁僅顯示三個分類入口；修改後按「儲存首頁」才會發布至各自的作品分頁。'));
  for(const [category,label]of Object.entries(collectionCategories)){
   const group=node('fieldset');group.append(node('legend',label));root.append(group);
   group.append(button('＋ 新增'+label+'圖文',()=>{
    if((draft.collections?.length||0)>=30){message('作品最多 30 筆');return;}
    draft.collections??=[];draft.collections.push({category,title:'',titleEn:'',description:'',descriptionEn:'',badge:'',badgeEn:'',images:[],enabled:true});draw();changed();
   }));
   for(const [index,item] of (draft.collections||[]).entries())if(item.category===category){
    const box=node('div');box.className='home-media-block';group.append(box);box.append(node('h3',item.title||'新作品'));
    const images=collectionImages(item);
    const photos=node('div');photos.className='home-media-photos';box.append(photos);
    for(const [i,src] of images.entries()){
     const card=node('div');card.className='home-media-photo';const img=node('img');img.alt=item.title||'作品照片';img.src=src;card.append(img);
     if(i>0)card.append(button('照片向前',()=>{item.images=[...images];[item.images[i-1],item.images[i]]=[item.images[i],item.images[i-1]];draw();changed();}));
     if(i<images.length-1)card.append(button('照片向後',()=>{item.images=[...images];[item.images[i+1],item.images[i]]=[item.images[i],item.images[i+1]];draw();changed();}));
     card.append(button('移除照片',()=>{item.images=images.filter((_,j)=>j!==i);draw();changed();}));photos.append(card);
    }
    const files=field(box,'上傳作品照片（可多選，最多 12 張）','','file',()=>{}, {accept:'image/jpeg,image/png,image/webp'});files.multiple=true;
    files.onchange=()=>{const selected=[...files.files];if(!selected.length)return;run(async()=>{if(images.length+selected.length>12)throw Error('每件作品最多 12 張照片');item.images=[...images];for(const f of selected){item.images.push(await upload(f));changed();}message('照片已加入，請儲存首頁。');}).finally(()=>{files.value='';draw();});};
    for(const [key,label,max,type] of [['title','作品標題',120,'text'],['description','作品介紹',2000,'textarea'],['badge','展示標示（選填，例如：九週年限定）',60,'text'],['titleEn','英文標題（選填）',200,'text'],['descriptionEn','英文介紹（選填）',4000,'textarea'],['badgeEn','英文標示（選填）',100,'text']])field(box,label,item[key]??'',type,v=>item[key]=v,{maxLength:max});
    field(box,'顯示狀態',String(item.enabled),'select',v=>item.enabled=v==='true',{choices:[['true','顯示'],['false','隱藏']]});
    box.append(button('上移',()=>{const prev=draft.collections.map((c,i)=>c.category===category&&i<index?i:-1).filter(i=>i>=0).pop();if(prev!==undefined){[draft.collections[prev],draft.collections[index]]=[item,draft.collections[prev]];draw();changed();}}),button('下移',()=>{const next=draft.collections.findIndex((c,i)=>i>index&&c.category===category);if(next>=0){[draft.collections[next],draft.collections[index]]=[item,draft.collections[next]];draw();changed();}}),button('移除展示',()=>{draft.collections.splice(index,1);draw();changed();}));
   }
  }
 }draw();
}
