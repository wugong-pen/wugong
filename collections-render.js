import {collectionCategories,validateCollections} from './homepage-collections.js';
import {registerTranslation,localize} from './i18n.js';

export function collectionPath(category){
 if(!Object.hasOwn(collectionCategories,category))throw Error('找不到此作品分類');
 return '/collection.html?'+new URLSearchParams({category});
}
export function collectionEntries(value,category){
 collectionPath(category);
 return (validateCollections(value)??[]).filter(item=>item.category===category&&item.enabled);
}
function node(tag,text){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;}
export function renderCollectionPage(root,value,category){
 const items=collectionEntries(value,category);
 root.replaceChildren();
 registerTranslation('作品陸續更新中','New works coming soon');
 for(const item of items){
  for(const key of ['title','description','badge'])if(item[key+'En'])registerTranslation(item[key],item[key+'En']);
  const article=node('article');article.className='collection-article';
  if(item.badge){const badge=node('p',item.badge);badge.className='collection-badge';article.append(badge);}
  article.append(node('h2',item.title));
  const gallery=node('div');gallery.className='collection-gallery';
  for(const [i,src] of item.images.entries()){
   const img=node('img');img.src=src;img.alt=item.title+(i?' '+(i+1):'');img.loading='lazy';gallery.append(img);
  }
  article.append(gallery);
  if(item.description){const description=node('p',item.description);description.className='collection-description';article.append(description);}
  root.append(article);
 }
 if(!items.length){const empty=node('p','作品陸續更新中');empty.className='collection-empty';root.append(empty);}
 localize(root);
}
