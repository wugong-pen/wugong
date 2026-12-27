import {renderSocial,socialDefaults} from './homepage-social.js';
import {applyHomepage} from './homepage-config.js';
import {renderHomepageMedia} from './homepage-media.js';
import {renderHero} from './homepage-hero.js';


const shopBrandLinks = [...document.querySelectorAll('#shop .brand-nav a')];
function updateShopBrandLink() {
  const current = shopBrandLinks.find(link => link.hash === location.hash) ?? shopBrandLinks[0];
  document.querySelector('#shop').dataset.activeBrand = current?.hash === '#shop-change' ? 'change' : current?.hash === '#shop-mellowisle' ? 'mellowisle' : 'wugong';
  for (const link of shopBrandLinks) {
    if (link === current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('hashchange', updateShopBrandLink);
window.addEventListener('popstate', updateShopBrandLink);
for (const link of shopBrandLinks) link.addEventListener('click', event => {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (location.hash !== link.hash) history.pushState(null, '', link.hash);
  updateShopBrandLink();
});
updateShopBrandLink();

// Unfinished slides in the editor must not stop the rest of the preview from updating.
function apply(config){renderSocial(config.social);applyHomepage({...config,slides:[],imageLink:'',slideInterval:5});renderHero(config,preview);renderHomepageMedia(config.media||[]);}
const preview=new URLSearchParams(location.search).get('homepage-preview')==='1'&&parent!==window;
if(preview){
 document.addEventListener('click',e=>{if(e.target.closest('#homepage-media,.hero-slide-controls button'))return;e.preventDefault();e.stopImmediatePropagation();},true);
 document.addEventListener('submit',e=>e.preventDefault(),true);
 addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==parent||e.data?.type!=='homepage-preview')return;try{apply(e.data.config);}catch{}});
 parent.postMessage({type:'homepage-ready'},location.origin);
}else{
 renderSocial({...socialDefaults(),instagram:{url:'https://www.instagram.com/wugong.pen',enabled:true}});
 fetch('/api/homepage',{cache:'no-store'}).then(async r=>{if(!r.ok)throw Error('homepage');const d=await r.json();if(d.version)apply(d.config);}).catch(()=>{/* Preserve the existing homepage if settings cannot be loaded. */});
}
