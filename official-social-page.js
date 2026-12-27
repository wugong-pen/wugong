// Official social page: big titles, optional categories under each, then the links. Shared by the page, the admin editor and the server.
const link=(zh,en,url)=>({zh,en,url});
export const socialPageDefaults=()=>({sections:[
 {zh:'官方社群',en:'Official Social Channels',categories:[{zh:'',en:'',links:[
  link('wugong.pen Facebook','','https://www.facebook.com/WUGONG.pen'),
  link('LINE 官方','Official LINE Account','https://page.line.me/wugong.pen'),
  link('Instagram','','https://www.instagram.com/wugong.pen'),
  link('YouTube','','https://www.youtube.com/@Wugong-pens'),
  link('Threads','','https://www.threads.com/@wugong.pen'),
  link('鋼筆旅鼠本部連','','https://www.facebook.com/groups/676899475660255'),
  link('筆聚','Pen Meetups','https://www.facebook.com/groups/474814952894514')
 ]}]},
 {zh:'練字首選參考',en:'Recommended for Handwriting Practice',categories:[{zh:'',en:'',links:[
  link('葉曄x夜夜寫字','Oh Yayeh (葉曄x夜夜寫字)','https://www.facebook.com/ohyayeh?locale=zh_TW'),
  link('愚魚《字有》','A Silly Fish (愚魚《字有》)','https://www.facebook.com/ASillyFish?locale=zh_TW')
 ]}]}
]});
export function validateSocialPage(value){
 const bad=message=>{throw Object.assign(new Error(message),{status:400});};
 const list=(v,max,message)=>{if(!Array.isArray(v)||v.length>max)bad(message);return v;};
 const words=(v,max,label,required)=>{if(typeof v!=='string'||v.length>max)bad(label+'請在 '+max+' 字以內');if(required&&!v.trim())bad('請填寫'+label);return v.trim();};
 const sections=list(value?.sections,20,'大標題最多 20 個').map(s=>({zh:words(s?.zh,60,'大標題',true),en:words(s.en??'',120,'英文大標題'),categories:list(s.categories,20,'每個大標題最多 20 個分類').map(c=>({zh:words(c?.zh??'',60,'分類名稱'),en:words(c.en??'',120,'英文分類名稱'),links:list(c.links,60,'每個分類最多 60 個連結').map(l=>{
  const zh=words(l?.zh,80,'連結名稱',true),en=words(l.en??'',160,'英文連結名稱'),url=words(l.url,1000,'「'+zh+'」的網址',true);
  let parsed;try{parsed=new URL(url);}catch{}if(!parsed||parsed.protocol!=='https:'||parsed.username||parsed.password)bad('「'+zh+'」的網址不正確，請貼上 https:// 開頭的完整網址');
  return {zh,en,url:parsed.href};
 })}))}));
 if(!sections.length)bad('請至少保留一個大標題');
 if(new TextEncoder().encode(JSON.stringify(sections)).length>60000)bad('內容過長，請減少連結');
 return {sections};
}
export function renderSocialPage(root,config,english=false){
 const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text??'';return el;},label=x=>english&&x.en||x.zh;
 root.replaceChildren();
 config.sections.forEach((section,i)=>{
  const title=node(i?'h2':'h1',label(section));title.id='social-title-'+i;root.append(title);
  section.categories.forEach((category,j)=>{
   if(!category.links.length&&!category.zh)return;
   const nav=node('nav');let heading=title;if(category.zh){heading=node('h3',label(category));heading.id='social-category-'+i+'-'+j;root.append(heading);}nav.setAttribute('aria-labelledby',heading.id);
   const list=node('ul');list.className='social-links';
   for(const l of category.links){const item=node('li'),a=node('a',label(l)+' '),arrow=node('span','↗');a.href=l.url;a.target='_blank';a.rel='noopener noreferrer';arrow.setAttribute('aria-hidden','true');a.append(arrow);item.append(a);list.append(item);}
   nav.append(list);root.append(nav);
  });
 });
}
