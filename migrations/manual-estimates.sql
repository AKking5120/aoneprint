begin;

alter table public.customers add column if not exists email text not null default '';

create table public.estimate_shop (
 id int primary key check (id=1),
 name text not null default 'Aone Prints',
 address text not null default '',
 phone text not null default '',
 email text not null default '',
 logo text not null default ''
);
insert into public.estimate_shop(id) values (1);

create table public.estimate_catalog (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(btrim(name)) between 1 and 200),
 description text not null default '',
 unit text not null check (unit in ('pcs','sheets','sets','sq ft','jobs')),
 price numeric(12,2) not null check (price>=0),
 rate numeric(5,2) not null default 0 check (rate between 0 and 100)
);
create table public.estimate_enquiries (
 id uuid primary key default gen_random_uuid(),
 profile_id smallint references public.profiles,
 customer_id uuid references public.customers,
 customer jsonb not null,
 details text not null,
 created_at timestamptz not null default now()
);
create table public.estimates (
 id uuid primary key,
 number text not null unique,
 profile_id smallint references public.profiles,
 enquiry_id uuid references public.estimate_enquiries,
 customer_id uuid not null references public.customers,
 customer jsonb not null,
 seller jsonb not null,
 estimate_date date not null,
 valid_until date not null check (valid_until>=estimate_date),
 terms text not null,
 supply text not null,
 pricing text not null check (pricing in ('exclusive','inclusive')),
 discount_type text not null,
 discount_value numeric(16,2) not null,
 rounding text not null,
 lines jsonb not null,
 totals jsonb not null,
 created_at timestamptz not null default now(),
 created_by uuid not null references auth.users
);
create index estimates_scope_date_idx on public.estimates (profile_id,estimate_date desc);
create index estimates_customer_idx on public.estimates(customer_id);
create index estimates_enquiry_idx on public.estimates(enquiry_id);
create index estimate_enquiries_customer_idx on public.estimate_enquiries(customer_id);

