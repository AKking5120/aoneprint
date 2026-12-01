import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ledger } from '../src/core.js';

test('GST registration, sequences, invoices, payments, reports and access',async()=>{
 const db=new PGlite();
 try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
  await db.exec(await readFile(new URL('../setup.sql',import.meta.url),'utf8'));
  const admin=randomUUID(),staff=randomUUID(),outsider=randomUUID();
  const actor=async (id,role='authenticated')=>{
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
   await db.exec(`set role ${role}`);
  };
  for (const id of [admin,staff,outsider]) await db.query('insert into auth.users values($1)',[id]);
  await db.query("insert into members values($1,'admin'),($2,'staff')",[admin,staff]);
  const write=async(action,payload,id=randomUUID())=>(await db.query('select shop_write($1,$2,$3) value',[action,id,JSON.stringify(payload)])).rows[0].value;
  const get=async(table,id,column='id')=>(await db.query(`select * from ${table} where ${column}=$1`,[id])).rows[0];
  const profiles=[
   {id:1,name:'Pune Seller',gstin:'27ABCDE1234F1Z5',address:'Pune',state:'Maharashtra',state_code:'27',phone:'',email:'',bank:'Pune Bank',upi:'',logo:'',prefix:'PN',terms:''},
   {id:2,name:'Surat Seller',gstin:'24ABCDE1234F1Z8',address:'Surat',state:'Gujarat',state_code:'24',phone:'',email:'',bank:'Surat Bank',upi:'',logo:'',prefix:'ST',terms:''},
  ];
  await actor(outsider);
  assert.equal((await db.query('select * from profiles')).rows.length,0);
  await assert.rejects(write('profile',profiles[0]),/membership/);
  await actor('','anon');
  await assert.rejects(db.query('select * from profiles'),/permission denied/);
  await actor(admin);
  for(const p of profiles)await write('profile',p);
  await actor(staff);
  await assert.rejects(write('profile',profiles[1]),/Administrator/);
  const makeOrder=(id,overrides={})=>({
   id:randomUUID(),type:id?'GST':'Non-GST',profile_id:id,customer:{name:'Customer',phone:'9876543210',address:'',gstin:''},
   order_date:'2026-12-01',delivery_date:'',pricing:'exclusive',supply:'27',tax_rule:'standard',discount_type:'fixed',discount_value:10,
   items:[{job:'A4 cards',quantity:2,unit:'pcs',price:100,amount:900,rate:12,hsn:'4821'},{job:'Setup',quantity:1,price:'',amount:10,rate:5}],...overrides
  });
  await assert.rejects(write('save_order',makeOrder(1,{profile_id:null})),/Select a configured GST profile/);
  const a=makeOrder(1),b=makeOrder(2),c=makeOrder(null),r=randomUUID();
  const first=await write('save_order',a,r);
  assert.equal((await write('save_order',a,r)).number,first.number);
  assert.equal(first.number,'SP-G1-2026-001');
  assert.equal((await write('save_order',b)).number,'SP-G2-2026-001');
  assert.equal((await write('save_order',c)).number,'SP-NGST-2026-001');
  assert.equal((await write('save_order',makeOrder(1))).number,'SP-G1-2026-002');
  assert.equal((await write('save_order',makeOrder(2))).number,'SP-G2-2026-002');
  assert.equal((await write('save_order',makeOrder(1,{order_date:'2027-01-02'}))).number,'SP-G1-2027-001');
  const savedA=await get('orders',a.id),savedB=await get('orders',b.id),savedC=await get('orders',c.id);
  assert.equal(savedA.delivery_date,null);
  assert.equal(savedA.status,'New');
  assert.equal(savedA.profile_id,1);
  assert.equal(savedB.profile_id,2);
  assert.equal(savedC.profile_id,null);
  assert.equal(Number(savedC.total),200);
  assert.equal(Number(savedC.igst)+Number(savedC.cgst)+Number(savedC.sgst),0);
  assert.equal(Number(savedA.cgst),11.67);
  assert.equal(Number(savedA.sgst),11.67);
  assert.equal(Number(savedB.igst),23.34);
  const payment={id:a.id,amount:75,date:'2026-12-03',mode:'Cash',reference:'Receipt',notes:'Partial'};
  const paymentToken=randomUUID();
  await write('payment',payment,paymentToken);
  await write('payment',payment,paymentToken);
  await assert.rejects(write('payment',{...payment,amount:500}),/exceeds the balance/);
  const edited={...a,revision:1,pricing:'inclusive',discount_type:'percent',discount_value:10,items:[{...a.items[0],price:150}]};
  const edit=await write('save_order',edited);
  assert.equal(edit.total,270);
  assert.equal(edit.revision,2);
  await assert.rejects(write('save_order',edited),/changed/);
  const orderAfterEdit=await get('orders',a.id);
  assert.equal(Number(orderAfterEdit.taxable),241.07);
  const pay=(await db.query('select * from payments')).rows;
  assert.equal(pay.length,1);
  assert.equal(Number(pay[0].amount),75);
  await assert.rejects(write('invoice',{id:a.id,revision:1}),/changed/);
  const invA=await write('invoice',{id:a.id,revision:2}),invB=await write('invoice',{id:b.id,revision:1});
  assert.match(invA.number,/^PN-1-\d{4}-001$/);
  assert.match(invB.number,/^ST-2-\d{4}-001$/);
  assert.equal((await get('invoices',b.id,'order_id')).snapshot.order.seller.bank,'Surat Bank');
  await assert.rejects(write('save_order',{...edited,revision:2,profile_id:2}),/Finalized invoice/);
  await write('status',{id:a.id,status:'Dispatched'});
  await assert.rejects(write('status',{id:a.id,status:'Cancelled'}),/check constraint/);
  await actor(admin);
  await write('profile',{...profiles[0],name:'Renamed',bank:'New Bank',address:'New address'});
  const snapshot=(await get('invoices',a.id,'order_id')).snapshot;
  assert.equal(snapshot.order.seller.name,'Pune Seller');
  assert.equal(snapshot.order.seller.gstin,profiles[0].gstin);
  assert.equal(snapshot.order.seller.bank,'Pune Bank');
  assert.equal(snapshot.paid,75);
  assert.equal(snapshot.items[0].rate,12);
  await write('payment',{...payment,amount:30,mode:'Online'});
  assert.equal((await get('invoices',a.id,'order_id')).snapshot.paid,75);
  await write('entry',{scope:'common',date:'2026-12-01',direction:'debit',amount:20,mode:'Cash',details:'Supplies'});
  const read=async t=>(await db.query('select * from '+t)).rows;
  const rows=ledger(await read('payments'),await read('entries'),await read('orders'));
  assert.equal(rows.filter(r=>r.scope==='common').length,1);
  assert.equal(rows.filter(r=>r.scope==='1'&&r.source==='collection').length,2);
  assert.ok(rows.filter(r=>r.source==='collection').every(r=>new Date(r.date).toISOString().startsWith('2026-12-03')));
  assert.ok((await read('audit')).some(a=>a.action==='invoice'));
  await assert.rejects(db.query('delete from invoices'),/permission denied/);
  const replacement={...profiles[0],name:'Replacement',gstin:'27ABCDE1234F2Z5'};
  await assert.rejects(write('profile',replacement),/fresh invoice prefix/);
  await write('profile',{...replacement,prefix:'NEW'});
  const newRegistration=makeOrder(1);
  const next=await write('save_order',newRegistration);
  assert.equal(next.number,'SP-G1-2026-003');
  const replacementInvoice=await write('invoice',{id:newRegistration.id,revision:1});
  assert.match(replacementInvoice.number,/^NEW-1-\d{4}-001$/);
  assert.equal((await get('invoices',newRegistration.id,'order_id')).snapshot.order.seller.gstin,replacement.gstin);
  assert.equal((await get('invoices',a.id,'order_id')).snapshot.order.seller.gstin,profiles[0].gstin);
 } finally {await db.close();}
});
