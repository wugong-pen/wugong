const menuButton=document.querySelector('.menu-toggle');
const siteNav=document.getElementById('site-nav');
function closeMenu(){
  siteNav.classList.remove('is-open');
  menuButton.setAttribute('aria-expanded','false');
  menuButton.textContent='選單';
}
menuButton.addEventListener('click',()=>{
  const open=menuButton.getAttribute('aria-expanded')!=='true';
  menuButton.setAttribute('aria-expanded',String(open));
  menuButton.textContent=open?'關閉選單':'選單';
  siteNav.classList.toggle('is-open',open);
});
siteNav.addEventListener('click',event=>{if(event.target.closest('a'))closeMenu();});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&menuButton.getAttribute('aria-expanded')==='true'){
    closeMenu();menuButton.focus();
  }
});
window.matchMedia('(max-width:1100px)').addEventListener('change',closeMenu);

// The homepage keeps its own cart drawer count; every other page reads the saved cart here.
if(document.getElementById('site-header')){
  const showCartCount=()=>{
    let cart=[];try{cart=JSON.parse(localStorage.getItem('wugongCart')||'[]');}catch{}
    document.getElementById('cartCount').textContent=Array.isArray(cart)?cart.reduce((sum,item)=>sum+(Number(item?.quantity)||0),0):0;
  };
  showCartCount();
  for(const type of ['storage','cartchange','pageshow'])window.addEventListener(type,showCartCount);
}

// Signed-in members see their own name in place of the brand name; it opens the member centre and sign-out.
(()=>{
  const brand=document.querySelector('header .brand');if(!brand)return;
  const header=brand.closest('header'),memberLink=siteNav.querySelector('a[href="/member.html"]'),key='wugong-member-name';
  const wrap=document.createElement('div'),toggle=document.createElement('button'),label=document.createElement('span'),panel=document.createElement('div'),account=document.createElement('a'),signOut=document.createElement('button');
  wrap.className='member-menu';wrap.hidden=true;
  toggle.type='button';toggle.className='member-menu-name';toggle.setAttribute('translate','no');toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls','member-menu-panel');toggle.append(label);
  panel.id='member-menu-panel';panel.className='member-menu-panel';panel.hidden=true;
  account.href='/member.html';account.textContent='會員中心';signOut.type='button';signOut.textContent='登出';
  panel.append(account,signOut);wrap.append(toggle,panel);brand.after(wrap);
  const open=value=>{panel.hidden=!value;toggle.setAttribute('aria-expanded',String(value));if(value)closeMenu();};
  // The name is kept for this tab only, so it does not flicker from page to page.
  const remember=name=>{try{if(name)sessionStorage.setItem(key,name);else sessionStorage.removeItem(key);}catch{}};
  function show(name){
    name=(name||'').trim();remember(name);if(!name)open(false);
    label.textContent=toggle.title=name;wrap.hidden=!name;header.classList.toggle('has-member',!!name);
    if(memberLink)memberLink.textContent=name?'會員中心':'會員登入';
  }
  let latest=0;
  async function refresh(){
    const request=++latest;
    try{const r=await fetch('/api/member',{cache:'no-store',credentials:'same-origin'});if(!r.ok)return;const {member}=await r.json();if(request===latest)show(member?.name);}catch{}
  }
  toggle.addEventListener('click',()=>open(panel.hidden));
  menuButton.addEventListener('click',()=>open(false));
  document.addEventListener('click',event=>{if(!wrap.contains(event.target))open(false);});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!panel.hidden){open(false);toggle.focus();}});
  // The shared sign-out notice then returns the visitor to the homepage.
  signOut.addEventListener('click',async()=>{
    signOut.disabled=true;
    try{const r=await fetch('/api/member/logout',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'});if(r.ok){latest++;show('');}}catch{}finally{signOut.disabled=false;}
  });
  document.addEventListener('memberchange',event=>{latest++;show(event.detail);});
  window.addEventListener('storage',event=>{if(event.key==='wugong-auth-change')refresh();});
  window.addEventListener('pageshow',event=>{if(event.persisted)refresh();});
  let saved='';try{saved=sessionStorage.getItem(key)||'';}catch{}
  if(saved)show(saved);
  refresh();
})();
