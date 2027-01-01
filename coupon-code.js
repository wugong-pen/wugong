// Every new coupon code is 8 capital letters and digits. Generated codes leave out 0/O and 1/I, which are easily misread.
// Codes issued before this rule keep working unchanged.
const letters='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const couponCodeValid=code=>typeof code==='string'&&/^[A-Z0-9]{8}$/.test(code);
export function newCouponCode(){
 for(;;){
  const code=Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>letters[n&31]).join('');
  if(/[A-Z]/.test(code)&&/\d/.test(code))return code;
 }
}
