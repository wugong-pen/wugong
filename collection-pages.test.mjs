import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker from './worker.js';
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
test('collection pages are retired without changing the journal or shop',async()=>{
 const html=read('./index.html');
 assert.ok(!html.includes('id="collections"'));assert.ok(!html.includes('作品系列'));assert.ok(html.includes('id="journal"'));assert.ok(html.includes('id="shop"'));
 assert.ok(!read('./admin-homepage.js').includes('renderCollectionsEditor'));
 for(const category of ['pen','ink','craft']){
  const response=await worker.fetch(new Request('https://example.test/collection.html?category='+category),{});
  assert.equal(response.status,302);assert.equal(response.headers.get('Location'),'/content.html');
 }
});
