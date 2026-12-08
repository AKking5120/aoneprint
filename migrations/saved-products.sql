begin;

create function shop_private.product_identity(job text, specs text, unit text) returns text
language sql immutable strict set search_path='' as $$
 select md5(jsonb_build_array(
   lower(btrim(regexp_replace(job,'[[:space:]]+',' ','g'))),
   lower(btrim(regexp_replace(specs,'[[:space:]]+',' ','g'))),
   lower(btrim(regexp_replace(unit,'[[:space:]]+',' ','g')))
 )::text)
$$;
revoke all on function shop_private.product_identity(text,text,text) from public;

create table public.saved_products (
 id uuid primary key default gen_random_uuid(),
 job text not null check (length(btrim(job)) between 1 and 200),
 specs text not null default '' check (length(specs)<=4000),
 unit text not null default '' check (length(unit)<=80),
 price numeric(16,2) check (price>=0 and price<1e14),
 created_at timestamptz not null default now()
);
create unique index saved_products_identity_uq
 on public.saved_products(shop_private.product_identity(job,specs,unit));

alter table public.saved_products enable row level security;
revoke all on public.saved_products from public,anon,authenticated;
grant select on public.saved_products to authenticated;
create policy member_read on public.saved_products for select to authenticated
 using ((select shop_private.member_role()) in ('admin','staff'));

create function public.save_order_product(product jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 job_name text:=btrim(coalesce(product->>'job',''));
 job_specs text:=btrim(coalesce(product->>'specs',''));
 job_unit text:=btrim(coalesce(product->>'unit',''));
 job_price numeric;
 saved public.saved_products;
begin
 if auth.uid() is null or coalesce(shop_private.member_role(),'') not in ('admin','staff') then
  raise exception 'Business membership required.' using errcode='42501';
 end if;
 job_price:=nullif(btrim(product->>'price'),'')::numeric;
 if job_name !~ '[^[:space:]]' or length(job_name)>200 then
  raise exception 'Enter a product name (up to 200 characters).';
 end if;
 if job_price is not null and (not (job_price>=0 and job_price<1e14) or round(job_price,2)<>job_price) then
  raise exception 'Enter a non-negative price with up to two decimal places, or leave it blank.';
 end if;

 insert into public.saved_products(job,specs,unit,price)
 values(job_name,job_specs,job_unit,job_price)
 on conflict (shop_private.product_identity(job,specs,unit)) do nothing
 returning * into saved;
 if not found then
  return jsonb_build_object('status','duplicate');
 end if;
 return jsonb_build_object('status','saved','product',to_jsonb(saved));
end $$;
revoke all on function public.save_order_product(jsonb) from public,anon,authenticated;
grant execute on function public.save_order_product(jsonb) to authenticated;

commit;
