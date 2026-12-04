import { money, today, date } from './core.js';
import { charges, units, estimateTotals } from './estimate-core.js';

const blankLine = () => ({ kind:'item', name:'', description:'', quantity:'1', unit:'pcs', price:'', rate:'' });
const blankCustomer = () => ({ id:'', name:'', phone:'', email:'', address:'', gstin:'' });

export function estimateWorkspace(ui) {
 const {safe,control,select,textarea,button,link,header,empty,states,splitTaxLabel} = ui;
 let draft, draftKey, report={from:'',to:'',scope:'all'};
 const scopeRoute = (scope,action='')=>'estimates/'+scope+(action?'/'+action:'');
 const shop = data => data.estimate_shop?.[0] || {name:'Aone Prints'};
 const sellerFor = (data,scope) => scope==='non'?shop(data):data.profiles.find(p=>String(p.id)===scope);
 const titleFor = (data,scope) => scope==='non'?'Non-GST':scope==='all'?'All Profiles':sellerFor(data,scope)?.name||'GST Profile '+scope;
 const stateName = code => states.find(([id])=>id===code)?.[1]||code;
 const mode = [['exclusive','Tax exclusive'],['inclusive','Tax inclusive']];
 const discountTypes = [['fixed','Fixed ₹'],['percent','Percentage']];
 const roundingTypes = [['none','Exact paise'],['rupee','Nearest rupee']];

 function customerFields(c,gst,prefix='customer_'){
  return control('Customer name',prefix+'name',c.name,'text','required maxlength="200"')+
   control('Mobile number',prefix+'phone',c.phone,'tel','required')+
   control('Email (optional)',prefix+'email',c.email,'email')+
   (gst?control('Customer GSTIN (optional)',prefix+'gstin',c.gstin,'text','maxlength="15"'):'')+
   textarea('Billing address (optional)',prefix+'address',c.address);
 }
 function list(data,scope,owner){
  const all=scope==='all';
  if(all&&!owner)return empty('Owner access required.');
  const includes = r => scope==='all' || String(r.profile_id||'non')===scope;
  const rows=(data.estimates||[]).filter(includes).filter(e=>!all||(
   (!report.from||e.estimate_date>=report.from)&&(!report.to||e.estimate_date<=report.to)&&
   (report.scope==='all'||String(e.profile_id||'non')===report.scope)
  )).sort((a,b)=>b.estimate_date.localeCompare(a.estimate_date)||b.number.localeCompare(a.number,undefined,{numeric:true}));
  const enquiries=(data.estimate_enquiries||[]).filter(includes).sort((a,b)=>b.created_at.localeCompare(a.created_at));
  const actions=all?'':link('New enquiry',scopeRoute(scope,'enquiry'))+link('Create Estimate',scopeRoute(scope,'new'),'primary','plus');
  return header(all?'All Profiles · Estimates':'Estimates',all?'Compare quoted values across registrations.':titleFor(data,scope),actions)+
   (all?`<form class="panel filters" data-form="estimate-report">
    ${control('From','from',report.from,'date')}${control('To','to',report.to,'date')}
    ${select('Profile','scope',[['all','All Profiles'],...['1','2','non'].map(key=>[key,titleFor(data,key)])],report.scope)}
    <button class="btn primary">Apply filters</button></form>`:'')+
   `<section class="panel table-panel"><div class="panel-head"><h2>${rows.length} estimates</h2>${all?`<strong>${money(rows.reduce((sum,e)=>sum+Number(e.totals.grand_total),0))} quoted</strong>`:''}</div>
   ${rows.length?`<div class="table-wrap"><table><thead><tr><th>Estimate</th><th>Profile</th><th>Customer</th><th>Date</th><th>Valid through</th><th class="right">Total</th></tr></thead><tbody>
   ${rows.map(e=>`<tr><td>${link(e.number,'estimate/'+e.id,'ghost')}</td><td>${safe(e.profile_id?e.seller.name:'Non-GST')}</td><td>${safe(e.customer.name)}</td><td>${date(e.estimate_date)}</td><td>${date(e.valid_until)}</td><td class="right">${money(e.totals.grand_total)}</td></tr>`).join('')}
   </tbody></table></div>`:empty('No estimates in this view.')}</section>`+
   (all?'':`<section class="panel table-panel"><div class="panel-head"><h2>Enquiries</h2></div>${enquiries.length?
   `<div class="table-wrap"><table><thead><tr><th>Customer</th><th>Details</th><th>Date</th><th></th></tr></thead><tbody>
   ${enquiries.map(e=>`<tr><td>${safe(e.customer.name)}</td><td>${safe(e.details)}</td><td>${date(e.created_at)}</td><td>${link('Create Estimate',scopeRoute(scope,'new')+'?enquiry='+e.id)}</td></tr>`).join('')}</tbody></table></div>`:empty('No enquiries in this profile.')}</section>`);
 }
 function enquiryForm(data,scope){
  return header('New enquiry',titleFor(data,scope),link('Back',scopeRoute(scope)))+
   `<form class="panel form-panel" data-form="estimate-enquiry" data-scope="${scope}">
   <div class="form-grid">${select('Existing customer','customer_id',data.customers.map(c=>[c.id,c.name+(c.phone?' · '+c.phone:'')]),'','Enter customer manually')}
   ${customerFields(blankCustomer(),scope!=='non')}${textarea('Enquiry details','details')}</div>
   <div class="form-row"><button class="btn primary">Save enquiry</button></div></form>`;
 }
 function editor(data,scope,enquiryId){
  const requested=scope+':'+(enquiryId||'');
  if(draftKey!==requested){
   const enquiry=data.estimate_enquiries?.find(e=>e.id===enquiryId&&String(e.profile_id||'non')===scope);
   const end=new Date(today()+'T00:00:00Z');
   end.setUTCDate(end.getUTCDate()+7);
   draft={scope,enquiry_id:enquiry?.id||'',customer:enquiry?{...enquiry.customer,id:enquiry.customer_id}:blankCustomer(),
    estimate_date:today(),valid_until:end.toISOString().slice(0,10),terms:'',supply:'',pricing:'exclusive',
    discount_type:'fixed',discount_value:'',rounding:'none',lines:[blankLine()]};
   draftKey=requested;
  }
  const gst=scope!=='non';
  const seller=sellerFor(data,scope);
  const enquiry=data.estimate_enquiries?.find(e=>e.id===draft.enquiry_id);
  return header('Create Estimate',titleFor(data,scope),link('Back',scopeRoute(scope)))+
   `<form class="editor estimate-editor" data-form="estimate-save"><div class="editor-main">
   <section class="panel form-panel"><h2>Estimate details</h2><div class="seller-confirm"><strong>${safe(seller?.name)}</strong><span>${gst?safe(seller?.gstin||'GSTIN pending'):'Non-GST'}</span></div>
   ${enquiry?`<p class="enquiry-reference">Enquiry: ${safe(enquiry.details)}</p>`:''}
   <div class="form-grid">
   ${control('Estimate date','estimate_date',draft.estimate_date,'date','required')}
   ${control('Valid until','valid_until',draft.valid_until,'date','required')}
   ${gst?select('Place of supply','supply',states,draft.supply,'Select state','required')+select('Pricing','pricing',mode,draft.pricing):''}
   ${textarea('Terms (optional)','terms',draft.terms)}</div></section>
   <section class="panel form-panel"><h2>Customer</h2><div class="form-grid">
   ${select('Existing customer','customer_id',data.customers.map(c=>[c.id,c.name+(c.phone?' · '+c.phone:'')]),draft.customer.id,'Enter customer manually',enquiry?'disabled':'')}
   ${customerFields(draft.customer,gst)}</div></section>
   <section class="panel form-panel"><div class="panel-head"><h2>Items and charges</h2><div class="actions">${button('Add item','estimate-add','secondary','plus')}${button('Add charge','estimate-charge','secondary','plus')}</div></div>
   ${draft.lines.map((line,i)=>entryRow(data,line,i,gst)).join('')}</section></div>
   <aside><section class="panel form-panel totals sticky"><h2>Estimate total</h2><div class="form-grid">
   ${select('Discount type','discount_type',discountTypes,draft.discount_type)}${control('Discount','discount_value',draft.discount_value,'number','min="0" step="0.01"')}
   ${select('Rounding','rounding',roundingTypes,draft.rounding)}</div>
   <div id="estimate-totals"></div><button class="btn primary full">Save estimate</button></section></aside></form>`;
 }
 function entryRow(data,line,i,gst){
  const k=field=>'line_'+i+'_'+field;
  const charge=line.kind==='charge';
  const action=(label,key)=>button(label,'estimate-'+key+':'+i,'ghost');
  return `<article class="product estimate-line"><div class="product-head"><strong>${charge?'Charge':'Item'} ${i+1}</strong><div class="actions">
   ${i>0?action('Move up','up'):''}${i<draft.lines.length-1?action('Move down','down'):''}${action('Duplicate','duplicate')}${action('Remove','remove')}</div></div>
   <div class="form-grid">
   ${charge?select('Charge',k('name'),charges,line.name,'Select charge','required'):control('Item name',k('name'),line.name,'text','required maxlength="200"')}
   ${!charge&&data.estimate_catalog?.length?select('Catalog item',k('catalog'),data.estimate_catalog.map(c=>[c.id,c.name]),'','Choose catalog item'):''}
   ${control('Description',k('description'),line.description,'text','maxlength="4000"')}
   ${charge?'':control('Quantity',k('quantity'),line.quantity,'number','required min="0.001" step="0.001"')+select('Unit',k('unit'),units,line.unit)}
   ${control(charge?'Amount (₹)':'Rate (₹)',k('price'),line.price,'number','required min="0" step="0.01"')}
   ${gst?control('GST rate (%)',k('rate'),line.rate,'number','required min="0" max="100" step="0.01"'):''}
   </div><p class="estimate-line-total muted" data-line-total="${i}"></p></article>`;
 }
 function totalRows(t,gst,supply){
  return [['Subtotal',t.subtotal],['Discount',-t.discount],...(gst?[
   ['Taxable value',t.taxable],['CGST',t.cgst],[splitTaxLabel(supply),t.sgst],['IGST',t.igst]]:[]),
   ['Rounding adjustment',t.rounding_adjustment],['Grand total',t.grand_total]];
 }
 const summary = (t,gst,supply) => `<dl class="summary">${totalRows(t,gst,supply).map(([k,v])=>`<div class="${k==='Grand total'?'strong':''}"><dt>${k}</dt><dd>${money(v)}</dd></div>`).join('')}</dl>`;
 function updateTotals(data){
  const el=document.querySelector('#estimate-totals');
  if(!el||!draft)return;
  const t=estimateTotals(draft,sellerFor(data,draft.scope));
  el.innerHTML=summary(t,draft.scope!=='non',draft.supply);
  t.items.forEach((item,i)=>{document.querySelector(`[data-line-total="${i}"]`).textContent='Line subtotal '+money(item.amount);});
 }
 function detail(data,id){
  const e=data.estimates?.find(row=>row.id===id);
  if(!e)return empty('Estimate missing.');
  const gst=Boolean(e.profile_id);
  const customer=e.customer;
  const seller=e.seller;
  const mobile=/^\d{8,15}$/.test(customer.phone)?customer.phone:'';
  const items=e.lines.map(row=>row.name+' × '+row.quantity+' '+row.unit+' — '+money(row.amount)).join('\n');
  const message=`Hello ${customer.name}, here is estimate ${e.number} from ${seller.name}.\n${items}\nEstimated total: ${money(e.totals.grand_total)}\nValid until: ${date(e.valid_until)}`;
  const wa=mobile?`<a class="btn whatsapp secondary" ${window.ShopdeskAndroid?'':'target="_blank" rel="noopener noreferrer"'} href="https://wa.me/${mobile}?text=${encodeURIComponent(message)}">WhatsApp</a>`:'';
  return header('Estimate',e.number,link('Back',scopeRoute(String(e.profile_id||'non')))+wa+button('Print','print','secondary','print')+button('Save PDF','invoice-pdf','primary','download'))+
   `<p id="invoice-error" class="form-error" hidden role="alert"></p><section id="invoice-download" class="panel form-panel" hidden aria-live="polite"></section>
   <article class="paper print-target" data-filename="${safe(e.number)}">
   <div class="invoice-head"><div><h2>${safe(seller.name)}</h2><div class="preserve">${safe(seller.address)}</div>
   ${gst?`<div>GSTIN ${safe(seller.gstin)}</div><div>${safe(seller.state)}</div>`:''}<div>${safe([seller.phone,seller.email].filter(Boolean).join(' · '))}</div></div>
   ${seller.logo?`<img class="seller-logo" src="${safe(seller.logo)}" alt="Business logo">`:''}</div>
   <h1 class="invoice-title">${gst?'GST ESTIMATE':'NON-GST ESTIMATE'}</h1>
   <div class="bill-grid"><div><strong>Prepared for</strong><div>${safe(customer.name)}</div><div>${safe(customer.phone)}</div><div>${safe(customer.email)}</div><div class="preserve">${safe(customer.address)}</div>
   ${gst&&customer.gstin?`<div>Customer GSTIN ${safe(customer.gstin)}</div>`:''}</div>
   <dl class="details"><div><dt>Estimate number</dt><dd>${safe(e.number)}</dd></div><div><dt>Date</dt><dd>${date(e.estimate_date)}</dd></div><div><dt>Valid until</dt><dd>${date(e.valid_until)}</dd></div>
   ${gst?`<div><dt>Place of supply</dt><dd>${safe(stateName(e.supply))}</dd></div><div><dt>Prices</dt><dd>${e.pricing==='inclusive'?'Tax inclusive':'Tax exclusive'}</dd></div>`:''}</dl></div>
   <div class="table-wrap invoice-items"><table><thead><tr><th>Item / Description</th><th>Quantity</th><th>Rate</th><th>Subtotal</th>${gst?'<th>GST %</th><th>GST amount</th>':''}<th>Total</th></tr></thead>
   <tbody>${e.lines.map(row=>`<tr><td>${safe(row.name)}<small>${safe(row.description)}</small></td><td>${safe(row.quantity)} ${safe(row.unit)}</td><td>${money(row.price)}</td><td>${money(row.amount)}</td>${gst?`<td>${safe(row.rate)}%</td><td>${money(Number(row.cgst)+Number(row.sgst)+Number(row.igst))}</td>`:''}<td>${money(row.total)}</td></tr>`).join('')}</tbody></table></div>
   <div class="invoice-foot"><div><strong>Validity</strong><p>Valid through ${date(e.valid_until)}.</p></div>${summary(e.totals,gst,e.supply)}</div>
   <div class="signatures"><div><strong>Terms</strong><p class="preserve">${safe(e.terms)}</p><p>Estimate only</p></div></div>
   </article>`;
 }
 function settings(data){
  const s=shop(data);
  const catalog=data.estimate_catalog||[];
  return `<div class="settings-grid"><form class="panel form-panel" data-form="estimate-shop"><h2>Non-GST business details</h2><div class="form-grid">
  ${control('Shop name','name',s.name,'text','required')}${control('Phone','phone',s.phone,'tel')}${control('Email','email',s.email,'email')}${textarea('Business address','address',s.address)}
  <label>Business logo<input type="file" name="logo_file" accept="image/png,image/jpeg,image/webp"></label>
  ${s.logo?`<label class="checkbox"><input type="checkbox" name="remove_logo"> Remove logo</label>`:''}</div>
  <div class="form-row"><button class="btn primary">Save business details</button></div></form>
  <form class="panel form-panel" data-form="estimate-catalog"><h2>Estimate catalog</h2><div class="form-grid">
  ${control('Item name','name','','text','required maxlength="200"')}${control('Description','description')}${select('Unit','unit',units,'pcs')}
  ${control('Default rate (₹)','price','','number','required min="0" step="0.01"')}${control('Default GST rate (%)','rate','','number','min="0" max="100" step="0.01"')}</div>
  <div class="form-row"><button class="btn primary">Add catalog item</button></div>
  ${catalog.length?`<ul>${catalog.map(c=>`<li>${safe(c.name)} · ${money(c.price)} per ${safe(c.unit)}</li>`).join('')}</ul>`:''}</form></div>`;
 }
 function customerFrom(values,id=''){
  return {id,name:values.customer_name,phone:values.customer_phone,email:values.customer_email,address:values.customer_address,gstin:values.customer_gstin};
 }
 function fillEnquiryCustomer(form,data){
  const customer=data.customers.find(c=>c.id===form.elements.customer_id.value)||blankCustomer();
  for(const key of ['name','phone','email','address','gstin']){
   const field=form.elements.namedItem('customer_'+key);
   if(field)field.value=customer[key]||'';
  }
 }
 function update(field,data,rerender){
  const {name,value}=field;
  if(name==='customer_id'){
   draft.customer={...(data.customers.find(c=>c.id===value)||blankCustomer())};
   rerender();
  }else if(name.startsWith('customer_'))draft.customer[name.slice(9)]=value;
  else if(name.startsWith('line_')){
   const [,index,key]=name.split('_');
   if(key==='catalog'){
    const item=data.estimate_catalog.find(c=>c.id===value);
    if(item){const {name,description,unit,price,rate}=item;Object.assign(draft.lines[index],{name,description,unit,price,rate});rerender();}
   }else draft.lines[index][key]=value;
  }else draft[name]=value;
  updateTotals(data);
 }
 function mutate(action,index,rerender){
  const rows=draft.lines;
  const p=Number(index);
  if(action==='estimate-add')rows.push(blankLine());
  else if(action==='estimate-charge')rows.push({...blankLine(),kind:'charge',unit:'jobs'});
  else if(action==='estimate-remove'&&rows.length>1)rows.splice(p,1);
  else if(action==='estimate-duplicate')rows.splice(p+1,0,{...rows[p]});
  else if(action==='estimate-up'&&p>0)[rows[p-1],rows[p]]=[rows[p],rows[p-1]];
  else if(action==='estimate-down'&&p<rows.length-1)[rows[p+1],rows[p]]=[rows[p],rows[p+1]];
  rerender();
  if(action==='estimate-add'||action==='estimate-charge')document.querySelector(`[name="line_${rows.length-1}_name"]`)?.focus();
 }
 return {list,enquiryForm,editor,detail,settings,update,updateTotals,mutate,customerFrom,fillEnquiryCustomer,
  getDraft:()=>draft,reset:()=>{draft=undefined;draftKey=undefined;},setReport:values=>{report=values;}};
}