do $$
declare t text;
begin
 foreach t in array array['estimate_shop','estimate_catalog','estimate_enquiries','estimates'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy member_read on public.%I for select to authenticated using ((select shop_private.member_role()) in (''admin'',''staff''))',t);
 end loop;
end $$;

create view public.estimate_owner_report with (security_invoker=true) as
 select * from public.estimates where (select shop_private.member_role())='admin';
revoke all on public.estimate_owner_report from anon,authenticated;
grant select on public.estimate_owner_report to authenticated;

create function public.estimate_write(action text,request_id uuid,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 member text:=shop_private.member_role(); actor uuid:=auth.uid();
 prior shop_private.requests;
 scope text:=payload->>'scope'; profile_key smallint;
 seller jsonb; customer jsonb; customer_key uuid; matched public.customers;
 enquiry_key uuid; d date; until_date date; y int;
 estimate_number text; response jsonb; line jsonb; validated jsonb; calculated jsonb:='[]';
 subtotal numeric:=0; discount numeric:=0; previous numeric:=0; running numeric:=0;
 amount numeric; qty numeric; price numeric; rate numeric; share numeric; taxable numeric;
 tax numeric; cgst numeric; sgst numeric; igst numeric;
 total_taxable numeric:=0; total_cgst numeric:=0; total_sgst numeric:=0; total_igst numeric:=0;
 total numeric; grand numeric; discount_value numeric; kind text; unit text; title text;
 supply text; pricing text; discount_type text; rounding text; interstate boolean;
begin
 if actor is null or member is null then raise exception 'Business membership required.' using errcode='42501'; end if;
 if request_id is null or payload is null then raise exception 'Request ID and payload are required.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(request_id::text,2));
 select * into prior from shop_private.requests where id=request_id;
 if found then
  if prior.actor<>actor or prior.action<>('estimate:'||action) or prior.payload<>payload then raise exception 'Request ID conflict.'; end if;
  return prior.response;
 end if;
 if action='shop' then
  if member<>'admin' then raise exception 'Owner access required.' using errcode='42501'; end if;
  if coalesce(length(btrim(payload->>'name')),0) not between 1 and 200 then raise exception 'Enter the shop name.'; end if;
  if payload ? 'logo' and (length(payload->>'logo')>1500000 or
       ((payload->>'logo')<>'' and (payload->>'logo') !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$')) then
   raise exception 'Use a PNG, JPEG or WebP logo under 1 MB.';
  end if;
  update public.estimate_shop set logo=coalesce(payload->>'logo',logo), name=btrim(payload->>'name'), address=coalesce(payload->>'address',''),
   phone=coalesce(payload->>'phone',''),email=coalesce(payload->>'email','') where id=1;
  response:=jsonb_build_object('id','1');
 elsif action='catalog' then
  if member<>'admin' then raise exception 'Owner access required.' using errcode='42501'; end if;
  insert into public.estimate_catalog(id,name,description,unit,price,rate)
  values(request_id,btrim(payload->>'name'),coalesce(payload->>'description',''),payload->>'unit',
    (payload->>'price')::numeric,coalesce(nullif(payload->>'rate','')::numeric,0));
  response:=jsonb_build_object('id',request_id);
 elsif action in ('enquiry','save') then
  if scope is null or scope not in ('1','2','non') then raise exception 'Select GST 1, GST 2 or Non-GST.'; end if;
  if scope<>'non' then profile_key:=scope::smallint; end if;
  customer:=payload->'customer';
  customer_key:=nullif(customer->>'id','')::uuid;
  if customer_key is not null then
   select * into matched from public.customers where id=customer_key;
   if not found then raise exception 'Customer record is unavailable.'; end if;
  end if;
  customer:=jsonb_build_object('name',btrim(customer->>'name'),
   'phone',regexp_replace(coalesce(customer->>'phone',''),'[^0-9]','','g'),
   'email',btrim(coalesce(customer->>'email','')),'address',coalesce(customer->>'address',''),
   'gstin',case when scope='non' then '' else upper(btrim(coalesce(customer->>'gstin',''))) end);
  if length(customer->>'phone')=10 then customer:=jsonb_set(customer,'{phone}',to_jsonb('91'||(customer->>'phone'))); end if;
  if coalesce(length(customer->>'name'),0) not between 1 and 200 or (customer->>'phone') !~ '^[0-9]{8,15}$' then
   raise exception 'Enter a customer name and valid mobile number.';
  end if;
  if customer->>'gstin'<>'' and customer->>'gstin' !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$' then
   raise exception 'Enter a valid customer GSTIN.';
  end if;
  if customer_key is null then
   insert into public.customers(name,phone,address,gstin,email)
   values(customer->>'name',customer->>'phone',customer->>'address',customer->>'gstin',customer->>'email')
   on conflict(phone) do nothing returning id into customer_key;
   if customer_key is null then select id into customer_key from public.customers where phone=customer->>'phone'; end if;
  end if;
  if action='enquiry' then
   if coalesce(length(btrim(payload->>'details')),0) not between 1 and 4000 then raise exception 'Enter enquiry details.'; end if;
   insert into public.estimate_enquiries(id,profile_id,customer_id,customer,details)
   values(request_id,profile_key,customer_key,customer,btrim(payload->>'details'));
   response:=jsonb_build_object('id',request_id);
  else
   enquiry_key:=nullif(payload->>'enquiry_id','')::uuid;
   if enquiry_key is not null and not exists(select 1 from public.estimate_enquiries e where e.id=enquiry_key and e.profile_id is not distinct from profile_key and e.customer_id=customer_key) then
    raise exception 'The enquiry must match the estimate customer and profile.';
   end if;
   d:=(payload->>'estimate_date')::date; until_date:=(payload->>'valid_until')::date;
   if d is null or until_date is null or until_date<d then raise exception 'Enter an estimate date and a validity date on or after it.'; end if;
   supply:=coalesce(payload->>'supply',''); pricing:=payload->>'pricing';
   discount_type:=payload->>'discount_type'; rounding:=payload->>'rounding';
   discount_value:=coalesce(nullif(payload->>'discount_value','')::numeric,0);
   if discount_type is null or discount_type not in ('fixed','percent') or discount_value<0 or (discount_type='percent' and discount_value>100)
      or rounding is null or rounding not in ('none','rupee') then raise exception 'Invalid discount or rounding.'; end if;
   if profile_key is not null then
    select to_jsonb(p) into seller from public.profiles p where id=profile_key;
    if seller->>'gstin' !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$'
       or seller->>'state_code'<>left(seller->>'gstin',2) or btrim(seller->>'address')='' then
     raise exception 'Ask the owner to configure the GST profile before saving.';
    end if;
    if supply !~ '^(0[1-9]|[12][0-9]|3[0-8]|96|97)$' or pricing is null or pricing not in ('inclusive','exclusive') then
     raise exception 'Select a valid place of supply and pricing mode.';
    end if;
   else
    select to_jsonb(s) into seller from public.estimate_shop s where id=1;
    supply:=''; pricing:='exclusive';
   end if;
   interstate:=profile_key is not null and supply<>seller->>'state_code';
   if coalesce(jsonb_array_length(payload->'lines'),0) not between 1 and 150 then raise exception 'Enter 1 to 150 estimate rows.'; end if;
   for line in select value from jsonb_array_elements(payload->'lines') loop
    title:=btrim(line->>'name'); kind:=line->>'kind';
    unit:=case when kind='charge' then 'jobs' else line->>'unit' end;
    qty:=case when kind='charge' then 1 else nullif(line->>'quantity','')::numeric end;
    price:=nullif(line->>'price','')::numeric;
    rate:=case when profile_key is null then 0 else nullif(line->>'rate','')::numeric end;
    if coalesce(length(title),0) not between 1 and 200 or kind is null or kind not in ('item','charge')
       or (kind='charge' and title not in ('Design','Printing','Packing','Delivery','Installation'))
       or unit is null or unit not in ('pcs','sheets','sets','sq ft','jobs')
       or qty is null or not(qty>0 and qty<=9999999) or qty<>round(qty,3)
       or price is null or not(price>=0 and price<=99999999) or price<>round(price,2)
       or rate is null or not(rate between 0 and 100) or rate<>round(rate,2)
       or length(coalesce(line->>'description',''))>4000 then
      raise exception 'Check the item name, unit, quantity, rate and GST rate on each row.';
    end if;
    amount:=round(qty*price,2);
    subtotal:=subtotal+amount;
    calculated:=calculated||jsonb_build_array(jsonb_build_object('name',title,'kind',kind,
      'description',coalesce(line->>'description',''),'unit',unit,'quantity',qty,'price',price,'rate',rate,'amount',amount));
   end loop;
   discount:=case when discount_type='percent' then round(subtotal*discount_value/100,2) else round(discount_value,2) end;
   if discount>subtotal then raise exception 'Discount exceeds subtotal.'; end if;
   validated:=calculated;
   calculated:='[]';
   for line in select value from jsonb_array_elements(validated) loop
    amount:=(line->>'amount')::numeric; rate:=(line->>'rate')::numeric;
    running:=running+amount;
    share:=case when subtotal=0 then 0 else round(discount*running/subtotal,2)-round(discount*previous/subtotal,2) end;
    previous:=running;
    taxable:=case when pricing='inclusive' then round((amount-share)/(1+rate/100),2) else amount-share end;
    tax:=case when pricing='inclusive' then amount-share-taxable else round(taxable*rate/100,2) end;
    igst:=case when interstate then tax else 0 end;
    cgst:=case when interstate then 0 else round(tax/2,2) end;
    sgst:=tax-igst-cgst;
    total_taxable:=total_taxable+taxable; total_cgst:=total_cgst+cgst;
    total_sgst:=total_sgst+sgst; total_igst:=total_igst+igst;
    calculated:=calculated||jsonb_build_array(line||jsonb_build_object('discount',share,'taxable',taxable,
       'cgst',cgst,'sgst',sgst,'igst',igst,'total',taxable+tax));
   end loop;
   total:=total_taxable+total_cgst+total_sgst+total_igst;
   grand:=case when rounding='rupee' then round(total) else total end;
   y:=extract(year from d);
   estimate_number:='EST-'||case when scope='non' then 'NGST' else 'G'||scope end||'-'||y||'-'||shop_private.next_serial('estimate',scope,y);
   insert into public.estimates(id,number,profile_id,enquiry_id,customer_id,customer,seller,estimate_date,valid_until,terms,supply,pricing,discount_type,discount_value,rounding,lines,totals,created_by)
   values(request_id,estimate_number,profile_key,enquiry_key,customer_key,customer,seller,d,until_date,coalesce(payload->>'terms',''),supply,pricing,discount_type,discount_value,rounding,calculated,
    jsonb_build_object('subtotal',subtotal,'discount',discount,'taxable',total_taxable,'cgst',total_cgst,'sgst',total_sgst,'igst',total_igst,'rounding_adjustment',grand-total,'grand_total',grand),actor);
   response:=jsonb_build_object('id',request_id,'number',estimate_number);
  end if;
 else raise exception 'Unknown estimate action.';
 end if;
 insert into public.audit(actor,action,record_id,details) values(actor,'estimate:'||action,response->>'id',response);
 insert into shop_private.requests values(request_id,actor,'estimate:'||action,payload,response);
 return response;
end $$;
revoke all on function public.estimate_write(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.estimate_write(text,uuid,jsonb) to authenticated;
commit;
