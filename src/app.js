import { estimateWorkspace } from './estimates.js';
import { invoicePdf } from './invoice-pdf.js';
import { createClient } from '@supabase/supabase-js';
import { statuses, money, today, date, time, scopeOf, sum, calculate, amountWords, ledger, loginEmail } from './core.js';
import { seedDemo } from './demo.js';

const iconPaths={
  store:'<path d="M3 9h18l-2-5H5L3 9zm1 0v11h16V9M9 20v-7h6v7M3 9a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0"/>',
  dashboard:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  chart:'<path d="M3 3v18h18M7 15l5-5 4 3 5-6"/>',plus:'<path d="M12 5v14M5 12h14"/>',
  box:'<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10"/>',
  file:'<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7m-7 4h7"/>',
  users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0112 0v2m0-16a3 3 0 010 6m2 4a5 5 0 014 4v2"/>',
  wallet:'<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M21 10h-6a3 3 0 000 6h6m-6-3h1"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M10 3h4l1 3 3 1 3 3v4l-3 1-1 3-3 3h-4l-1-3-3-1-3-3v-4l3-1 1-3z"/>',
  download:'<path d="M12 3v12m-5-5l5 5 5-5M4 16v5h16v-5"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="M16 16l4 4"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check:'<path d="M4 12l5 5L20 6"/>',truck:'<path d="M3 5h12v12H3zm12 5h4l3 4v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  edit:'<path d="M4 20l4-1L20 7l-3-3L5 16zM14 7l3 3"/>',
  print:'<path d="M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6z"/>',
  message:'<path d="M5 18l-2 3 5-1a9 9 0 10-3-2zM8 12h8"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',close:'<path d="M6 6l12 12M18 6L6 18"/>'
};
const icon=(name,size=19)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name]||iconPaths.file}</svg>`;
const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const attr=safe;
const options=(choices,value='',placeholder='')=>(placeholder?`<option value="">${safe(placeholder)}</option>`:'')+
 choices.map(c=>{const [k,n]=Array.isArray(c)?c:[c,c];return `<option value="${attr(k)}" ${String(k)===String(value)?'selected':''}>${safe(n)}</option>`;}).join('');
const control=(label,name,value='',type='text',extra='')=>`<label>${safe(label)}<input type="${type}" name="${name}" value="${attr(value)}" ${extra}></label>`;
const select=(label,name,choices,value,placeholder='',extra='')=>`<label>${safe(label)}<select name="${name}" ${extra}>${options(choices,value,placeholder)}</select></label>`;
const textarea=(label,name,value='')=>`<label>${safe(label)}<textarea name="${name}" rows="2">${safe(value)}</textarea></label>`;
const button=(label,action,style='secondary',glyph='')=>`<button type="button" class="btn ${style}" data-action="${attr(action)}">${glyph?icon(glyph,17):''}${safe(label)}</button>`;
const link=(label,route,style='secondary',glyph='')=>`<a class="btn ${style}" href="#${attr(route)}">${glyph?icon(glyph,17):''}${safe(label)}</a>`;
const formValues=f=>Object.fromEntries(new FormData(f));
const statusClass=s=>['blue','amber','violet','rose','violet','amber','green','green'][statuses.indexOf(s)]||'muted';
const pill=s=>`<span class="pill ${statusClass(s)}"><i></i>${safe(s)}</span>`;
const orderPayments=id=>data.payments.filter(p=>p.order_id===id);
const paidFor=id=>sum(orderPayments(id));
const balance=o=>Math.round((Number(o.total)-paidFor(o.id))*100)/100;
const profileLabel=(s,full=false)=>{
 const p=data.profiles.find(p=>String(p.id)===String(s));
 return p?(full?`${p.name} · ${p.gstin||'GSTIN pending'}`:p.name):s==='common'?'Common Business':'Non-GST';
};
const scopes=()=>[['1',profileLabel('1')],['2',profileLabel('2')],['non','Non-GST']];
const splitTaxLabel=code=>['04','26','31','35','38'].includes(code)?'UTGST':'SGST';
const states='01 Jammu and Kashmir|02 Himachal Pradesh|03 Punjab|04 Chandigarh|05 Uttarakhand|06 Haryana|07 Delhi|08 Rajasthan|09 Uttar Pradesh|10 Bihar|11 Sikkim|12 Arunachal Pradesh|13 Nagaland|14 Manipur|15 Mizoram|16 Tripura|17 Meghalaya|18 Assam|19 West Bengal|20 Jharkhand|21 Odisha|22 Chhattisgarh|23 Madhya Pradesh|24 Gujarat|26 Dadra and Nagar Haveli and Daman and Diu|27 Maharashtra|29 Karnataka|30 Goa|31 Lakshadweep|32 Kerala|33 Tamil Nadu|34 Puducherry|35 Andaman and Nicobar Islands|36 Telangana|37 Andhra Pradesh|38 Ladakh|97 Other Territory|96 Foreign Country'.split('|').map(x=>[x.slice(0,2),x]);
const app=document.querySelector('#app');
const estimates=estimateWorkspace({safe,control,select,textarea,button,link,header,empty,states,splitTaxLabel});
let config=SHOP_CONFIG;
try { if (!config.url) config=JSON.parse(localStorage.getItem('shopdesk-connection')||'null')||config; } catch {}
const sb=config.url&&config.key&&!new URLSearchParams(location.search).has('demo')?createClient(config.url,config.key):null;
let demo=!sb, data=seedDemo(), currentUser=null, role=demo?'admin':null, loading=Boolean(sb), problem='', draft=null, lastRoute='', drawer=false, busy=false, toastTimer, loadVersion=0;
let filters={}, ledgerFilters={}, customerFilter='', customerSearch='', backRoute='orders';
const routes=[
 ['dashboard','Order Dashboard','dashboard'],['business','Business Dashboard','chart'],['new','New Order','plus'],['orders','All Orders','box'],
 ['profile-1','GST Profile 1 Orders','file'],['profile-2','GST Profile 2 Orders','file'],['non-gst','Non-GST Orders','file'],
 ['customers','Customers','users'],['payments','Payments','wallet'],['reports','Reports','chart'],['settings','Settings','settings']
];
const draftKey=id=>`shopdesk-draft:${demo?'sample':currentUser?.id||'signed-out'}:${id||'new'}`;
function localGet(key){try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}}
function localSet(key,value){localStorage.setItem(key,JSON.stringify(value));}
function notify(message,error=false){
 const node=document.querySelector('#notice');
 clearTimeout(toastTimer);
 node.className=error?'notice error':'notice';
 node.textContent=message;
 toastTimer=setTimeout(()=>{node.className='';node.textContent='';},6500);
}
async function readAll(table,key='id') {
 const result=[];
 for(let offset=0;;offset+=500){
  let q=sb.from(table).select('*').order(key);
  if(table==='items') q=q.order('position');
  const {data:rows,error}=await q.range(offset,offset+499);
  if(error) throw error;
  result.push(...rows);
  if(rows.length<500) return result;
 }
}
async function load() {
 const generation=++loadVersion;
 const userId=currentUser?.id;
 const {data:member,error}=await sb.from('members').select('role').eq('user_id',userId).maybeSingle();
 if(generation!==loadVersion) return;
 if(error) throw error;
 if(!member){role=null; throw new Error('This account has no shop membership. Contact your administrator.');}
 const tables=[['profiles'],['customers'],['orders'],['items','order_id'],['invoices','order_id'],['payments'],['entries'],...(member.role==='admin'?[['audit']]:[])];
 const optional=['estimate_shop','estimate_catalog','estimate_enquiries','estimates','saved_products'];
 const [values,estimateValues]=await Promise.all([
  Promise.all(tables.map(([t,key])=>readAll(t,key))),
  Promise.all(optional.map(t=>readAll(t==='estimates'&&member.role==='admin'?'estimate_owner_report':t).catch(error=>{
   if(error.code==='PGRST205'||error.code==='42P01')return null;
   throw error;
  }))),
 ]);
 if(generation!==loadVersion) return;
 role=member.role;
 data={audit:[],...Object.fromEntries(tables.map(([t],i)=>[t,values[i]])),...Object.fromEntries(optional.map((t,i)=>[t,estimateValues[i]]))};
}
async function refresh() {
 loading=true; problem=''; render();
 try{await load();}catch(e){problem=e.message;}
 loading=false; render();
}
function route(){return decodeURIComponent(location.hash.slice(1)||'dashboard');}
function navigate(r){if(route()===r)render();else location.hash=r;}
function whatsapp(o){
 if(!/^\d{8,15}$/.test(o.customer.phone||''))return '';
 const msg=`Hello ${o.customer.name}, this is ${o.seller.name}.\nOrder: ${o.number}\nStatus: ${o.status}\nTotal: ${money(o.total)}\nReceived: ${money(paidFor(o.id))}\nBalance: ${money(balance(o))}`;
 return `<a class="btn whatsapp secondary" ${window.ShopdeskAndroid?'':'target="_blank" rel="noopener noreferrer"'} href="https://wa.me/${attr(o.customer.phone)}?text=${encodeURIComponent(msg)}">${icon('message',17)} WhatsApp</a>`;
}
function apkUrl(){return window.ShopdeskAndroid?'https://shop.aoneprints.in/shopdesk.apk':'./shopdesk.apk';}
function downloadButton(){
 return `<a class="btn secondary" href="${attr(apkUrl())}" ${window.ShopdeskAndroid?'':'download'}>${icon('download',17)} Download Android App</a>`;
}
function header(title,desc,actions=''){
 return `<section class="page-header"><div><h1>${safe(title)}</h1>${desc?`<p>${safe(desc)}</p>`:''}</div><div class="actions">${actions}</div></section>`;
}
function empty(message){return `<div class="empty">${icon('box',28)}<p>${safe(message)}</p></div>`;}
function navigateLink([key,label,glyph],active){
 return `<a class="nav-link ${key===active?'selected':''}" href="#${key}" ${key===active?'aria-current="page"':''}>${icon(glyph,18)}<span>${safe(label)}</span></a>`;
}
function render(){
 const r=route();
 if(lastRoute!==r){
  if(r.startsWith('order/')&&['orders','profile-1','profile-2','non-gst','dashboard','customers','payments'].includes(lastRoute))backRoute=lastRoute;
  drawer=false;
  if(r!=='new'&&!r.startsWith('edit/'))draft=null;
  lastRoute=r;
 }
 if(sb&&(!currentUser||!role)){
  app.innerHTML=`<main class="center"><section class="panel auth"><img src="./icon.svg" width="48" height="48" alt=""><h1>Shopdesk</h1>${loading?'<p>Loading workspace…</p>':currentUser?`<p class="form-error">${safe(problem||'Business membership required.')}</p>${button('Sign out','signout')}`:`<p>Sign in to manage your shop.</p><form data-form="login">${control('Login ID or email','identifier','','text','required autocomplete="username" autocapitalize="none" spellcheck="false"')}${control('Password','password','','password','required autocomplete="current-password"')}<button class="btn primary">Sign in</button></form>`}${downloadButton()} <a class="btn ghost" href="?demo=1#dashboard">View sample workspace</a></section></main>`;
  return;
 }
 const base=r.split('/')[0].split('?')[0];
 const active=['order','invoice','edit'].includes(base)?'orders':base;
 const label=['estimate','estimates'].includes(base)?'Estimates':routes.find(x=>x[0]===active)?.[1]||'Order Dashboard';
 app.innerHTML=`<div class="layout"><aside class="sidebar ${drawer?'open':''}" aria-label="Main navigation">
  <a class="brand" href="#dashboard"><img src="./icon.svg" alt=""><div><strong>Shopdesk</strong><small>Shop management</small></div></a>
  <nav><div class="nav-group">WORKSPACE</div>${routes.slice(0,4).map(x=>navigateLink(x,active)).join('')}
  ${[['1','profile-1'],['2','profile-2'],['non','non-gst']].map(([scope,key])=>`<div class="nav-group">${safe(profileLabel(scope))}</div>
  ${navigateLink([key,'Orders','box'],active)}
  ${navigateLink(['estimates/'+scope,'Estimates','file'],r.split('?')[0])}
  ${navigateLink(['estimates/'+scope+'/new','Create Estimate','plus'],r.split('?')[0])}`).join('')}
  ${role==='admin'?navigateLink(['estimates/all','All Profiles','chart'],r.split('?')[0]):''}
  <div class="nav-group">MANAGEMENT</div>${routes.slice(7).map(x=>navigateLink(x,active)).join('')}</nav>
  <div class="side-end"><a class="nav-link" href="${attr(apkUrl())}" ${window.ShopdeskAndroid?'':'download'}>${icon('download',18)} Download Android App</a>
  <div class="account"><span class="avatar">${safe((currentUser?.email||'SD').slice(0,2).toUpperCase())}</span><span><strong>${demo?'Sample workspace':safe(currentUser.email)}</strong><small>${demo?'Demo data':safe(role)}</small></span>${!demo?button('Sign out','signout','ghost'):''}</div></div></aside>
  <div class="main"><div class="topbar"><button class="btn ghost mobile-menu" data-action="menu" aria-label="More navigation">${icon('menu')} More</button><span class="breadcrumb">Workspace <b>/</b> <strong>${safe(label)}</strong></span>
  <div class="top-right"><span class="top-date">${icon('calendar',17)} ${date(today())}</span><span class="environment ${demo?'demo':''}"><i></i>${demo?'Demo mode':loading?'Loading…':'Connected'}</span></div></div>
  <main class="content">${problem?`<p class="form-error">${safe(problem)} ${button('Reload','reload')}</p>`:''}${loading?'<div class="panel empty">Loading records…</div>':page(r)}</main></div></div>`;
}
function page(r){
 const [base,id,action]=r.split('?')[0].split('/');
 if(base==='estimates'||base==='estimate'){
  if(!demo&&!data.estimates)return header('Estimates','')+empty('The owner needs to apply the estimate database migration.');
  if(base==='estimate')return estimates.detail(data,id);
  if(!['1','2','non','all'].includes(id))return empty('Profile not found.');
  if(id==='all')return estimates.list(data,id,role==='admin');
  if(action==='new')return estimates.editor(data,id,new URLSearchParams(r.split('?')[1]||'').get('enquiry'));
  if(action==='enquiry')return estimates.enquiryForm(data,id);
  return estimates.list(data,id,role==='admin');
 }
 if(base==='new'||base==='edit')return orderEditor(id);
 if(base==='order')return orderDetail(id);
 if(base==='invoice')return invoicePage(id);
 if(base==='dashboard')return dashboard();
 if(['orders','profile-1','profile-2','non-gst'].includes(base))return orderList(base,r);
 if(base==='business'||base==='reports'||base==='payments')return finance(base);
 if(base==='customers')return customers(id);
 if(base==='settings')return settings();
 return dashboard();
}
const statusIcons=['file','clock','edit','edit','print','box','check','truck'];
function dashboard(){
 const recent=[...data.orders].sort((a,b)=>b.order_date.localeCompare(a.order_date)||b.number.localeCompare(a.number)).slice(0,6);
 return header('Order Dashboard','Track jobs from order intake to dispatch.',link('New Order','new','primary','plus'))+
 `<div class="section-heading"><div><h2>Order pipeline</h2><p>Open a status to see matching orders.</p></div><span class="count">${data.orders.length} total orders</span></div>
 <div class="status-grid">${statuses.map((s,i)=>`<a class="stat panel" href="#orders?status=${encodeURIComponent(s)}"><span class="stat-icon ${statusClass(s)}">${icon(statusIcons[i],20)}</span><span class="stat-label">${s}</span><strong>${data.orders.filter(o=>o.status===s).length}</strong></a>`).join('')}</div>
 <section class="panel table-panel"><div class="panel-head"><div><h2>Recent orders</h2><p>Latest orders across all registrations.</p></div>${link('View all orders','orders')}</div>${orderTable(recent,true)}</section>`;
}
function orderTable(rows,compact=false){
 if(!rows.length)return empty('No matching orders.');
 return `<div class="table-wrap order-desktop"><table><thead><tr><th>Order</th><th>Customer</th><th>Registration</th><th>Status</th><th>Order date</th><th class="right">Total</th>${compact?'':'<th class="right">Balance</th>'}<th>Contact</th></tr></thead><tbody>
 ${rows.map(o=>`<tr><td><a class="order-no" href="#order/${o.id}">${safe(o.number)}</a><small>${safe(data.items.find(i=>i.order_id===o.id)?.job||'')}</small></td><td>${safe(o.customer.name)}</td><td><span class="profile-tag ${o.profile_id?'gst':''}">${o.profile_id?'GST '+o.profile_id:'Non-GST'}</span></td><td>${pill(o.status)}</td><td>${date(o.order_date)}</td><td class="right number">${money(o.total)}</td>${compact?'':`<td class="right number">${money(balance(o))}</td>`}<td>${whatsapp(o)||'—'}</td></tr>`).join('')}
 </tbody></table></div><div class="order-mobile">${rows.map(o=>`<article class="mobile-order"><div><a class="order-no" href="#order/${o.id}">${safe(o.number)}</a>${pill(o.status)}</div><strong>${safe(o.customer.name)}</strong><small>${date(o.order_date)} · ${o.profile_id?'GST '+o.profile_id:'Non-GST'}</small><div><span>${money(o.total)} <small>total</small></span><span>${money(balance(o))} <small>balance</small></span></div>${whatsapp(o)}</article>`).join('')}</div>`;
}
function orderList(base,r){
 const scope={'profile-1':'1','profile-2':'2','non-gst':'non'}[base];
 const qs=new URLSearchParams(r.split('?')[1]||'');
 const f=filters[r]||{status:qs.get('status')||'',scope:scope||'',customer:qs.get('customer')||'',sort:'date'};
 const filtered=data.orders.filter(o=>{
  const bal=balance(o), paid=paidFor(o.id);
  const payment=f.payment==='paid'?bal===0:f.payment==='partial'?paid>0&&bal>0:f.payment==='unpaid'?paid===0:true;
  const term=(f.search||'').toLowerCase();
  return (!f.from||o.order_date>=f.from)&&(!f.to||o.order_date<=f.to)&&(!f.scope||scopeOf(o)===f.scope)&&
   (!f.status||o.status===f.status)&&(!f.customer||o.customer_id===f.customer)&&payment&&
   (!term||[o.number,o.customer.name,o.customer.phone,...data.items.filter(i=>i.order_id===o.id).map(i=>i.job)].some(v=>String(v||'').toLowerCase().includes(term)));
 });
 filtered.sort((a,b)=> f.sort==='number'?a.number.localeCompare(b.number,undefined,{numeric:true}):f.sort==='amount'?b.total-a.total:f.sort==='balance'?balance(b)-balance(a):b.order_date.localeCompare(a.order_date)||b.number.localeCompare(a.number,undefined,{numeric:true}));
 return header(routes.find(x=>x[0]===base)[1],scope?profileLabel(scope,true):'Search, filter and manage shop orders.',link('New Order','new','primary','plus'))+
 `<form class="panel filters" data-form="filters">${control('Search','search',f.search,'search','placeholder="Order, customer or job"')}
 ${control('From','from',f.from,'date')}${control('To','to',f.to,'date')}${select('Status','status',statuses,f.status,'All statuses')}
 ${select('Customer','customer',data.customers.map(c=>[c.id,c.name]),f.customer,'All customers')}${select('Registration','scope',scopes(),f.scope,'All registrations',scope?'disabled':'')}
 ${select('Payment','payment',[['paid','Paid'],['partial','Part paid'],['unpaid','Unpaid']],f.payment,'All payments')}
 ${select('Sort by','sort',[['date','Date (newest)'],['number','Order number'],['amount','Amount (highest)'],['balance','Balance (highest)']],f.sort)}
 <div class="actions"><button class="btn primary">Apply filters</button>${button('Reset','reset-filters')}</div></form>
 <section class="panel table-panel"><div class="panel-head"><h2>Orders</h2><span class="count">${filtered.length} records</span></div>${orderTable(filtered)}</section>`;
}
const productSaves=new WeakMap();
const blankItem=()=>({job:'',specs:'',quantity:'',unit:'',price:'',amount:'',hsn:'',rate:''});
function buildDraft(id){
 const saved=localGet(draftKey(id));
 if(saved)return saved;
 const o=data.orders.find(o=>o.id===id);
 if(o)return {...o,type:o.profile_id?'GST':'Non-GST',customer:{...o.customer,id:o.customer_id},items:data.items.filter(i=>i.order_id===id).sort((a,b)=>a.position-b.position).map(i=>({...i,price:i.price??''}))};
 return {id:crypto.randomUUID(),revision:null,type:'',profile_id:'',order_date:today(),delivery_date:'',pricing:'exclusive',supply:'',tax_rule:'standard',discount_type:'fixed',discount_value:'',customer:{id:'',name:'',phone:'',address:'',gstin:''},items:[blankItem()]};
}
function editorStatus(message='Draft saved on this device'){
 const n=document.querySelector('#save-state');if(n)n.textContent=message;
}
function keepDraft(){
 try{localSet(draftKey(draft.edit),draft);editorStatus(navigator.onLine?'Draft saved on this device':'Offline · draft saved on this device');}
 catch{editorStatus('Device storage unavailable · keep this page open');}
}
function orderEditor(id){
 if(id&&!data.orders.some(o=>o.id===id))return empty('Order missing.');
 if(data.invoices.some(i=>i.order_id===id))return orderDetail(id);
 if(!draft||draft.edit!==id)draft={...buildDraft(id),edit:id};
 const d=draft, gst=d.type==='GST';
 const profile=data.profiles.find(p=>String(p.id)===String(d.profile_id));
 const seller=d.seller&&d.seller.gstin!==profile?.gstin?d.seller:profile;
 return header(id?'Edit order':'New Order',id?d.number:'Enter order details and add products.',link('Back',id?'order/'+id:'orders'))+
 `<form class="editor" data-form="order"><div class="editor-main">
 <section class="panel form-panel"><h2>Order details</h2><div class="form-grid">
 ${select('Order type','type',['GST','Non-GST'],d.type,'Choose order type','required '+(id?'disabled':''))}
 ${gst?select('GST profile','profile_id',scopes().slice(0,2).map(([k])=>[k,seller&&String(seller.id)===k?`${seller.name} · ${seller.gstin||'GSTIN pending'}`:profileLabel(k,true)]),d.profile_id,'Choose GST profile','required '+(id?'disabled':'')):''}
 ${control('Order date','order_date',d.order_date,'date','required')}${control('Delivery date (optional)','delivery_date',d.delivery_date,'date')}
 ${gst?select('Place of supply','supply',states,d.supply,'Choose state / territory','required')+select('GST pricing','pricing',[['exclusive','Tax exclusive'],['inclusive','Tax inclusive']],d.pricing)+select('Transaction tax rule','tax_rule',[['standard','Determine from state codes'],['igst','IGST applies by transaction rule']],d.tax_rule):''}</div>
 ${gst&&seller?`<div class="seller-confirm"><strong>${safe(seller.name)}</strong><span>Seller GSTIN ${safe(seller.gstin||'requires setup')}</span></div>`:''}</section>
 <section class="panel form-panel"><h2>Customer</h2><div class="form-grid">
 ${control('Find existing customer','reuse_search','','search','placeholder="Name or phone"')}
 ${select('Reuse customer','customer_id',data.customers.map(c=>[c.id,c.name+(c.phone?' · '+c.phone:'')]),d.customer.id,'New customer')}
 ${control('Customer name','customer_name',d.customer.name,'text','required')}${control('Phone with country code','customer_phone',d.customer.phone,'tel','placeholder="+91"')}
 ${control('Customer GSTIN (optional)','customer_gstin',d.customer.gstin)}${textarea('Customer address (optional)','customer_address',d.customer.address)}</div></section>
 <section class="panel form-panel"><div class="panel-head inline"><h2>Products</h2><div class="actions">${button('Add Saved Product','saved-products-open','secondary','search')}${button('Add Product','add-item','secondary','plus')}</div></div>
 <dialog id="saved-product-picker" aria-labelledby="saved-product-heading">
 <div class="panel-head inline"><h2 id="saved-product-heading">Add Saved Product</h2>${button('Close','saved-products-close','ghost')}</div>
 ${control('Search products','saved_product_search','','search','placeholder="Name, specifications or unit"')}
 <div id="saved-product-results" class="saved-product-results" aria-live="polite"></div></dialog>
 ${d.items.map((item,i)=>product(item,i,gst)).join('')}
 </section></div><aside><section class="panel form-panel totals sticky"><h2>Order summary</h2><div class="form-grid">
 ${select('Discount type','discount_type',[['fixed','Fixed ₹'],['percent','Percentage']],d.discount_type)}
 ${control('Discount','discount_value',d.discount_value,'number','min="0" step="0.01" placeholder="0"')}</div>
 <div id="totals"></div><button class="btn primary full" ${busy?'disabled':''}>${busy?'Saving…':'Save order'}</button><p id="save-state" class="muted">${demo?'Sample workspace':localGet(draftKey(id))?'Draft saved on this device':'Ready to save'}</p></section></aside></form>`;
}
function product(item,i,gst){
 const n=(name)=>'item_'+i+'_'+name;
 const num='min="0" step="0.01"';
 return `<div class="product"><div class="product-head"><strong>Item ${i+1}</strong><div class="actions">${button('Save Product','save-product:'+i,'secondary')}${button('Remove','remove-item:'+i,'ghost')}</div></div><div class="product-grid">
 ${control('Job Name',n('job'),item.job,'text','required')}${control('Specs',n('specs'),item.specs)}
 ${control('Quantity',n('quantity'),item.quantity,'number','required min="0.001" step="0.001"')}
 ${control('Price',n('price'),item.price,'number',num)}
 ${control('Amount',n('amount'),item.amount,'number',num+' '+(item.price!==''?'readonly':'required'))}
 ${control('Unit',n('unit'),item.unit,'text','placeholder="pcs"')}
 ${gst?control('HSN / SAC',n('hsn'),item.hsn)+control('GST rate %',n('rate'),item.rate,'number',num+' max="100" required'):''}</div><p class="product-save-status" data-product-status="${i}" role="status"></p><div class="item-tax" id="item-tax-${i}"></div></div>`;
}
function paintProductSaves(){
 draft?.items.forEach((item,i)=>{
  const state=productSaves.get(item);
  const action=document.querySelector(`[data-action="save-product:${i}"]`);
  const status=document.querySelector(`[data-product-status="${i}"]`);
  if(!action||!status)return;
  action.disabled=Boolean(state?.busy);
  action.textContent=state?.busy?'Saving…':'Save Product';
  status.textContent=state?.message||'';
  status.classList.toggle('product-save-error',Boolean(state?.error));
 });
}
async function saveProduct(item){
 if(productSaves.get(item)?.busy)return;
 function show(message,error=false,busy=false){
  productSaves.set(item,{message,error,busy});
  paintProductSaves();
 }
 const job=item.job.trim();
 if(!job){show('Enter a product name first.',true);return;}
 if(demo){show('Sign in to save products to the shared catalog.',true);return;}
 if(!data.saved_products){show('The saved products migration is required.',true);return;}
 const payload={job,specs:item.specs,unit:item.unit,price:item.price===''?null:item.price};
 show('Saving product…',false,true);
 const buyer=currentUser?.id;
 const catalog=data.saved_products;
 try{
  const {data:result,error}=await sb.rpc('save_order_product',{product:payload});
  if(error)throw error;
  if(result.status==='duplicate'){show('This product is already saved.');return;}
  if(result.status!=='saved')throw new Error('Unexpected response from the product catalog.');
  if(currentUser?.id===buyer&&data.saved_products===catalog)catalog.push(result.product);
  show('Product saved.');
 }catch(error){show('Product could not be saved. '+error.message,true);}
}
function showSavedProducts(search=''){
 const results=document.querySelector('#saved-product-results');
 if(!results)return;
 const query=search.trim().toLocaleLowerCase();
 const matching=(data.saved_products||[]).filter(product=>
  [product.job,product.specs,product.unit].some(value=>value.toLocaleLowerCase().includes(query)))
  .sort((a,b)=>a.job.localeCompare(b.job));
 results.innerHTML=(matching.length?matching.map(p=>`<button type="button" class="saved-product-choice" data-action="saved-product-pick:${attr(p.id)}">
   <strong>${safe(p.job)}</strong><span>${safe([p.specs,p.unit,p.price==null?'No saved price':money(p.price)].filter(Boolean).join(' · '))}</span></button>`).join('')
  :empty(!demo&&!data.saved_products?'The saved products migration is required.':query?'No matching products.':'No saved products yet.'));
}
function reuseSavedProduct(id){
 const item=data.saved_products?.find(product=>product.id===id);
 if(!draft||!item)return;
 const fields={job:item.job,specs:item.specs,unit:item.unit,price:item.price==null?'':String(item.price)};
 let index=draft.items.findIndex(row=>Object.values(row).every(value=>value===''||value==null));
 if(index<0){index=draft.items.length;draft.items.push(blankItem());}
 Object.assign(draft.items[index],fields);
 document.querySelector('#saved-product-picker').close();
 keepDraft();
 render();
 document.querySelector(`[name="item_${index}_quantity"]`)?.focus();
}

function previewTotals(){
 const node=document.querySelector('#totals');if(!node||!draft)return;
 const profile=data.profiles.find(p=>String(p.id)===String(draft.profile_id));
 const {items,...calculation}=calculate(draft,draft.seller&&draft.seller.gstin!==profile?.gstin?[draft.seller]:data.profiles);
 const paid=paidFor(draft.id);
 node.innerHTML=summary(calculation,paid,draft.type==='GST',splitTaxLabel(draft.supply));
 items.forEach((i,index)=>{
  const field=document.querySelector(`[name="item_${index}_amount"]`);
  if(!field)return;
  if(field.readOnly)field.value=i.amount.toFixed(2);
  document.querySelector('#item-tax-'+index).textContent=draft.type==='GST'?
   `Taxable ${money(i.taxable)} · ${i.igst?`IGST ${money(i.igst)}`:`CGST ${money(i.cgst)} · ${splitTaxLabel(draft.supply)} ${money(i.sgst)}`} · Total ${money(i.total)}`:'';
 });
}
function summary(o,paid,gst,splitLabel=splitTaxLabel(o.supply)){
 const rows=[['Subtotal',o.subtotal],['Discount',-o.discount],...(gst?[['CGST',o.cgst],[splitLabel,o.sgst],['IGST',o.igst]]:[]),['Total',o.total],['Received',paid],['Balance',Number(o.total)-paid]];
 return `<dl class="summary">${rows.map(([k,v])=>`<div class="${['Total','Balance'].includes(k)?'strong':''}"><dt>${k}</dt><dd>${money(v)}</dd></div>`).join('')}</dl>`;
}
function orderDetail(id){
 const o=data.orders.find(o=>o.id===id);
 if(!o)return header('Order missing','',link('Back','orders'));
 const inv=data.invoices.find(i=>i.order_id===id), paid=paidFor(id), items=data.items.filter(i=>i.order_id===id).sort((a,b)=>a.position-b.position);
 return header(o.number,o.customer.name,link('Back',backRoute)+(inv?'':link('Edit order','edit/'+id,'secondary','edit'))+link(inv?'View invoice':'Invoice preview','invoice/'+id,'primary','file')+whatsapp(o))+
 `<div class="editor"><div class="editor-main"><section class="panel form-panel"><h2>Order details</h2><dl class="details">
 <div><dt>Seller</dt><dd>${safe(o.seller.name)} ${o.profile_id?' · '+safe(o.seller.gstin):' · Non-GST'}</dd></div>
 <div><dt>Order date</dt><dd>${date(o.order_date)}</dd></div><div><dt>Delivery date</dt><dd>${date(o.delivery_date)}</dd></div>
 <div><dt>Customer GSTIN</dt><dd>${safe(o.customer.gstin||'—')}</dd></div><div><dt>Customer address</dt><dd>${safe(o.customer.address||'—')}</dd></div></dl>
 <form class="form-row" data-form="status" data-id="${id}">${select('Status','status',statuses,o.status)}<button class="btn secondary">Update status</button></form></section>
 <section class="panel form-panel"><h2>Products</h2>${invoiceItems(items,Boolean(o.profile_id),o.supply)}</section>
 <section class="panel form-panel"><h2>Payment history</h2>${paymentTable(orderPayments(id))}
 ${balance(o)>0?`<h3>Record a payment</h3><form class="form-grid" data-form="payment" data-id="${id}">${control('Payment date','date',today(),'date','required')}${control('Amount','amount','','number','required min="0.01" step="0.01" max="'+balance(o)+'"')}
 ${select('Mode','mode',['Cash','Online'],'','Choose payment mode','required')}${control('Reference','reference')}${textarea('Notes','notes')}<div><button class="btn primary">Save payment</button></div></form>`:''}</section></div>
 <aside><section class="panel form-panel totals sticky"><h2>Order summary</h2>${summary(o,paid,Boolean(o.profile_id))}</section></aside></div>`;
}
function paymentTable(rows){
 if(!rows.length)return empty('No payments recorded.');
 return `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Order</th><th>Mode</th><th>Reference / Notes</th><th class="right">Amount</th></tr></thead><tbody>
 ${[...rows].sort((a,b)=>b.date.localeCompare(a.date)).map(p=>`<tr><td>${date(p.date)}</td><td><a href="#order/${p.order_id}">${safe(data.orders.find(o=>o.id===p.order_id)?.number)}</a></td><td>${safe(p.mode)}</td><td>${safe([p.reference,p.notes].filter(Boolean).join(' · '))}</td><td class="right">${money(p.amount)}</td></tr>`).join('')}</tbody></table></div>`;
}
function invoiceItems(items,gst,supply){
 return `<div class="table-wrap invoice-items"><table><thead><tr><th>Job / Specs</th>${gst?'<th>HSN / SAC</th>':''}<th>Qty / Unit</th><th>Rate</th><th>Amount</th><th>Discount</th>${gst?`<th>Taxable</th><th>GST rate</th><th>CGST</th><th>${splitTaxLabel(supply)}</th><th>IGST</th>`:''}<th>Total</th></tr></thead><tbody>
 ${items.map(i=>`<tr><td><strong>${safe(i.job)}</strong><small>${safe(i.specs)}</small></td>${gst?`<td>${safe(i.hsn||'—')}</td>`:''}<td>${safe(i.quantity)} ${safe(i.unit)}</td><td>${i.price==null?'—':money(i.price)}</td><td>${money(i.amount)}</td><td>${money(i.discount)}</td>
 ${gst?`<td>${money(i.taxable)}</td><td>${safe(i.rate)}%</td><td>${money(i.cgst)}</td><td>${money(i.sgst)}</td><td>${money(i.igst)}</td>`:''}<td>${money(i.total)}</td></tr>`).join('')}</tbody></table></div>`;
}
function invoicePage(id){
 const live=data.orders.find(o=>o.id===id);
 if(!live)return empty('Order missing.');
 const inv=data.invoices.find(i=>i.order_id===id);
 const o=inv?.snapshot.order||live;
 const items=inv?.snapshot.items||data.items.filter(i=>i.order_id===id).sort((a,b)=>a.position-b.position);
 const paid=inv?.snapshot.paid??paidFor(id);
 const seller=o.seller, gst=Boolean(o.profile_id);
 return header('Invoice preview',inv?'Finalized invoice · '+inv.number:'Review the seller, taxes and customer before finalizing.',link('Back','order/'+id)+whatsapp(live)+button('Print','print','secondary','print')+button('Save PDF','invoice-pdf','secondary','download')+(inv?'':button('Finalize invoice','finalize:'+id,'primary','check')))+
 `${inv?'':`<dialog id="finalize-dialog"><h2>Finalize invoice?</h2><p>The invoice number will be assigned and its financial details locked.</p><div class="actions">${button('Cancel','cancel-finalize')}${button('Finalize invoice','confirm-finalize:'+id,'primary','check')}</div></dialog>`}
 <p id="invoice-error" class="form-error" hidden role="alert"></p>
 <section id="invoice-download" class="panel form-panel" hidden aria-live="polite"></section>
 <article class="paper print-target" data-filename="${attr(inv?.number||o.number+'-draft')}"><div class="invoice-head"><div><h2>${safe(seller.name)}</h2><div class="preserve">${safe(seller.address||'')}</div>
 ${gst?`<div>GSTIN <strong>${safe(seller.gstin)}</strong></div><div>${safe(seller.state)} · ${safe(seller.state_code)}</div>`:''}
 <div>${safe([seller.phone,seller.email].filter(Boolean).join(' · '))}</div></div>
 ${seller.logo?`<img class="seller-logo" src="${attr(seller.logo)}" alt="Business logo">`:''}</div>
 <h1 class="invoice-title">${gst?'TAX INVOICE':'NON-GST INVOICE'}${inv?'':' · DRAFT'}</h1>
 <div class="bill-grid"><div><strong>Bill to</strong><div>${safe(o.customer.name)}</div><div>${safe(o.customer.phone)}</div><div class="preserve">${safe(o.customer.address)}</div>
 ${o.customer.gstin?`<div>Customer GSTIN ${safe(o.customer.gstin)}</div>`:''}</div>
 <dl class="details"><div><dt>Invoice number</dt><dd>${safe(inv?.number||'Pending')}</dd></div><div><dt>Order ID</dt><dd>${safe(o.number)}</dd></div><div><dt>Invoice date</dt><dd>${date(inv?.date)}</dd></div><div><dt>Generated</dt><dd>${inv?time(inv.generated_at):'—'}</dd></div>
 ${gst?`<div><dt>Place of supply</dt><dd>${safe(states.find(([code])=>code===o.supply)?.[1]||o.supply)}</dd></div>`:''}</dl></div>
 ${invoiceItems(items,gst,o.supply)}
 <div class="invoice-foot"><div><strong>Amount in words</strong><p>${amountWords(o.total)}</p>${seller.bank||seller.upi?`<strong>Bank / payment details</strong><p class="preserve">${safe(seller.bank)}${seller.upi?'\nUPI '+safe(seller.upi):''}</p>`:''}</div>
 ${summary(o,paid,gst)}</div><div class="signatures"><div><strong>Terms</strong><p class="preserve">${safe(seller.terms||'')}</p><div>Customer signature</div></div><div>For ${safe(seller.name)}<div>Authorised signature</div></div></div></article>
 ${inv&&paidFor(id)!==Number(paid)?`<p class="muted">Invoice records ${money(paid)} received at finalization. Current payments total ${money(paidFor(id))}.</p>`:''}`;
}
function customers(id){
 if(id){
  const c=data.customers.find(c=>c.id===id);
  if(!c)return empty('Customer missing.');
  const rows=data.orders.filter(o=>o.customer_id===id&&(!customerFilter||scopeOf(o)===customerFilter));
  return header(c.name,[c.phone,c.gstin,c.address].filter(Boolean).join(' · '),link('Back','customers'))+`
  <form class="panel filters" data-form="customer-filter">${select('Registration','scope',scopes(),customerFilter,'All registrations')}<div><button class="btn primary">Apply</button></div></form>
  <section class="panel table-panel"><div class="panel-head"><h2>Order history</h2><strong>${money(rows.reduce((n,o)=>n+balance(o),0))} outstanding</strong></div>${orderTable(rows)}</section>`;
 }
 const term=customerSearch.toLowerCase();
 const rows=data.customers.filter(c=>[c.name,c.phone,c.gstin].some(s=>String(s||'').toLowerCase().includes(term)));
 return header('Customers','Find contacts and review their order history.')+
 `<form class="panel filters" data-form="customer-search">${control('Search customers','search',customerSearch,'search','placeholder="Name, phone or GSTIN"')}<div><button class="btn primary">Search</button></div></form>
 <section class="panel table-panel"><div class="panel-head"><h2>Customer directory</h2><span class="count">${rows.length} records</span></div>
 ${rows.length?`<div class="table-wrap"><table><thead><tr><th>Customer</th><th>Phone</th><th>GSTIN</th><th>Orders</th><th class="right">Outstanding</th></tr></thead><tbody>${rows.map(c=>{
  const orders=data.orders.filter(o=>o.customer_id===c.id);
  return `<tr><td><a href="#customers/${c.id}">${safe(c.name)}</a></td><td>${safe(c.phone||'—')}</td><td>${safe(c.gstin||'—')}</td><td>${orders.length}</td><td class="right">${money(orders.reduce((n,o)=>n+balance(o),0))}</td></tr>`;
 }).join('')}</tbody></table></div>`:empty('No matching customers.')}</section>`;
}
function finance(base){
 const isPayments=base==='payments';
 const f=ledgerFilters[base]||{};
 const rows=ledger(data.payments,data.entries,data.orders).filter(e=>
  (!isPayments||e.source==='collection')&&(!f.scope||e.scope===f.scope)&&(!f.mode||e.mode===f.mode)&&(!f.from||e.date>=f.from)&&(!f.to||e.date<=f.to)
 ).sort((a,b)=>b.date.localeCompare(a.date));
 const income=sum(rows.filter(e=>e.direction==='credit'));
 const expense=sum(rows.filter(e=>e.direction==='debit'));
 const fTitle=routes.find(r=>r[0]===base)[1];
 return header(fTitle,isPayments?'Review collections by payment date.':'Track collections, other income and shop expenses.',button('Print / Save PDF','print','secondary','print'))+
 `<form class="panel filters" data-form="ledger-filters" data-id="${base}">
 ${control('From','from',f.from,'date')}${control('To','to',f.to,'date')}${select('Registration','scope',[...scopes(),...(!isPayments?[['common','Common Business']]:[])],f.scope,'Combined')}
 ${select('Mode','mode',['Cash','Online'],f.mode,'Cash and Online')}<div class="actions"><button class="btn primary">Apply filters</button>${button('Reset','reset-ledger')}</div></form>
 ${base==='business'?`<details class="panel form-panel"><summary>Record shop expense or other income</summary><form class="form-grid" data-form="entry">
 ${select('Entry type','direction',[['debit','Debit / Expense'],['credit','Credit / Other Income']],'','Choose entry type','required')}
 ${control('Date','date',today(),'date','required')}${control('Amount','amount','','number','required min="0.01" step="0.01"')}
 ${select('Mode','mode',['Cash','Online'],'','Choose mode','required')}
 ${select('Registration','scope',[...scopes(),['common','Common Business']],'','Choose registration','required')}
 ${control('Description','details','','text','required')}<div><button class="btn primary">Save entry</button></div></form></details>`:''}
 <div class="print-target statement"><section class="print-only"><h1>${safe(fTitle)}</h1><p>${safe(f.scope?profileLabel(f.scope,true):'Combined')} · ${date(f.from)} to ${date(f.to)} · ${safe(f.mode||'Cash and Online')}</p></section>
 <div class="finance-grid">${(isPayments?[['Collections',income],['Cash',sum(rows.filter(e=>e.mode==='Cash'))],['Online',sum(rows.filter(e=>e.mode==='Online'))]]:[['Income received',income],['Shop expenses',expense],['Net cash flow',income-expense]]).map(([name,n])=>`<div class="panel finance-card"><span>${name}</span><strong>${money(n)}</strong></div>`).join('')}</div>
 ${isPayments?'':'<p class="muted">Net cash flow is cash received minus cash paid during the selected dates. Accounting profit also depends on accrued revenue and expenses.</p>'}
 <section class="panel table-panel"><div class="panel-head"><h2>${isPayments?'Collection history':'Date-wise ledger'}</h2><span class="count">${rows.length} records</span></div>
 ${isPayments?paymentTable(rows):ledgerTable(rows)}</section>
 <div class="finance-breakdown">${['Daily totals','Monthly totals'].map((title,i)=>`<section class="panel table-panel"><div class="panel-head"><h2>${title}</h2></div>${ledgerTable(groupLedger(rows,Boolean(i)),true)}</section>`).join('')}</div></div>`;
}
const columns=[['debit','Cash'],['debit','Online'],['credit','Cash'],['credit','Online']];
function groupLedger(rows,monthly){
 const groups=new Map();
 for(const row of rows){
  const key=monthly?row.date.slice(0,7):row.date;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(row);
 }
 return [...groups].map(([k,v])=>({date:monthly?k.slice(5)+'/'+k.slice(0,4):date(k),details:`${v.length} entries`,values:columns.map(([d,m])=>sum(v.filter(e=>e.direction===d&&e.mode===m)))}));
}
function ledgerTable(rows,grouped=false){
 if(!rows.length)return empty('No entries match this statement.');
 return `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Details</th>${columns.map(([d,m])=>`<th class="right">${d==='debit'?'Debit':'Credit'} ${m}</th>`).join('')}</tr></thead><tbody>
 ${rows.map(e=>`<tr><td>${grouped?e.date:date(e.date)}</td><td>${safe(e.details)}${grouped?'':`<small>${safe(e.seller?.gstin?`${e.seller.name} · ${e.seller.gstin}`:profileLabel(e.scope))}</small>`}</td>${(grouped?e.values:columns.map(([d,m])=>d===e.direction&&m===e.mode?e.amount:0)).map(n=>`<td class="right">${Number(n)?money(n):'—'}</td>`).join('')}</tr>`).join('')}
 </tbody></table></div>`;
}
function settings(){
 const fields=[['Legal name','name'],['GSTIN','gstin'],['State','state'],['State code','state_code'],['Phone','phone'],['Email','email'],['UPI ID','upi'],['Invoice prefix','prefix']];
 return header('Settings','Manage your two GST registrations and install the Android app.',downloadButton())+
 `<div class="settings-grid">${data.profiles.map(p=>`<form class="panel form-panel" data-form="profile" data-id="${p.id}">
 <h2>GST Profile ${p.id}</h2><fieldset ${role!=='admin'?'disabled':''}><div class="form-grid">
 ${fields.map(([label,k])=>control(label,k,p[k],k==='email'?'email':'text',['name','gstin','state','state_code','prefix'].includes(k)?'required':'')).join('')}
 ${textarea('Registered address','address',p.address)}${textarea('Bank details','bank',p.bank)}${textarea('Invoice terms','terms',p.terms)}
 <label>Business logo<input type="file" name="logo_file" accept="image/png,image/jpeg,image/webp"></label>
 </div><div class="form-row">${p.logo?`<img src="${attr(p.logo)}" class="settings-logo" alt="Current logo"><label class="checkbox"><input type="checkbox" name="remove_logo"> Remove logo</label>`:''}
 <button class="btn primary">Save profile</button></div></fieldset></form>`).join('')}</div>
 ${role==='admin'&&(demo||data.estimates)?estimates.settings(data):''}
 ${role==='admin'&&!demo?`<section class="panel table-panel"><div class="panel-head"><h2>Audit activity</h2></div>${data.audit.length?`<div class="table-wrap"><table><thead><tr><th>Date / time</th><th>Action</th><th>Record</th><th>Actor</th></tr></thead><tbody>${[...data.audit].reverse().slice(0,100).map(a=>`<tr><td>${date(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(a.at)))} · ${time(a.at)}</td><td>${safe(a.action)}</td><td>${safe(a.record_id)}</td><td>${safe(a.actor)}</td></tr>`).join('')}</tbody></table></div>`:empty('No audit events yet.')}</section>`:''}`;
}
function updateDraft(input){
 if(!draft)return;
 const name=input.name, value=input.value;
 if(name.startsWith('item_')){
  const [,index,key]=name.split('_');
  draft.items[index][key]=value;
  if(key==='price'){
   const field=input.form.elements.namedItem('item_'+index+'_amount');
   field.readOnly=value!=='';
   field.required=value==='';
   if(value==='')field.value=draft.items[index].amount;
  }
 }else if(name.startsWith('customer_')){
  const key=name.slice(9);
  if(key==='id'){
   const c=data.customers.find(c=>c.id===value);
   draft.customer=c?{...c}:{id:'',name:'',phone:'',address:'',gstin:''};
  }else draft.customer[key]=value;
 }else{
  draft[name]=value;
  if(name==='type')draft.profile_id='';
 }
 keepDraft();
 if(['type','profile_id','customer_id'].includes(name))render();
 previewTotals();
}
async function write(action,payload){
 if(demo)throw new Error('This sample workspace is read-only. Open the live workspace to save records.');
 const key=`shopdesk-write:${currentUser.id}:${action}:${payload.id||payload.scope||''}`;
 const pending=localGet(key);
 const serialized=JSON.stringify(payload);
 const id=pending?.payload===serialized?pending.id:crypto.randomUUID();
 localSet(key,{id,payload:serialized});
 if(!navigator.onLine)throw new Error('Offline · changes are pending on this device.');
 const estimateAction=action.startsWith('estimate:');
 const {data:result,error}=await sb.rpc(estimateAction?'estimate_write':'shop_write',{action:estimateAction?action.slice(9):action,request_id:id,payload});
 if(error){
  if(/^[0-9A-Z]{5}$/.test(error.code||'')){localStorage.removeItem(key);error.validation=true;}
  throw error;
 }
 localStorage.removeItem(key);
 try{await load();}catch(e){problem='Saved. Refresh to reload records. '+e.message;}
 return result;
}
function normalizePayload(d){
 const {id,revision,type,profile_id,order_date,delivery_date,pricing,supply,tax_rule,discount_type,discount_value,customer,items}=d;
 return {id,revision,type,profile_id:type==='GST'?profile_id:null,order_date,delivery_date,pricing,supply,tax_rule,discount_type,discount_value,
 customer:{...customer,gstin:customer.gstin.trim().toUpperCase()},items};
}
function asDataURL(file){
 return new Promise((resolve,reject)=>{
  if(file.size>1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))return reject(new Error('Choose a PNG, JPEG or WebP logo up to 1 MB.'));
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result);
  reader.onerror=()=>reject(new Error('Could not read the logo.'));
  reader.readAsDataURL(file);
 });
}
app.addEventListener('input',e=>{
 const f=e.target.form;
 if(e.target.name==='saved_product_search'){showSavedProducts(e.target.value);return;}
 if(f?.dataset.form==='estimate-save'&&e.target.tagName!=='SELECT'){estimates.update(e.target,data,render);return;}
 if(f?.dataset.form==='order'&&e.target.name==='reuse_search'){
  const q=e.target.value.toLowerCase();
  const available=data.customers.filter(c=>c.id===draft.customer.id||[c.name,c.phone,c.gstin].some(v=>String(v||'').toLowerCase().includes(q)));
  f.elements.customer_id.innerHTML=options(available.map(c=>[c.id,c.name+(c.phone?' · '+c.phone:'')]),draft.customer.id,'New customer');
  return;
 }
 if(f?.dataset.form==='order'&&e.target.tagName!=='SELECT')updateDraft(e.target);
});
app.addEventListener('change',e=>{
 const f=e.target.form;
 if(f?.dataset.form==='estimate-save'&&e.target.tagName==='SELECT'){estimates.update(e.target,data,render);return;}
 if(f?.dataset.form==='estimate-enquiry'&&e.target.name==='customer_id'){estimates.fillEnquiryCustomer(f,data);return;}
 if(e.target.form?.dataset.form==='order'&&e.target.tagName==='SELECT')updateDraft(e.target);
});
const print=()=>window.ShopdeskAndroid?window.ShopdeskAndroid.printDocument():window.print();
let invoicePdfUrl;
function clearInvoicePdf(){
 if(invoicePdfUrl){URL.revokeObjectURL(invoicePdfUrl);invoicePdfUrl=undefined;}
}
async function saveInvoicePdf(target,forPrint=false){
 const paper=document.querySelector('.paper');
 const panel=document.querySelector('#invoice-download');
 if(!paper||!panel)return;
 invoiceError('');
 const filename=paper.dataset.filename+'.pdf';
 target.disabled=true;
 panel.hidden=false;
 panel.textContent='Preparing PDF…';
 try{
  const pdf=await invoicePdf(paper);
  if(!panel.isConnected)return;
  if(window.ShopdeskAndroid?.savePdf){
   pdf.getBase64(bytes=>{
    target.disabled=false;
    if(!panel.isConnected)return;
    panel.hidden=true;
    window.ShopdeskAndroid.savePdf(filename,bytes);
   });
   return;
  }
  pdf.getBlob(blob=>{
   target.disabled=false;
   if(!panel.isConnected)return;
   clearInvoicePdf();
   invoicePdfUrl=URL.createObjectURL(blob);
   const embedded=window.self!==window.top;
   panel.innerHTML=`<p>${forPrint?'Open the PDF in a browser tab and use its Print button.':'Your PDF is ready.'}</p>
    <div class="actions">
     <a class="btn primary" href="${attr(invoicePdfUrl)}" download="${attr(filename)}">${icon('download',17)} Download PDF</a>
     <a class="btn secondary" href="${attr(invoicePdfUrl)}" target="_blank" rel="noopener">Open PDF</a>
     ${embedded?`<a class="btn secondary" href="${attr(location.href)}" target="_blank" rel="noopener">Open Shopdesk in browser</a>`:''}
    </div>`;
  });
 }catch(error){
  target.disabled=false;
  panel.hidden=true;
  invoiceError('PDF could not be prepared. '+error.message);
 }
}
function invoiceError(message){
 const element=document.querySelector('#invoice-error');
 if(!element)return;
 element.textContent=message;
 element.hidden=!message;
}
app.addEventListener('click',async e=>{
 const target=e.target.closest('[data-action]');if(!target)return;
 const [action,id]=target.dataset.action.split(':');
 if(action==='save-product'){const item=draft?.items[Number(id)];if(item)await saveProduct(item);return;}
 if(action==='saved-products-open'){
  const dialog=document.querySelector('#saved-product-picker');
  const search=dialog.querySelector('input');
  showSavedProducts(search.value);
  dialog.showModal();
  search.focus();
  return;
 }
 if(action==='saved-products-close'){document.querySelector('#saved-product-picker').close();return;}
 if(action==='saved-product-pick'){reuseSavedProduct(id);return;}
 if(['estimate-add','estimate-charge','estimate-remove','estimate-duplicate','estimate-up','estimate-down'].includes(action)){
  estimates.mutate(action,id,render);return;
 }
 if(action==='menu'){drawer=!drawer;render();return;}
 if(action==='add-item'){draft.items.push(blankItem());keepDraft();render();document.querySelector(`[name="item_${draft.items.length-1}_job"]`)?.focus();return;}
 if(action==='remove-item'){
  if(draft.items.length===1){notify('An order needs at least one item.',true);return;}
  draft.items.splice(Number(id),1);keepDraft();render();return;
 }
 if(action==='reset-filters'){delete filters[route()];navigate(route().split('?')[0]);return;}
 if(action==='reset-ledger'){delete ledgerFilters[route()];render();return;}
 if(action==='print'){
  if(!window.ShopdeskAndroid&&window.self!==window.top){saveInvoicePdf(target,true);return;}
  try{
   const logo=document.querySelector('.paper .seller-logo');
   if(logo&&(!logo.complete||!logo.naturalWidth)&&typeof logo.decode==='function')await logo.decode();
   print();
  }catch(error){
   if(document.querySelector('.paper'))saveInvoicePdf(target,true);
   else notify('Print failed. '+error.message,true);
  }
  return;
 }
 if(action==='invoice-pdf'){saveInvoicePdf(target);return;}
 if(action==='reload'){await refresh();return;}
 if(action==='signout'){await sb.auth.signOut();return;}
 if(action==='finalize'){document.querySelector('#finalize-dialog').showModal();return;}
 if(action==='cancel-finalize'){document.querySelector('#finalize-dialog').close();return;}
 if(action==='confirm-finalize'&&!busy){
  document.querySelector('#finalize-dialog').close();
  invoiceError('');
  const mainButton=document.querySelector('[data-action="finalize:'+id+'"]');
  await submitWrite('invoice',{id,revision:data.orders.find(o=>o.id===id).revision},mainButton);
 }
});
async function submitWrite(action,payload,target){
 if(busy)return;
 busy=true;
 target.disabled=true;
 const previous=target.innerHTML;
 const editing=draft?.edit;
 target.textContent='Saving…';
 if(action==='save_order')editorStatus('Saving to database…');
 try{
  const r=await write(action,payload);
  if(action==='save_order'){
   localStorage.removeItem(draftKey(editing));draft=null;
   navigate('order/'+r.id);
  }else if(action==='estimate:save'){
   estimates.reset();
   navigate('estimate/'+r.id);
  }else if(action==='estimate:enquiry'){
   navigate('estimates/'+payload.scope);
  }else render();
  notify(action==='invoice'?'Finalized invoice '+r.number:'Saved');
 }catch(e){
  notify(e.message,true);
  if(action==='invoice')invoiceError(e.message||'Invoice could not be finalized.');
  if(action==='save_order')editorStatus((e.validation||demo?'Save error · ':'Save pending · ')+e.message);
 }finally{
  busy=false;target.disabled=false;target.innerHTML=previous;
 }
}
app.addEventListener('keydown',e=>{
 if(e.target.name==='saved_product_search'&&e.key==='Enter')e.preventDefault();
});
app.addEventListener('submit',async e=>{
 e.preventDefault();
 const f=e.target;
 const kind=f.dataset.form, id=f.dataset.id, v=formValues(f), submit=e.submitter||f.querySelector('button[type=submit],button:not([type])');
 if(kind==='login'){
  submit.disabled=true;
  try{const {error}=await sb.auth.signInWithPassword({email:loginEmail(v.identifier),password:v.password});if(error)throw error;}
  catch(error){notify(error.message,true);}
  finally{submit.disabled=false;}return;
 }
 if(kind==='estimate-report'){estimates.setReport(v);render();return;}
 if(kind==='estimate-save'){await submitWrite('estimate:save',estimates.getDraft(),submit);return;}
 if(kind==='estimate-enquiry'){
  await submitWrite('estimate:enquiry',{scope:f.dataset.scope,details:v.details,customer:estimates.customerFrom(v,v.customer_id)},submit);return;
 }
 if(kind==='estimate-shop'){
  try{
   const {logo_file,remove_logo,...fields}=v;
   const logo=logo_file?.size?await asDataURL(logo_file):remove_logo?'':data.estimate_shop?.[0]?.logo||'';
   await submitWrite('estimate:shop',{...fields,logo},submit);
  }catch(error){notify(error.message,true);}
  return;
 }
 if(kind==='estimate-catalog'){await submitWrite('estimate:catalog',v,submit);return;}
 if(kind==='filters'){filters[route()]=v;const scope={'profile-1':'1','profile-2':'2','non-gst':'non'}[route().split('?')[0]];if(scope)v.scope=scope;render();return;}
 if(kind==='ledger-filters'){ledgerFilters[id]=v;render();return;}
 if(kind==='customer-filter'){customerFilter=v.scope;render();return;}
 if(kind==='customer-search'){customerSearch=v.search;render();return;}
 if(kind==='order'){await submitWrite('save_order',normalizePayload(draft),submit);return;}
 if(kind==='profile'){
  try{
   const old=data.profiles.find(p=>String(p.id)===id);
   const logo=v.logo_file?.size?await asDataURL(v.logo_file):v.remove_logo?'':old.logo;
   const {logo_file,remove_logo,...fields}=v;
   await submitWrite('profile',{...fields,id:Number(id),logo,gstin:fields.gstin.trim().toUpperCase(),prefix:fields.prefix.trim().toUpperCase()},submit);
  }catch(error){notify(error.message,true);}return;
 }
 if(kind==='status'||kind==='payment'||kind==='entry')await submitWrite(kind,{...v,...(id?{id}:{})},submit);
});
const originalRender=render;
render=function(){originalRender();previewTotals();paintProductSaves();estimates.updateTotals(data);};
window.shopdeskBack=()=>{if(!drawer)return false;drawer=false;render();return true;};
window.addEventListener('hashchange',()=>{clearInvoicePdf();window.scrollTo(0,0);render();});
window.addEventListener('offline',()=>{if(draft)keepDraft();});
if(sb){
 sb.auth.onAuthStateChange((event,session)=>{
  const next=session?.user||null;
  if(next?.id===currentUser?.id&&event!=='INITIAL_SESSION')return;
  currentUser=next;role=null;loadVersion++;draft=null;estimates.reset();
  if(!next){loading=false;problem='';data=seedDemo();render();return;}
  setTimeout(refresh,0);
 });
}
render();
