import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCollections,collectionCategories} from './homepage-collections.js';
import {defaults,validateHomepage} from './homepage-config.js';
import {manageHomepage} from './homepage-store.js';

const photo='/sample.jpg';
const entry={category:'craft',title:'雲脈筆夾',description:'作品介紹',enabled:true,images:[photo,'/second.webp']};
test('all three categories accept standalone image and text without SKU or price',()=>{
 for(const category of Object.keys(collectionCategories)){
  const [item]=validateCollections([{...entry,category}]);
  assert.equal(item.category,category);assert.deepEqual(item.images,entry.images);
  assert.equal(item.image,photo);assert.ok(!Object.hasOwn(item,'sku'));assert.ok(!Object.hasOwn(item,'price'));
 }
});
test('legacy collections preserve photo and copy but remove product connection',()=>{
 const [item]=validateCollections([{...entry,images:undefined,image:photo,sku:'old-product'}]);
 assert.deepEqual(item.images,[photo]);assert.equal(item.description,entry.description);assert.ok(!Object.hasOwn(item,'sku'));
});
test('invalid categories, missing photos, unsafe image paths and oversized gallery fail validation',()=>{
 for(const patch of [{category:'bad'},{images:[]},{images:['https://outside.invalid/a.jpg']},{images:Array(13).fill(photo)},{title:''}]){
  assert.throws(()=>validateCollections([{...entry,...patch}]),{status:400});
 }
});
test('homepage save validates every photo and never queries product SKU',async()=>{
 const queries=[],config=validateHomepage({...defaults(),collections:[{...entry,images:['/media/'+ 'a'.repeat(64),'/media/'+ 'b'.repeat(64)]}]});
 const db={prepare(sql){queries.push(sql);return {bind(){return this;},async first(){return sql.includes('product_images')?{id:'found'}:null;},async run(){return {};}};},async batch(){return [];}};
 const result=await manageHomepage({method:'POST'},{DB:db},{id:'admin'},async()=>({version:0,config}));
 assert.equal(result.config.collections[0].images.length,2);assert.equal(queries.filter(s=>s.includes('product_images')).length,2);assert.ok(!queries.some(s=>s.includes('SELECT sku FROM products')));
});
