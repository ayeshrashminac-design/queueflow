begin;
insert into public.facilities(id,slug,name,name_si) values
 ('10000000-0000-4000-8000-000000000001','hospital','Central Hospital','මධ්‍යම රෝහල'),
 ('10000000-0000-4000-8000-000000000002','bank','City Bank','නගර බැංකුව'),
 ('10000000-0000-4000-8000-000000000003','government','Government Office','රාජ්‍ය කාර්යාලය')
on conflict (id) do nothing;
insert into public.services(id,facility_id,slug,name,name_si,prefix,counter) values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','opd-registration','Outpatient Registration','බාහිර රෝගී ලියාපදිංචිය','A','Counter 01'),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','customer-service','Customer Service','පාරිභෝගික සේවා','B','Counter 02'),
 ('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003','document-services','Document Services','ලේඛන සේවා','G','Counter 03')
on conflict (id) do nothing;
select public.q_publish(id) from public.services;
commit;
