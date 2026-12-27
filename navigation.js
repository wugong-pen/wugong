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
