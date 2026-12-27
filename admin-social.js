import {validateSocialPage,renderSocialPage} from './official-social-page.js';
export async function init({api,node,message}){
 if(new URLSearchParams(location.search).get('section')!=='social')return false;
 const view=document.getElementById('manage-view');document.getElementById('heading').textContent='官方社群';
 const css=node('link');css.rel='stylesheet';css.href='/official-social.css?v=20261228';document.head.append(css);
 let {config:draft,version}=await api('/api/admin/official-social'),saved=JSON.stringify(draft),busy=false;
 const dirty=()=>JSON.stringify(draft)!==saved;
 addEventListener('beforeunload',e=>{if(dirty())e.preventDefault();});
 const button=(label,fn,cls='')=>{const b=node('button',label);b.type='button';b.className=cls;b.onclick=()=>{try{fn();}catch(e){message(e.message);}};return b;};
 const link=()=>({zh:'',en:'',url:''}),category=()=>({zh:'',en:'',links:[link()]});
 function field(root,label,target,key,max,type='text'){const l=node('label',label),i=node('input');i.type=type;i.value=target[key];i.maxLength=max;i.oninput=()=>{target[key]=i.value;status();};l.append(i);root.append(l);return i;}
 // Buttons to reorder or remove one entry of a list.
 function tools(list,index,name){
  const row=node('div');row.className='social-tools';const move=d=>()=>{[list[index],list[index+d]]=[list[index+d],list[index]];draw();};
  const up=button('↑ 上移',move(-1)),down=button('↓ 下移',move(1));up.disabled=!index;down.disabled=index===list.length-1;
  row.append(up,down,button('刪除'+name,()=>{const item=list[index],links=item.links?.length||item.categories?.reduce((n,c)=>n+c.links.length,0)||0;if(links&&!confirm('要刪除「'+(item.zh||'未命名')+'」和裡面的 '+links+' 個連結嗎？儲存後才會生效。'))return;list.splice(index,1);draw();},'danger'));return row;
 }
 const bar=node('div'),state=node('p'),editor=node('div'),preview=node('section');bar.className='form-actions';state.setAttribute('role','status');preview.className='manage-form social-page';preview.hidden=true;
 const status=()=>{state.textContent=dirty()?'⚠ 有尚未儲存的修改，前台還沒有更新。':'';};
 const showPreview=english=>()=>{renderSocialPage(preview,draft,english);preview.hidden=false;preview.scrollIntoView({behavior:'smooth'});};
 async function save(){if(busy)return;busy=true;try{const config=validateSocialPage(draft),d=await api('/api/admin/official-social','POST',{config,version});draft=d.config;version=d.version;saved=JSON.stringify(draft);draw();message('官方社群已更新，前台已生效。');}catch(e){message(e.message);}finally{busy=false;document.getElementById('message').scrollIntoView({behavior:'smooth',block:'center'});}}
 function draw(){
  editor.replaceChildren();
  draft.sections.forEach((s,i)=>{
   const box=node('section');box.className='manage-form';box.append(node('h2','大標題 '+(i+1)+(s.zh?'：'+s.zh:'')));
   const names=node('div');names.className='form-grid';field(names,'大標題',s,'zh',60);field(names,'英文大標題（選填）',s,'en',120);box.append(names,tools(draft.sections,i,'大標題'));
   s.categories.forEach((c,j)=>{
    const group=node('fieldset');group.className='social-category';group.append(node('legend','分類 '+(j+1)));
    const titles=node('div');titles.className='form-grid';field(titles,'分類名稱（可留空，留空時連結直接顯示在大標題下）',c,'zh',60);field(titles,'英文分類名稱（選填）',c,'en',120);group.append(titles);
    if(s.categories.length>1)group.append(tools(s.categories,j,'分類'));
    c.links.forEach((l,k)=>{const row=node('div');row.className='social-link-edit';const cells=node('div');cells.className='form-grid';field(cells,'連結名稱',l,'zh',80);field(cells,'英文名稱（選填）',l,'en',160);row.append(cells);field(row,'網址（https:// 開頭）',l,'url',1000,'url');row.append(tools(c.links,k,'連結'));group.append(row);});
    group.append(button('＋ 新增連結',()=>{c.links.push(link());draw();}));box.append(group);
   });
   box.append(button('＋ 新增分類',()=>{s.categories.push(category());draw();}));editor.append(box);
  });
  status();
 }
 const open=node('a','查看前台頁面 ↗');open.href='/official-social.html';open.target='_blank';open.rel='noopener';
 bar.append(button('＋ 新增大標題',()=>{draft.sections.push({zh:'',en:'',categories:[category()]});draw();editor.lastElementChild.scrollIntoView({behavior:'smooth'});}),button('預覽中文',showPreview(false)),button('Preview English',showPreview(true)),button('儲存並更新前台',save),open);
 const bottom=node('div');bottom.className='form-actions';bottom.append(button('儲存並更新前台',save));
 view.append(node('p','第一個大標題會成為頁面主標題。英文留空時，英文版會顯示中文名稱。修改後請按「儲存並更新前台」。'),bar,state,editor,bottom,preview);draw();return true;
}
