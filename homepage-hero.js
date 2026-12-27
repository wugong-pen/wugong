import {slideActive,validateLink} from './homepage-config.js';
let previous='',position=0,dispose=()=>{};
// The first photo is permanent; the others only appear within their display dates.
export function heroSlides(config,preview=false,now=Date.now()){
 const first=config.image?[{src:config.image,position:config.imagePosition,fit:'cover',text:true,link:config.imageLink||'',caption:'',mobile:config.imageMobile||''}]:[];
 return [...first,...(config.slides||[]).filter(s=>s?.src&&(preview||slideActive(s,now)))];
}
export function renderHero(config,preview=false){
 const slides=heroSlides(config,preview),key=JSON.stringify([slides,config.overlay,config.slideInterval]);if(previous===key)return;previous=key;dispose();
 const hero=document.getElementById('home'),controller=new AbortController();let timer=0;
 dispose=()=>{controller.abort();clearInterval(timer);hero.classList.remove('has-slides','hide-hero-text');hero.querySelectorAll('.hero-slides,.hero-slide-link,.hero-slide-controls').forEach(el=>el.remove());};
 const links=slides.map(s=>{try{return validateLink(s.link);}catch{return '';}});
 if(slides.length<2&&!links[0]&&(!slides.length||slides[0].text&&!slides[0].mobile))return;
 const node=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls;if(text)el.textContent=text;return el;},listen=(el,type,fn,options)=>el.addEventListener(type,fn,{signal:controller.signal,...options});
 hero.classList.add('has-slides');const stage=node('div','hero-slides'),layers=slides.map(s=>{const el=node('div','hero-slide');el.setAttribute('role','img');el.setAttribute('aria-label',s.caption||'WUGONG');stage.append(el);return el;});
 const cover=node('a','hero-slide-link');cover.tabIndex=-1;cover.setAttribute('aria-hidden','true');const controls=node('div','hero-slide-controls'),more=node('a','hero-slide-more','了解更多 →');
 let current=0,hover=false,paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
 // Load a photo only when it is showing or next in line.
 const load=i=>{const s=slides[i],el=layers[i];if(el.style.backgroundImage)return;const shade=s.text?config.overlay/100:0;el.style.backgroundImage=`linear-gradient(rgba(0,0,0,${shade}),rgba(0,0,0,${shade})),url("${s.src}")`;el.style.backgroundPosition='center,'+s.position;el.style.backgroundSize='cover,'+s.fit;el.style.backgroundRepeat='no-repeat';el.style.backgroundColor=config.background;
  fitPhone(i);};
 // Phones use the slide's own phone photo when it has one, and show a wide poster whole instead of cutting off its sides; see homepage-media.css.
 const phone=matchMedia('(max-width:768px) and (orientation:portrait)');
 function fitPhone(i){
  const s=slides[i],el=layers[i];if(!phone.matches||el.dataset.phone)return;el.dataset.phone='1';const src=s.mobile||s.src;
  el.style.setProperty('--photo',`url("${src}")`);el.style.setProperty('--shade',String(s.text?config.overlay/100:0));if(s.mobile)el.classList.add('is-phone');
  if(!s.text){const photo=new Image();photo.onload=()=>{if(photo.naturalWidth>photo.naturalHeight)el.classList.add('is-wide');};photo.src=src;}
 }
 listen(phone,'change',()=>layers.forEach((el,i)=>{if(el.style.backgroundImage)fitPhone(i);}));
 const dots=slides.map((s,i)=>{const b=node('button','hero-slide-dot');b.type='button';b.setAttribute('aria-label',`${i+1} / ${slides.length}`);listen(b,'click',()=>{show(i);restart();});return b;});
 function show(i){
  current=position=(i+slides.length)%slides.length;load(current);if(slides.length>1)load((current+1)%slides.length);
  layers.forEach((el,n)=>{el.classList.toggle('is-current',n===current);el.setAttribute('aria-hidden',String(n!==current));});dots.forEach((b,n)=>b.setAttribute('aria-current',String(n===current)));
  hero.classList.toggle('hide-hero-text',!slides[current].text);
  const link=links[current];for(const a of [cover,more]){a.hidden=!link;if(link){a.href=link;if(/^https:/.test(link)){a.target='_blank';a.rel='noopener noreferrer';}else{a.removeAttribute('target');a.removeAttribute('rel');}}else a.removeAttribute('href');}
 }
 function restart(){clearInterval(timer);if(slides.length<2&&!config.slides?.length)return;timer=setInterval(()=>{
  // Take a photo down on pages left open past its last day.
  if(!preview&&heroSlides(config).length!==slides.length){renderHero(config);return;}
  if(slides.length>1&&!paused&&!hover&&!document.hidden)show(current+1);
 },(config.slideInterval||5)*1000);}
 if(slides.length>1){
  const step=(cls,text,label,delta)=>{const b=node('button',cls,text);b.type='button';b.setAttribute('aria-label',label);listen(b,'click',()=>{show(current+delta);restart();});return b;};
  const pause=node('button','hero-slide-pause');pause.type='button';const mark=()=>{pause.textContent=paused?'▶':'❚❚';pause.setAttribute('aria-label',paused?'播放輪播':'暫停輪播');};mark();listen(pause,'click',()=>{paused=!paused;mark();});
  controls.append(step('hero-slide-step','‹','上一張照片',-1),...dots,step('hero-slide-step','›','下一張照片',1),pause);
  listen(controls,'mouseenter',()=>hover=true);listen(controls,'mouseleave',()=>hover=false);listen(controls,'focusin',e=>{if(e.target.matches(':focus-visible'))hover=true;});listen(controls,'focusout',()=>hover=false);
  let x=null,y=0;listen(hero,'touchstart',e=>{x=e.touches.length===1?e.touches[0].clientX:null;y=e.touches[0].clientY;},{passive:true});
  listen(hero,'touchend',e=>{if(x===null)return;const dx=e.changedTouches[0].clientX-x,dy=e.changedTouches[0].clientY-y;x=null;if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.5){show(current+(dx<0?1:-1));restart();}},{passive:true});
 }
 controls.append(more);hero.prepend(stage,cover);hero.append(controls);show(preview?Math.min(position,slides.length-1):0);restart();
}
