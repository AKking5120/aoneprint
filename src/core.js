export const statuses = ['New','Pending','Under Designing','Under Correction','Under Printing','Under Binding','Ready for Dispatch','Dispatched'];
export const money = n => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(n || 0));
export const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const date = s => s ? s.slice(0,10).split('-').reverse().join('/') : '—';
export const time = s => new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true}).format(new Date(s))+' IST';
export const scopeOf = o => o?.profile_id ? String(o.profile_id) : 'non';
export const sum = (rows,key='amount') => Math.round(rows.reduce((n,r)=>n+Number(r[key] || 0),0)*100)/100;
export const cents = n => Math.round((Number(n)+Number.EPSILON)*100);
export function calculate(order, profiles) {
  const seller = profiles.find(p=>String(p.id)===String(order.profile_id));
  const gst = order.type==='GST';
  const interstate = gst && seller && (order.supply!==seller.state_code || order.tax_rule==='igst');
  const amounts = order.items.map(i=>cents(i.price!=='' && i.price!=null ? Number(i.quantity)*Number(i.price) : i.amount));
  const subtotal = amounts.reduce((a,b)=>a+b,0);
  const discount = order.discount_type==='percent' ? Math.round(subtotal*Number(order.discount_value)/100) : cents(order.discount_value);
  let cumulative = 0;
  const items = order.items.map((item,i)=>{
    const amount = amounts[i];
    const before = cumulative;
    cumulative += amount;
    const share = subtotal ? Math.round(discount*cumulative/subtotal)-Math.round(discount*before/subtotal) : 0;
    const rate = gst ? Number(item.rate || 0) : 0;
    const gross = amount-share;
    const inclusive = gst && order.pricing==='inclusive';
    const net = inclusive ? Math.round(gross/(1+rate/100)) : gross;
    const tax = inclusive ? gross-net : Math.round(net*rate/100);
    const cgst = interstate ? 0 : Math.round(tax/2);
    return {amount:amount/100,discount:share/100,taxable:net/100,cgst:cgst/100,sgst:interstate?0:(tax-cgst)/100,igst:interstate?tax/100:0,total:(net+tax)/100};
  });
  return {subtotal:subtotal/100,discount:discount/100,cgst:sum(items,'cgst'),sgst:sum(items,'sgst'),igst:sum(items,'igst'),total:sum(items,'total'),items};
}
const small='Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen'.split(' ');
const tens='Zero Ten Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety'.split(' ');
function words(n) {
  if (n<20) return small[n];
  if (n<100) return tens[Math.floor(n/10)]+(n%10?' '+small[n%10]:'');
  for (const [base,name] of [[1e7,'Crore'],[1e5,'Lakh'],[1000,'Thousand'],[100,'Hundred']]) {
    if (n>=base) return words(Math.floor(n/base))+' '+name+(n%base?' '+words(n%base):'');
  }
}
export function amountWords(value) {
  const amount=cents(value);
  return words(Math.floor(amount/100))+' Rupees'+(amount%100?' and '+words(amount%100)+' Paise':'')+' Only';
}
export function ledger(payments,entries,orders) {
  const byId=new Map(orders.map(o=>[o.id,o]));
  return [...payments.flatMap(p=>{
    const o=byId.get(p.order_id);
    return o?[{...p,scope:scopeOf(o),seller:o.seller,direction:'credit',details:o.number+' · '+o.customer.name,source:'collection'}]:[];
  }),...entries.map(e=>({...e,source:'manual'}))];
}

export function loginEmail(identifier) {
  const login = identifier.trim().toLowerCase();
  if (login.includes('@')) return login;
  if (!/^[a-z0-9][a-z0-9_-]{1,47}$/.test(login)) throw new Error('Enter a valid Shopdesk login ID or email.');
  return login + '@accounts.shopdesk.example';
}
