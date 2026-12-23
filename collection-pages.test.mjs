import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {collectionPath,collectionEntries} from './collections-render.js';
const items=['pen','ink','craft'].map(category=>({category,title:category,enabled:true,description:'完整圖文',images:['/sample.jpg']}));
items.push({...items[2],title:'hidden',enabled:false});
test('each category has its own direct link and only shows its own published works',()=>{
 for(const category of ['pen','ink','craft']){
  assert.equal(collectionPath(category),'/collection.html?category='+category);
  assert.deepEqual(collectionEntries(items,category).map(x=>x.title),[category]);
 }
 assert.deepEqual(collectionEntries(undefined,'pen'),[]);
 assert.throws(()=>collectionPath('other'));
});
test('homepage has three collection entries and does not render full articles',()=>{
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const section=html.match(/<section class="collections" id="collections">[\s\S]*?<\/section>/)[0];
 for(const category of ['pen','ink','craft'])assert.ok(section.includes(collectionPath(category)));
 assert.equal((section.match(/class="card collection-entry"/g)||[]).length,3);
 assert.ok(!readFileSync(new URL('./homepage.js',import.meta.url),'utf8').includes('renderCollections('));
});
