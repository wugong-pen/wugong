let toastTimer;
export function showCartToast(){
 let toast=document.getElementById('cart-added-toast');
 if(!toast){toast=document.createElement('div');toast.id='cart-added-toast';toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');toast.setAttribute('aria-atomic','true');toast.style.cssText='position:fixed;z-index:2147483647;top:50%;left:50%;transform:translate(-50%,-50%);max-width:calc(100vw - 40px);box-sizing:border-box;padding:22px 36px;border:1px solid #d7b36a;border-radius:8px;background:#1d1b17;color:#f5f1e8;box-shadow:0 6px 32px #0009;text-align:center;white-space:normal;font:600 19px/1.5 Arial,sans-serif;pointer-events:none';document.body.append(toast);}
 clearTimeout(toastTimer);toast.hidden=false;toast.textContent='已加入購物車';
 toastTimer=setTimeout(()=>{toast.hidden=true;toast.textContent='';},1000);
}
globalThis.showCartToast=showCartToast;
