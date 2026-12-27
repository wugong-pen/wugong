import {registerTranslation} from './i18n.js';
import {renderSocialPage} from './official-social-page.js';
// The page already holds the standard links; saved settings replace them, and a failed request leaves them in place.
try{
 const r=await fetch('/api/official-social',{cache:'no-store'}),d=await r.json();
 if(r.ok&&d.version){
  for(const s of d.config.sections)for(const x of [s,...s.categories,...s.categories.flatMap(c=>c.links)])registerTranslation(x.zh,x.en);
  renderSocialPage(document.querySelector('.social-page'),d.config);
 }
}catch{}
