import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';

test('staff saves a product with no price, reloads and reuses it without changing the order draft',async()=>{
 const db=new PGlite();
 const windows=[];
 try{
  await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as
   $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
  for(const file of ['setup.sql','migrations/saved-products.sql']){
   await db.exec(await readFile(new URL('../'+file,import.meta.url),'utf8'));
  }
  const staff=randomUUID(), outside=randomUUID();
  await db.query('insert into auth.users values($1),($2)',[staff,outside]);
  await db.query("insert into members values($1,'staff')",[staff]);
  const authenticate=async uid=>{
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
   await db.exec('set role authenticated');
  };
  const save=async value=>(await db.query('select save_order_product($1) as result',[JSON.stringify(value)])).rows[0].result;
  await authenticate(outside);
  assert.equal((await db.query('select * from saved_products')).rows.length,0);
  await assert.rejects(save({job:'Unauthorized'}),/membership/);
  await authenticate(staff);
  const bundle=(await build({
   entryPoints:['src/app.js'],bundle:true,format:'iife',write:false,define:{SHOP_CONFIG:JSON.stringify({url:'https://example.test',key:'test'})},
   plugins:[{name:'database-test-transport',setup(builder){
    builder.onResolve({filter:/^@supabase\/supabase-js$/},()=>({path:'test-client',namespace:'test-client'}));
    builder.onLoad({filter:/.*/,namespace:'test-client'},()=>({contents:'export const createClient=()=>window.testClient;'}));
   }}],
  })).outputFiles[0].text;
  let calls=0;
  const client={
   auth:{onAuthStateChange(callback){callback('INITIAL_SESSION',{user:{id:staff,email:'test@example.test'}});}},
   from(table){
    return {select(){return this;},eq(){return this;},order(){return this;},
     async maybeSingle(){return {data:{role:'staff'},error:null};},
     async range(){return table==='saved_products'?{data:(await db.query('select * from saved_products')).rows,error:null}:{data:[],error:null};}};
   },
   async rpc(name,{product}){
    assert.equal(name,'save_order_product');
    calls++;
    return {data:await save(product),error:null};
   },
  };
  async function open(storage={}){
   const dom=new JSDOM('<main id="app"></main><div id="notice"></div>',{url:'https://shopdesk.example/#new',runScripts:'outside-only'});
   const {window}=dom;
   windows.push(window);
   const {document:doc}=window;
   window.testClient=client;
   window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
   window.HTMLDialogElement.prototype.close=function(){this.open=false;};
   Object.entries(storage).forEach(([key,value])=>window.localStorage.setItem(key,value));
   window.eval(bundle);
   await waitFor(()=>doc.querySelector('[name=item_0_job]'));
   return window;
  }
  const set=(win,name,value)=>{
   const field=win.document.querySelector(`[name="${name}"]`);
   field.value=value;
   field.dispatchEvent(new win.Event(field.tagName==='SELECT'?'change':'input',{bubbles:true}));
  };
  const first=await open();
  set(first,'type','Non-GST');
  set(first,'customer_name','Walk-in');
  set(first,'item_0_job','Flex Banner');
  set(first,'item_0_specs','6 × 3 ft');
  set(first,'item_0_unit','pcs');
  const btn=first.document.querySelector('[data-action="save-product:0"]');
  assert.equal(btn.type,'button');
  btn.click();btn.click();
  await waitFor(()=>first.document.querySelector('[data-product-status="0"]').textContent==='Product saved.');
  assert.equal(calls,1);
  assert.equal(first.document.querySelector('[name=customer_name]').value,'Walk-in');
  assert.equal(first.document.querySelector('[name=item_0_price]').value,'');
  assert.equal((await db.query('select count(*)::int total from orders')).rows[0].total,0);
  assert.equal((await save({job:'  FLEX   BANNER ',specs:'6 × 3 ft',unit:'PCS',price:450})).status,'duplicate');
  const next=await open(Object.fromEntries(Object.keys(first.localStorage).map(key=>[key,first.localStorage.getItem(key)])));
  next.document.querySelector('[data-action=saved-products-open]').click();
  set(next,'saved_product_search','banner');
  const match=next.document.querySelector('.saved-product-choice');
  assert.match(match.textContent,/Flex Banner.*6 × 3 ft.*pcs/s);
  match.click();
  assert.equal(next.document.querySelector('[name=item_1_job]').value,'Flex Banner');
  assert.equal(next.document.querySelector('[name=item_1_price]').value,'');
  set(next,'item_1_quantity','2');
  set(next,'item_1_price','450');
  assert.match(next.document.querySelector('#totals').textContent,/₹900\.00/);
  const products=(await db.query('select job,specs,unit,price from saved_products')).rows;
  assert.deepEqual(products,[{job:'Flex Banner',specs:'6 × 3 ft',unit:'pcs',price:null}]);
 }finally{
  for(const window of windows)window.close();
  await db.close();
 }
});

async function waitFor(test) {
 for(let attempt=0;attempt<100;attempt++){
  if(test())return;
  await new Promise(resolve=>setTimeout(resolve,10));
 }
 throw new Error('Expected state was not reached.');
}
