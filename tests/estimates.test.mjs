import assert from 'node:assert/strict';
import test from 'node:test';
import { estimateTotals } from '../src/estimate-core.js';

const banner = {kind:'item',name:'Flex Banner',description:'6 × 3 ft, eyelets included',quantity:2,unit:'pcs',price:450,rate:18};
const seller = {id:1,state_code:'27'};
const draft = {scope:'1',supply:'27',pricing:'exclusive',discount_type:'fixed',discount_value:0,rounding:'none',lines:[banner]};

test('Flex Banner line is ₹900 before discounts, taxes or rounding', () => {
  const totals = estimateTotals(draft,seller);
  assert.equal(totals.items[0].amount,900);
  assert.equal(totals.cgst,81);
  assert.equal(totals.sgst,81);
  assert.equal(totals.grand_total,1062);
  assert.equal(estimateTotals({...draft,supply:'24'},seller).igst,162);
  assert.equal(estimateTotals({...draft,scope:'non'}).grand_total,900);
});

test('estimate migration creates numbered estimates with role checks, linked enquiries and validated totals',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const {readFile}=await import('node:fs/promises');
 const {randomUUID}=await import('node:crypto');
 const db=new PGlite();
 try{
  await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
  for(const path of ['../setup.sql','../migrations/manual-estimates.sql'])await db.exec(await readFile(new URL(path,import.meta.url),'utf8'));
  const owner=randomUUID(), staff=randomUUID(), other=randomUUID();
  for(const id of [owner,staff,other])await db.query('insert into auth.users values($1)',[id]);
  await db.query("insert into members values($1,'admin'),($2,'staff')",[owner,staff]);
  await db.exec(`update profiles set address='Main Street',state='Maharashtra',state_code='27',gstin='27ABCDE1234F1Z5' where id=1;
   update profiles set address='Market Street',state='Gujarat',state_code='24',gstin='24ABCDE1234F1Z8' where id=2;`);
  const actor=async id=>{
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
   await db.exec('set role authenticated');
  };
  const rpc=async (action,payload,request=randomUUID())=>
   (await db.query('select estimate_write($1,$2,$3) value',[action,request,JSON.stringify(payload)])).rows[0].value;
  const customer={name:'Walk-in customer',phone:'9876500000',email:'customer@example.test',address:''};
  const base={...draft,customer,estimate_date:'2026-12-04',valid_until:'2026-12-11'};
  await actor(other);
  assert.equal((await db.query('select * from estimates')).rows.length,0);
  await assert.rejects(rpc('save',base),/membership/);
  await actor(owner);
  await rpc('shop',{name:'Aone Prints',address:'Market Road'});
  const savedCatalog=await rpc('catalog',banner);
  await actor(staff);
  assert.ok(savedCatalog.id);
  await assert.rejects(rpc('catalog',banner),/Owner access/);
  await assert.rejects(rpc('shop',{name:'Another shop'}),/Owner access/);
  await assert.rejects(db.query("update estimate_shop set name='Other Shop'"),/permission denied/);
  const enquiry=await rpc('enquiry',{scope:'1',customer,details:'Quote for a banner'});
  const token=randomUUID();
  const gst1=await rpc('save',{...base,enquiry_id:enquiry.id},token);
  assert.deepEqual(await rpc('save',{...base,enquiry_id:enquiry.id},token),gst1);
  assert.match(gst1.number,/EST-G1-2026-001/);
  const gst2=await rpc('save',{...base,scope:'2'});
  assert.match(gst2.number,/EST-G2-2026-001/);
  const non=await rpc('save',{...base,scope:'non'});
  assert.match(non.number,/EST-NGST-2026-001/);
  const get=async row=>(await db.query('select * from estimates where id=$1',[row.id])).rows[0];
  const a=await get(gst1),b=await get(gst2),c=await get(non);
  assert.equal(a.enquiry_id,enquiry.id);
  assert.equal(a.lines[0].amount,900);
  assert.equal(a.totals.cgst,81);
  assert.equal(a.totals.sgst,81);
  assert.equal(b.totals.igst,162);
  assert.equal(c.totals.grand_total,900);
  assert.equal(c.lines[0].rate,0);
  assert.equal(c.customer_id,a.customer_id);
  assert.equal(c.seller.name,'Aone Prints');
  assert.equal(c.customer.email,'customer@example.test');
  assert.equal(Object.hasOwn(c.seller,'gstin'),false);
  assert.equal((await db.query('select * from estimate_owner_report')).rows.length,0);
  await actor(owner);
  assert.equal((await db.query('select * from estimate_owner_report')).rows.length,3);
  await actor(staff);
  await assert.rejects(rpc('save',{...base,scope:'2',enquiry_id:enquiry.id}),/match/);
  await assert.rejects(rpc('save',{...base,valid_until:'2026-12-01'}),/validity date/);
  const discounted=await get(await rpc('save',{...base,scope:'2',supply:'24',pricing:'inclusive',
   discount_type:'percent',discount_value:5,rounding:'rupee',lines:[
    banner,{kind:'charge',name:'Packing',price:30.25,rate:5}
   ]}));
  const preview=estimateTotals({scope:'2',supply:'24',pricing:'inclusive',discount_type:'percent',discount_value:5,rounding:'rupee',
   lines:[banner,{kind:'charge',name:'Packing',price:30.25,rate:5}]},{id:2,state_code:'24'});
  for(const key of ['subtotal','discount','taxable','cgst','sgst','igst','rounding_adjustment','grand_total']){
   assert.equal(discounted.totals[key],preview[key],key);
  }
 }finally{await db.close();}
});
