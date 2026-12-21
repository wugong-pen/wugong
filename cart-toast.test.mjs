import test from 'node:test';import assert from 'node:assert/strict';import {showCartToast} from './cart-toast.js';
test('cart success notification is transient, centered, and repeated additions reset its one second timer',t=>{
 t.mock.timers.enable({apis:['setTimeout']});const elements=new Map();globalThis.document={getElementById:id=>elements.get(id),createElement:()=>({style:{},setAttribute(){},hidden:false,textContent:''}),body:{append(el){elements.set(el.id,el);}}};
 try{showCartToast();const el=elements.get('cart-added-toast');assert.equal(el.textContent,'已加入購物車');assert.equal(el.hidden,false);assert.match(el.style.cssText,/top:50%;left:50%/);t.mock.timers.tick(800);assert.equal(el.hidden,false);showCartToast();t.mock.timers.tick(999);assert.equal(el.hidden,false);t.mock.timers.tick(1);assert.equal(el.hidden,true);assert.equal(el.textContent,'');assert.equal(elements.size,1);}finally{delete globalThis.document;}
});
