export const collectionCategories={pen:'手工鋼筆',ink:'手工墨水',craft:'工藝收藏'};
export function collectionImages(item){return item.images??(item.image?[item.image]:[]);}
export function validateCollections(value){
 if(value===undefined)return undefined;
 const bad=()=>{throw Object.assign(Error('作品請填寫標題並上傳 1 至 12 張照片；最多 30 筆'),{status:400});};
 if(!Array.isArray(value)||value.length>30)bad();
 return value.map(c=>{
  if(!c||!Object.hasOwn(collectionCategories,c.category)||typeof c.enabled!=='boolean')bad();
  const result={category:c.category,enabled:c.enabled};
  for(const [key,max] of [['title',120],['description',2000],['badge',60],['titleEn',200],['descriptionEn',4000],['badgeEn',100]]){
   const v=c[key]??'';if(typeof v!=='string'||v.length>max)bad();result[key]=v.trim();
  }
  const images=collectionImages(c);
  if(!result.title||!Array.isArray(images)||images.length<1||images.length>12||images.some(p=>typeof p!=='string'||p.length>200||!/^\/(media\/[a-f0-9]{64}|[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(jpg|jpeg|png|webp))$/i.test(p)))bad();
  result.images=[...images];result.image=images[0];
  return result;
 });
}
