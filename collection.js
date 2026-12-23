import {collectionCategories} from './homepage-collections.js';
import {collectionPath,renderCollectionPage} from './collections-render.js';
import {registerTranslation,localize} from './i18n.js';
const category=new URLSearchParams(location.search).get('category')||'pen';
const heading=document.querySelector('#collection-heading');
const tabs=document.querySelector('#collection-tabs');
const status=document.querySelector('#collection-status');
registerTranslation('返回作品系列','Back to collections');
registerTranslation('作品讀取失敗，請稍後再試。','Unable to load works. Please try again later.');
registerTranslation('找不到此作品分類','Collection not found');
async function load(){
 for(const [key,label] of Object.entries(collectionCategories)){
  const a=document.createElement('a');a.textContent=label;a.href=collectionPath(key);
  if(key===category)a.setAttribute('aria-current','page');tabs.append(a);
 }
 if(!Object.hasOwn(collectionCategories,category)){heading.textContent='找不到此作品分類';status.textContent='';localize();return;}
 heading.textContent=collectionCategories[category];
 document.title=collectionCategories[category]+'｜WUGONG 吾鋼';
 const response=await fetch('/api/homepage',{cache:'no-store'});
 if(!response.ok)throw Error('homepage');
 const data=await response.json();
 renderCollectionPage(document.querySelector('#collection-entries'),data.config?.collections,category);
 status.textContent='';localize();
}
load().catch(()=>{status.textContent='作品讀取失敗，請稍後再試。';localize();});
