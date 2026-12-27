import {registerTranslation} from './i18n.js';
// Styles of one item are separate products (own stock and photos) that share a group. Both fields are optional.
export function styleText(p){
 if(!p.colour)return '';
 const text='款式：'+p.colour.name;registerTranslation(text,'Style: '+(p.colour.english||p.colour.name));return text;
}
const strip=(name,colour)=>{const i=colour?name.lastIndexOf(colour):-1;return i>0&&i+colour.length===name.length?name.slice(0,i).replace(/[\s｜|・·\-—]+$/,''):name;};
export function mergeColours(products){
 const groups=new Map(),result=[];
 for(const p of products){const id=p.colour?.group;if(!id){result.push(p);continue;}if(groups.has(id))groups.get(id).push(p);else{const list=[p];groups.set(id,list);result.push(list);}}
 return result.map(entry=>{
  if(!Array.isArray(entry)||entry.length<2){const p=Array.isArray(entry)?entry[0]:entry;return p.colour?{...p,colourLabel:styleText(p)}:p;}
  const main=entry.find(p=>p.available>0&&p.images[0])||entry.find(p=>p.available>0)||entry[0],prices=entry.map(p=>p.price);
  const names=entry.map(p=>p.colour.name),english=entry.map(p=>p.colour.english||p.colour.name),label='款式：'+names.join('／');
  registerTranslation(label,'Styles: '+english.join(' / '));
  return {...main,name:strip(main.name,main.colour.name),english:{...main.english,name:strip(main.english?.name||'',main.colour.english)},available:Math.max(...entry.map(p=>p.available)),colourLabel:label,merged:true,minimum:Math.min(...prices),maximum:Math.max(...prices)};
 });
}
// Adds the style menu above the option menu; onPick receives the chosen product family.
export function colourMenu(products,family,before,onPick){
 registerTranslation('款式','Style');
 const label=document.createElement('label'),select=document.createElement('select');label.htmlFor=select.id='product-colour';label.textContent='款式';
 for(const id of new Set(products.map(p=>p.family))){
  const p=products.find(x=>x.family===id),out=products.every(x=>x.family!==id||x.available<1),option=document.createElement('option');
  option.value=id;option.textContent=p.colour.name+(out?'（暫時售完）':'');registerTranslation(option.textContent,(p.colour.english||p.colour.name)+(out?' (sold out)':''));select.append(option);
 }
 select.value=family;select.onchange=()=>onPick(select.value);before.before(label,select);
}
