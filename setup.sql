begin;
create schema shop_private;
revoke all on schema shop_private from public;
create table public.members (user_id uuid primary key references auth.users on delete cascade, role text not null check(role in ('admin','staff')));
create table public.profiles (
 id smallint primary key check(id in (1,2)), name text not null, gstin text not null default '',
 address text not null default '', state text not null default '', state_code text not null default '',
 phone text not null default '', email text not null default '', bank text not null default '',
 upi text not null default '', logo text not null default '', prefix text not null check(prefix ~ '^[A-Z0-9-]{1,5}$'),
 terms text not null default ''
);
insert into public.profiles(id,name,prefix) values(1,'GST Profile 1','G1'),(2,'GST Profile 2','G2');
create table public.customers(
 id uuid primary key default gen_random_uuid(), name text not null, phone text unique,
 address text not null default '', gstin text not null default ''
);
create table public.orders(
 id uuid primary key, number text not null unique, profile_id smallint references public.profiles,
 customer_id uuid not null references public.customers, customer jsonb not null,
 order_date date not null, delivery_date date, status text not null check(status in
 ('New','Pending','Under Designing','Under Correction','Under Printing','Under Binding','Ready for Dispatch','Dispatched')),
 pricing text not null check(pricing in ('inclusive','exclusive')),
 supply text not null, tax_rule text not null check(tax_rule in ('standard','igst')),
 discount_type text not null check(discount_type in ('fixed','percent')), discount_value numeric(16,2) not null,
 subtotal numeric(16,2) not null default 0, discount numeric(16,2) not null default 0,
 taxable numeric(16,2) not null default 0, cgst numeric(16,2) not null default 0, sgst numeric(16,2) not null default 0,
 igst numeric(16,2) not null default 0, total numeric(16,2) not null default 0,
 revision int not null default 1, seller jsonb not null default '{}'
);
create table public.items(
 order_id uuid references public.orders, position int, job text not null, specs text not null,
 quantity numeric(14,3) not null check(quantity>0), unit text not null, hsn text not null,
 price numeric(16,2) check(price>=0), amount numeric(16,2) not null check(amount>=0),
 rate numeric(5,2) not null check(rate between 0 and 100), discount numeric(16,2) not null default 0,
 taxable numeric(16,2) not null default 0, cgst numeric(16,2) not null default 0, sgst numeric(16,2) not null default 0,
 igst numeric(16,2) not null default 0, total numeric(16,2) not null default 0, primary key(order_id,position)
);
create table public.payments(
 id uuid primary key, order_id uuid not null references public.orders, date date not null,
 amount numeric(16,2) not null check(amount>0), mode text not null check(mode in ('Cash','Online')),
 reference text not null default '', notes text not null default '', created_at timestamptz not null default now()
);
create table public.entries(
 id uuid primary key, scope text not null check(scope in ('1','2','non','common')), date date not null,
 direction text not null check(direction in ('debit','credit')), amount numeric(16,2) not null check(amount>0),
 mode text not null check(mode in ('Cash','Online')), details text not null check(btrim(details)<>'')
);
create table public.invoices(
 order_id uuid primary key references public.orders, number text unique not null, profile_id smallint references public.profiles,
 date date not null, generated_at timestamptz not null default now(), snapshot jsonb not null,
 created_by uuid not null
);
create table public.audit(
 id bigint generated always as identity primary key, actor uuid, action text not null,
 record_id text not null, at timestamptz not null default now(), details jsonb not null default '{}'
);
create table shop_private.counters (kind text, lane text, period int, serial bigint not null, primary key(kind,lane,period));
create table shop_private.requests (id uuid primary key, actor uuid not null, action text not null, payload jsonb not null, response jsonb not null);
create index orders_customer on public.orders(customer_id);
create index orders_profile_date on public.orders(profile_id,order_date);
create index payments_order on public.payments(order_id);
create index payments_date on public.payments(date);
create index entries_date on public.entries(date);

create function shop_private.member_role() returns text language sql stable security definer set search_path='' as $$
 select role from public.members where user_id=auth.uid()
