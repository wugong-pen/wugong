import {renderCollections} from './collections-render.js';
import {renderSocial,socialDefaults} from './homepage-social.js';
import {applyHomepage} from './homepage-config.js';
import {renderHomepageMedia} from './homepage-media.js';

const shopBrandLinks = [...document.querySelectorAll('#shop .brand-nav a')];
function updateShopBrandLink() {
  const current = shopBrandLinks.find(link => link.hash === location.hash) ?? shopBrandLinks[0];
  for (const link of shopBrandLinks) {
    if (link === current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('hashchange', updateShopBrandLink);
updateShopBrandLink();

function apply(config){renderSocial(config.social);applyHomepage(config);renderCollections(config.collections);renderHomepageMedia(config.media||[]);}
const preview=new URLSearchParams(location.search).get('homepage-preview')==='1'&&parent!==window;
if(preview){
 document.addEventListener('click',e=>{if(e.target.closest('#homepage-media'))return;e.preventDefault();e.stopImmediatePropagation();},true);
 document.addEventListener('submit',e=>e.preventDefault(),true);
 addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==parent||e.data?.type!=='homepage-preview')return;try{apply(e.data.config);}catch{}});
 parent.postMessage({type:'homepage-ready'},location.origin);
}else{
 renderSocial({...socialDefaults(),instagram:{url:'https://www.instagram.com/wugong.pen',enabled:true}});
 fetch('/api/homepage',{cache:'no-store'}).then(async r=>{if(!r.ok)throw Error('homepage');const d=await r.json();if(d.version)apply(d.config);}).catch(()=>{/* Preserve the existing homepage if settings cannot be loaded. */});
}
