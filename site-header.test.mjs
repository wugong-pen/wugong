import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {translations,dynamicTranslations,extraTranslations} from './translations.js';
const read=f=>readFileSync(new URL(f,import.meta.url),'utf8');
const links=html=>[...html.match(/<nav id="site-nav"[\s\S]*?<\/nav>/)[0].matchAll(/<a [^>]*?href="([^"]+)"[^>]*>\s*([^<\s]+)/g)].map(m=>[m[1].replace(/^#/,'/#'),m[2]]);
const pages=['shop','product','content','article','brands','cart','checkout','inquiry','member','nib-guide','official-social','shopping-guide','mellowisle-pens','mellowisle-collaborations','privacy','payment-return'];
test('every public page has the homepage menu in both languages',()=>{
 const home=links(read('./index.html'));assert.equal(home.length,6);
 const words={...translations,...dynamicTranslations,...extraTranslations};
 for(const [,label] of home)assert.ok(words[label],label);
 for(const page of pages){const html=read(`./${page}.html`);assert.deepEqual(links(html),home,page);assert.match(html,/<\/a><a class="member-entry" href="\/member\.html"[^>]*>會員登入<\/a>/,page);assert.equal(html.match(/<header/g).length,1,page);for(const file of ['/site-header.css','/navigation.js'])assert.ok(html.includes(file),page+file);}
});
