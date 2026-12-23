import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCollections,collectionCategories} from './homepage-collections.js';
import {defaults,validateHomepage} from './homepage-config.js';
import {manageHomepage,readHomepage,retireHomepageCollections} from './homepage-store.js';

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
test('legacy collection content is absent from public and admin configuration, and cannot be saved',async()=>{
 const raw={...defaults(),collections:[entry]};raw.texts.collectionsTitle={text:'old'};
 const queries=[];const db={prepare(sql){queries.push(sql);return {bind(){return this;},async first(){return {value:JSON.stringify(raw),version:1};},async run(){return {};}};},async batch(){return [];}};
 const env={DB:db};assert.equal((await readHomepage(env)).config.collections,undefined);
 assert.equal((await readHomepage(env)).config.texts.collectionsTitle,undefined);
 const result=await manageHomepage({method:'POST'},env,{id:'admin'},async()=>({version:1,config:raw}));
 assert.equal(result.config.collections,undefined);assert.equal(result.config.texts.collectionsTitle,undefined);assert.equal(result.config.texts.title.text,raw.texts.title.text);
 await retireHomepageCollections(env);assert.ok(queries.some(q=>q.includes("json_remove(value,'$.collections'")));
});

test('stored collection removal is idempotent and preserves unrelated data',async()=>{
 const {DatabaseSync}=await import('node:sqlite');const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE homepage_settings (id TEXT PRIMARY KEY,value TEXT,version INTEGER,updated_at TEXT)');
 const raw={...defaults(),collections:[entry]};raw.texts.collectionsTitle={text:'old'};
 sql.prepare("INSERT INTO homepage_settings VALUES ('home',?,7,'old')").run(JSON.stringify(raw));
 const DB={prepare(q){const stmt=sql.prepare(q);return {bind(...args){return {async run(){return stmt.run(...args)}}}}}};
 await retireHomepageCollections({DB});await retireHomepageCollections({DB});
 const row=sql.prepare('SELECT * FROM homepage_settings').get(),config=JSON.parse(row.value);
 assert.equal(row.version,8);assert.equal(config.collections,undefined);assert.equal(config.texts.collectionsTitle,undefined);assert.equal(config.texts.story.text,raw.texts.story.text);sql.close();
});