$$;
grant usage on schema shop_private to authenticated;
revoke execute on function shop_private.member_role() from public;
grant execute on function shop_private.member_role() to authenticated;
do $$
declare t text;
begin
 foreach t in array array['members','profiles','customers','orders','items','payments','entries','invoices','audit'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon, authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  if t='members' then
   execute 'create policy own_membership on public.members for select to authenticated using (user_id=(select auth.uid()))';
  elsif t='audit' then
   execute 'create policy admin_audit on public.audit for select to authenticated using ((select shop_private.member_role())=''admin'')';
  else
   execute format('create policy member_read on public.%I for select to authenticated using ((select shop_private.member_role()) is not null)',t);
  end if;
 end loop;
end $$;

create function shop_private.next_serial(k text,l text,p int) returns text language plpgsql set search_path='' as $$
declare n text;
begin
 insert into shop_private.counters values(k,l,p,1)
 on conflict(kind,lane,period) do update set serial=counters.serial+1 returning serial::text into n;
 return lpad(n,greatest(3,length(n)),'0');
end $$;
revoke execute on function shop_private.next_serial(text,text,int) from public;

create function shop_private.save_order(p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare o public.orders; old public.orders; seller public.profiles; client jsonb; customer_id_value uuid;
 line jsonb; item public.items; n int:=0; y int; lane text; interstate boolean; collected numeric;
begin
 o.id:=(p->>'id')::uuid;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(o.id::text,1));
 select * into old from public.orders where id=o.id;
 if old.id is not null and old.revision is distinct from (p->>'revision')::int then
  raise exception 'This order changed. Reload it before saving.';
 end if;
 if exists(select 1 from public.invoices where order_id=o.id) then raise exception 'Finalized invoice. Use the status or payments actions.'; end if;
 if p->>'type' = 'GST' then
  o.profile_id:=(p->>'profile_id')::smallint;
  select * into seller from public.profiles where id=o.profile_id for share;
  if seller.id is null or seller.gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$'
     or seller.state_code<>left(seller.gstin,2) or btrim(seller.address)='' or btrim(seller.state)='' then
   raise exception 'Select a configured GST profile with valid GSTIN, address and state.';
  end if;
  if coalesce(p->>'supply','') !~ '^[0-9]{2}$' then raise exception 'Select the place of supply.'; end if;
  if old.id is not null and old.seller->>'gstin' is distinct from seller.gstin then
   seller:=jsonb_populate_record(null::public.profiles,old.seller);
  end if;
  o.seller:=to_jsonb(seller);
 elsif p->>'type'='Non-GST' then
  o.seller:=jsonb_build_object('name','Shopdesk');
 else raise exception 'Select GST or Non-GST.';
 end if;
 o.order_date:=(p->>'order_date')::date;
 o.delivery_date:=nullif(p->>'delivery_date','')::date;
 if o.order_date is null then raise exception 'Order date is required.'; end if;
 o.status:=case when old.id is null then 'New' else old.status end;
 o.pricing:=case when o.profile_id is null then 'exclusive' else p->>'pricing' end;
 o.supply:=case when o.profile_id is null then '' else p->>'supply' end;
 o.tax_rule:=case when o.profile_id is null then 'standard' else p->>'tax_rule' end;
 interstate:=o.profile_id is not null and (o.supply<>seller.state_code or o.tax_rule='igst');
 o.discount_type:=p->>'discount_type';
 o.discount_value:=coalesce(nullif(p->>'discount_value','')::numeric,0);
 if o.discount_value<0 or (o.discount_type='percent' and o.discount_value>100) then raise exception 'Invalid discount.'; end if;
 client:=p->'customer';
 if coalesce(btrim(client->>'name'),'')='' then raise exception 'Customer name is required.'; end if;
 if coalesce(client->>'gstin','')<>'' and client->>'gstin' !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$' then raise exception 'Invalid customer GSTIN.'; end if;
 o.customer:=jsonb_build_object('name',btrim(client->>'name'),'phone',regexp_replace(coalesce(client->>'phone',''),'[^0-9]','','g'),'address',coalesce(client->>'address',''),'gstin',coalesce(client->>'gstin',''));
 if length(o.customer->>'phone')=10 then o.customer:=jsonb_set(o.customer,'{phone}',to_jsonb('91'||(o.customer->>'phone'))); end if;
 customer_id_value:=nullif(client->>'id','')::uuid;
 if customer_id_value is not null then
  update public.customers set name=o.customer->>'name',phone=nullif(o.customer->>'phone',''),address=o.customer->>'address',gstin=o.customer->>'gstin'
  where id=customer_id_value returning id into o.customer_id;
 else
  insert into public.customers(name,phone,address,gstin)
  values(o.customer->>'name',nullif(o.customer->>'phone',''),o.customer->>'address',o.customer->>'gstin')
  on conflict(phone) do update set name=excluded.name,address=excluded.address,gstin=excluded.gstin returning id into o.customer_id;
 end if;
 y:=extract(year from o.order_date);
 lane:=case when o.profile_id is null then 'NGST' else 'G'||o.profile_id end;
 if old.id is not null then
  if old.profile_id is distinct from o.profile_id or extract(year from old.order_date)<>y then
   raise exception 'The registration and numbering year are fixed after saving.';
  end if;
  o.number:=old.number;
  o.revision:=old.revision+1;
  update public.orders set customer_id=o.customer_id,customer=o.customer,order_date=o.order_date,delivery_date=o.delivery_date,
  pricing=o.pricing,supply=o.supply,tax_rule=o.tax_rule,discount_type=o.discount_type,discount_value=o.discount_value,
  seller=o.seller,revision=o.revision where id=o.id;
  delete from public.items where order_id=o.id;
 else
  o.number:='SP-'||lane||'-'||y||'-'||shop_private.next_serial('order',lane,y);
  o.revision:=1;
  o.subtotal:=0; o.discount:=0; o.taxable:=0; o.cgst:=0; o.sgst:=0; o.igst:=0; o.total:=0;
  insert into public.orders select o.*;
 end if;
 if coalesce(jsonb_array_length(p->'items'),0) not between 1 and 200 then raise exception 'Add 1 to 200 items.'; end if;
 for line in select value from jsonb_array_elements(p->'items') loop
  n:=n+1;
  item.order_id:=o.id; item.position:=n; item.job:=btrim(line->>'job');
  if coalesce(item.job,'')='' then raise exception 'Every item needs a job name.'; end if;
  item.specs:=coalesce(line->>'specs',''); item.unit:=coalesce(line->>'unit',''); item.hsn:=coalesce(line->>'hsn','');
  item.quantity:=(line->>'quantity')::numeric;
  item.price:=nullif(line->>'price','')::numeric;
  item.amount:=coalesce(round(item.quantity*item.price,2),nullif(line->>'amount','')::numeric);
  item.rate:=case when o.profile_id is null then 0 else nullif(line->>'rate','')::numeric end;
  item.discount:=0; item.taxable:=0; item.cgst:=0; item.sgst:=0; item.igst:=0; item.total:=0;
  insert into public.items select item.*;
 end loop;
 select sum(amount) into o.subtotal from public.items where order_id=o.id;
 o.discount:=case when o.discount_type='percent' then round(o.subtotal*o.discount_value/100,2) else o.discount_value end;
 if o.discount>o.subtotal then raise exception 'Discount exceeds subtotal.'; end if;
 -- Allocate by cumulative rounded shares so line discounts reconcile to the paise.
 with running as (
  select position,sum(amount) over(order by position) as cumulative,amount
  from public.items where order_id=o.id
 )
 update public.items i set discount=case when o.subtotal=0 then 0 else
 round(o.discount*r.cumulative/o.subtotal,2)-round(o.discount*(r.cumulative-r.amount)/o.subtotal,2) end
 from running r where i.order_id=o.id and i.position=r.position;
 update public.items set taxable=case when o.pricing='inclusive' then round((amount-discount)/(1+rate/100),2) else amount-discount end where order_id=o.id;
 with taxes as (
  select position, case when o.pricing='inclusive' then amount-discount-taxable else round(taxable*rate/100,2) end t
  from public.items where order_id=o.id
 )
 update public.items i set cgst=case when interstate then 0 else round(t.t/2,2) end,
 sgst=case when interstate then 0 else t.t-round(t.t/2,2) end,
 igst=case when interstate then t.t else 0 end, total=i.taxable+t.t
 from taxes t where i.order_id=o.id and i.position=t.position;
 select sum(taxable),sum(cgst),sum(sgst),sum(igst),sum(total) into o.taxable,o.cgst,o.sgst,o.igst,o.total
 from public.items where order_id=o.id;
 select coalesce(sum(amount),0) into collected from public.payments where order_id=o.id;
 if collected>o.total then raise exception 'Total cannot be below payments already received.'; end if;
 update public.orders set subtotal=o.subtotal,discount=o.discount,taxable=o.taxable,cgst=o.cgst,sgst=o.sgst,igst=o.igst,total=o.total where id=o.id;
 return jsonb_build_object('id',o.id,'number',o.number,'revision',o.revision,'total',o.total);
end $$;
revoke execute on function shop_private.save_order(jsonb) from public;

create function public.shop_write(action text, request_id uuid, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare role_name text:=shop_private.member_role(); actor_id uuid:=auth.uid(); req shop_private.requests;
 order_key uuid; o public.orders; result jsonb; doc public.invoices; profile public.profiles;
 d date; y int; lane text; prefix text; status_value text; paid numeric;
begin
 if actor_id is null or role_name is null then raise exception 'Business membership required.' using errcode='42501'; end if;
 if request_id is null or payload is null then raise exception 'Request ID and payload are required.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(request_id::text,2));
 select * into req from shop_private.requests where id=request_id;
 if found then
  if req.actor<>actor_id or req.action<>action or req.payload<>payload then raise exception 'Request ID conflict.'; end if;
  return req.response;
 end if;
 if action='save_order' then
  result:=shop_private.save_order(payload);
 elsif action='profile' then
  if role_name<>'admin' then raise exception 'Administrator access required.' using errcode='42501'; end if;
  profile:=jsonb_populate_record(null::public.profiles,payload);
  if coalesce(btrim(profile.name),'')='' or profile.gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$'
     or profile.state_code<>left(profile.gstin,2) or btrim(profile.address)='' or btrim(profile.state)='' then raise exception 'Enter legal name, matching GSTIN/state code, state and address.'; end if;
  if length(profile.logo)>1500000 or (profile.logo<>'' and profile.logo !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$') then raise exception 'Use a PNG, JPEG or WebP logo under 1 MB.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(2026001);
  if exists(select 1 from public.profiles p where p.id<>profile.id and p.gstin=profile.gstin) then raise exception 'Each profile must have a different GSTIN.'; end if;
  perform 1 from public.profiles where id=profile.id for update;
  if exists(select 1 from public.orders prior where prior.profile_id=profile.id and prior.seller->>'gstin'<>profile.gstin and prior.seller->>'prefix'=profile.prefix) then
   raise exception 'Choose a fresh invoice prefix for the replacement GSTIN.';
  end if;
  update public.profiles set name=profile.name,gstin=profile.gstin,address=profile.address,state=profile.state,
   state_code=profile.state_code,phone=profile.phone,email=profile.email,bank=profile.bank,upi=profile.upi,
   logo=profile.logo,prefix=profile.prefix,terms=profile.terms where id=profile.id;
  if not found then raise exception 'Invalid profile.'; end if;
  result:=jsonb_build_object('id',profile.id);
 elsif action='entry' then
  insert into public.entries values(request_id,payload->>'scope',(payload->>'date')::date,payload->>'direction',
  (payload->>'amount')::numeric,payload->>'mode',payload->>'details');
  result:=jsonb_build_object('id',request_id);
 elsif action in ('status','payment','invoice') then
  order_key:=(payload->>'id')::uuid;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(order_key::text,1));
  select * into o from public.orders where id=order_key;
  if not found then raise exception 'Order missing.'; end if;
  select coalesce(sum(amount),0) into paid from public.payments where order_id=order_key;
  if action='status' then
   status_value:=payload->>'status';
   update public.orders set status=status_value where id=order_key;
   result:=jsonb_build_object('id',order_key,'status',status_value);
  elsif action='payment' then
   if paid+round((payload->>'amount')::numeric,2)>o.total then raise exception 'Payment exceeds the balance.'; end if;
   insert into public.payments(id,order_id,date,amount,mode,reference,notes)
   values(request_id,order_key,(payload->>'date')::date,(payload->>'amount')::numeric,payload->>'mode',
   coalesce(payload->>'reference',''),coalesce(payload->>'notes',''));
   result:=jsonb_build_object('id',request_id);
  else
   select * into doc from public.invoices where order_id=order_key;
   if not found then
    if o.revision is distinct from (payload->>'revision')::int then raise exception 'Order changed. Reload before finalizing.'; end if;
    d:=(clock_timestamp() at time zone 'Asia/Kolkata')::date;
    y:=extract(year from d)::int-case when extract(month from d)<4 then 1 else 0 end;
    lane:=coalesce(o.profile_id::text,'non');
    prefix:=coalesce(o.seller->>'prefix','NG');
    -- The lane marker keeps invoices unique even with identical custom prefixes.
    doc.number:=prefix||'-'||case lane when 'non' then 'N' else lane end||'-'||(y%100)||lpad(((y+1)%100)::text,2,'0')||'-'||shop_private.next_serial('invoice',coalesce(o.seller->>'gstin','non'),y);
    if length(doc.number)>16 then raise exception 'Invoice number exceeds 16 characters. Use a shorter prefix.'; end if;
    insert into public.invoices(order_id,number,profile_id,date,snapshot,created_by)
    values(order_key,doc.number,o.profile_id,d,
    jsonb_build_object('order',to_jsonb(o),'items',(select jsonb_agg(to_jsonb(i) order by i.position) from public.items i where order_id=order_key),'paid',paid),actor_id)
    returning * into doc;
   end if;
   result:=jsonb_build_object('id',order_key,'number',doc.number);
  end if;
 else raise exception 'Unknown action.';
 end if;
 insert into public.audit(actor,action,record_id,details) values(actor_id,action,result->>'id',result);
 insert into shop_private.requests values(request_id,actor_id,action,payload,result);
 return result;
end $$;
revoke all on function public.shop_write(text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.shop_write(text,uuid,jsonb) to authenticated;
commit;
