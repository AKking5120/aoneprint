import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import { loginEmail } from '../src/core.js';

test('login IDs resolve to a Supabase email while regular email still works',()=>{
 assert.equal(loginEmail(' AOnePrint '),'aoneprint@accounts.shopdesk.example');
 assert.equal(loginEmail('staff@example.com'),'staff@example.com');
 assert.throws(()=>loginEmail('bad login'),/valid Shopdesk login ID/);
});

test('order pipeline links, explicit GST selection, product focus and draft restore',async()=>{
 const result=await build({entryPoints:['src/app.js'],bundle:true,format:'iife',write:false,define:{SHOP_CONFIG:'{}'}});
 const dom=new JSDOM('<main id="app"></main><div id="notice"></div>',{
  url:'https://shopdesk.example/?demo=1#dashboard',runScripts:'outside-only',
 });
 const {window}=dom;
 window.scrollTo=()=>{};
 const doc=window.document;
 const go=route=>{
  window.history.pushState({},'',route);
  window.dispatchEvent(new window.HashChangeEvent('hashchange'));
 };
 const set=(name,value,type='input')=>{
  const field=doc.querySelector(`[name="${name}"]`);
  assert.ok(field,name);
  field.value=value;
  field.dispatchEvent(new window.Event(type,{bubbles:true}));
 };
 const contents=selector=>doc.querySelector(selector)?.textContent;
 try{
  window.eval(result.outputFiles[0].text);
  assert.equal(contents('h1'),'Order Dashboard');
  for(const scope of ['1','2','non']){
   go('#estimates/'+scope+'/new');
   assert.equal(contents('h1'),'Create Estimate');
   assert.equal(Boolean(doc.querySelector('[name=supply]')),scope!=='non');
  }
  set('line_0_catalog','demo-banner','change');
  assert.equal(doc.querySelector('[name=line_0_name]').value,'Flex Banner');
  set('line_0_quantity','2');
  assert.match(contents('#estimate-totals'),/₹900\.00/);
  doc.querySelector('[data-action="estimate-duplicate:0"]').click();
  assert.equal(doc.querySelectorAll('.estimate-line').length,2);
  doc.querySelector('[data-action="estimate-up:1"]').click();
  doc.querySelector('[data-action="estimate-remove:1"]').click();
  doc.querySelector('[data-action="estimate-charge"]').click();
  set('line_1_name','Packing','change');
  set('line_1_price','50');
  assert.match(contents('#estimate-totals'),/₹950\.00/);
  go('#estimates/all');
  assert.match(contents('h1'),/All Profiles/);
  go('#estimate/demo-estimate-non');
  assert.match(contents('.invoice-title'),/NON-GST ESTIMATE/);
  assert.match(contents('.paper'),/Flex Banner.*₹900\.00/s);
  go('#dashboard');
  const newJobs=doc.querySelector('.status-grid a').hash;
  go(newJobs);
  assert.equal(doc.querySelector('[name=status]').value,'New');
  assert.match(contents('.table-panel .count'),/2 records/);
  go('#new');
  assert.equal(doc.querySelector('[name=customer_name]').value,'');
  assert.equal(doc.querySelector('[name=item_0_job]').value,'');
  set('type','GST','change');
  assert.equal(doc.querySelector('[name=profile_id]').value,'');
  set('profile_id','2','change');
  assert.match(contents('.seller-confirm'),/Shubham Paper Works.*24ABCDE1234F1Z8/);
  set('supply','24','change');
  set('customer_name','Test Customer');
  set('item_0_job','Print');
  set('item_0_quantity','2');
  set('item_0_price','100');
  set('item_0_rate','5');
  assert.match(contents('#totals'),/₹210\.00/);
  doc.querySelector('[data-action=add-item]').click();
  assert.equal(doc.activeElement.name,'item_1_job');
  set('item_1_job','Delivery');
  set('item_1_quantity','1');
  set('item_1_amount','50');
  set('item_1_rate','0');
  assert.match(contents('#totals'),/₹260\.00/);
  go('#orders');
  go('#new');
  assert.equal(doc.querySelector('[name=item_1_amount]').value,'50');
  set('type','Non-GST','change');
  assert.equal(doc.querySelector('[name=profile_id]'),null);
  assert.match(contents('#totals'),/₹250\.00/);
  assert.doesNotMatch(contents('#totals'),/CGST|IGST|SGST/);
  go('#business');
  assert.match(contents('.statement'),/Date-wise ledger.*Shop supplies/s);
  assert.ok(doc.querySelector('[data-action=print]'));
  go('#order/demo-0');
  assert.match(contents('h1'),/SP-G1-/);
  go('#invoice/demo-0');
  assert.match(contents('.invoice-title'),/TAX INVOICE.*DRAFT/);
  assert.match(doc.querySelector('.paper .seller-logo').src,/^data:image\/png;base64,/);
  const printButton=doc.querySelector('[data-action=print]');
  assert.ok(printButton);
  let printCalls=0;
  window.print=()=>{printCalls++;};
  printButton.click();
  assert.equal(printCalls,1);
  window.ShopdeskAndroid={printDocument:()=>{printCalls++;}};
  printButton.click();
  assert.equal(printCalls,2);
  const finalizer=doc.querySelector('[data-action="finalize:demo-0"]');
  assert.ok(finalizer);
  if (!doc.querySelector('dialog').showModal) doc.querySelector('dialog').showModal=function(){this.open=true;};
  finalizer.click();
  assert.equal(doc.querySelector('dialog').open,true);
  const output=await new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>reject(new Error('PDF generation timed out')),7000);
   window.ShopdeskAndroid.savePdf=(name,data)=>{
    clearTimeout(timeout);
    resolve({name,data});
   };
   doc.querySelector('[data-action=invoice-pdf]').click();
  });
  assert.match(output.name,/SP-G1-.*-draft\.pdf$/);
  const pdfBytes=Buffer.from(output.data,'base64');
  assert.match(pdfBytes.toString('ascii',0,8),/^%PDF-/);
  assert.match(pdfBytes.toString('latin1'),/\/Subtype \/Image/);
  delete window.ShopdeskAndroid;
  let browserBlob;
  window.URL.createObjectURL=blob=>{browserBlob=blob;return 'blob:https://shopdesk.example/invoice-test';};
  window.URL.revokeObjectURL=()=>{};
  doc.querySelector('[data-action=invoice-pdf]').click();
  await new Promise((resolve,reject)=>{
   const panel=doc.querySelector('#invoice-download');
   const timer=setTimeout(()=>{observer.disconnect();reject(new Error(panel.textContent));},6000);
   const observer=new window.MutationObserver(()=>{
    if(!panel.querySelector('a[download]'))return;
    clearTimeout(timer);observer.disconnect();resolve();
   });
   observer.observe(panel,{childList:true,subtree:true});
  });
  assert.equal(browserBlob.type,'application/pdf');
  assert.match(doc.querySelector('#invoice-download a[download]').download,/-draft\.pdf$/);
  assert.equal(doc.querySelector('#invoice-download a[target="_blank"]').textContent,'Open PDF');
  dom.reconfigure({windowTop:{}});
  doc.querySelector('[data-action=print]').click();
  await new Promise((resolve,reject)=>{
   const panel=doc.querySelector('#invoice-download');
   const timer=setTimeout(()=>{observer.disconnect();reject(new Error(panel.textContent));},6000);
   const observer=new window.MutationObserver(()=>{
    if(!panel.querySelector('a[download]'))return;
    clearTimeout(timer);observer.disconnect();resolve();
   });
   observer.observe(panel,{childList:true,subtree:true});
  });
  assert.match(contents('#invoice-download'),/Open the PDF in a browser tab/);
  assert.match(contents('#invoice-download'),/Open Shopdesk in browser/);
  if (!doc.querySelector('dialog').close) doc.querySelector('dialog').close=function(){this.open=false;};
  doc.querySelector('[data-action="confirm-finalize:demo-0"]').click();
  await Promise.resolve();
  assert.equal(doc.querySelector('#invoice-error').hidden,false);
  assert.match(contents('#invoice-error'),/read-only/);
  assert.match(contents('.paper'),/27ABCDE1234F1Z5.*00001234/s);
  assert.doesNotMatch(contents('.paper'),/24ABCDE1234F1Z8/);
 }finally{window.close();}
});
