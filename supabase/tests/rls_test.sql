-- Local RLS/constraint test. Run against a plain Postgres 16 after loading
-- local_auth_stub.sql + the two migrations. Expected results are in the \echo lines.
\set ON_ERROR_STOP 0
insert into auth.users(id,email,raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','a@giki.edu.pk','{"full_name":"Ali A"}'),
 ('22222222-2222-2222-2222-222222222222','b@giki.edu.pk','{}');
select id, full_name from profiles;
create temp view t as select (date_trunc('day', now() at time zone 'Asia/Karachi') + interval '1 day') as d;
grant select on t to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
\echo -- A sees own profile only (expect 1)
select count(*) from profiles;
\echo -- A edit own name (expect UPDATE 1), edit B (UPDATE 0), edit id (perm denied)
update profiles set full_name='Ali Ahmed';
update profiles set full_name='x' where id='22222222-2222-2222-2222-222222222222';
update profiles set id=gen_random_uuid();
\echo -- A delete profile (DELETE 0)
delete from profiles;
\echo -- courts visible (2), insert court denied
select count(*) from courts;
insert into courts(name) values('hack');
update courts set name='x';
\echo -- book 10:00-11:00 court1 OK
insert into bookings(court_id,start_at,end_at) select 1,(d+interval '10h') at time zone 'Asia/Karachi',(d+interval '11h') at time zone 'Asia/Karachi' from t;
\echo -- book for B -> RLS violation
insert into bookings(user_id,court_id,start_at,end_at) select '22222222-2222-2222-2222-222222222222',2,(d+interval '10h') at time zone 'Asia/Karachi',(d+interval '11h') at time zone 'Asia/Karachi' from t;
\echo -- bad duration 45m -> check violation
insert into bookings(court_id,start_at,end_at) select 2,(d+interval '10h') at time zone 'Asia/Karachi',(d+interval '10h45m') at time zone 'Asia/Karachi' from t;
\echo -- 22:30-00:00 -> opening hours violation
insert into bookings(court_id,start_at,end_at) select 2,(d+interval '22h30m') at time zone 'Asia/Karachi',(d+interval '24h') at time zone 'Asia/Karachi' from t;
\echo -- 10:15 start -> half hour violation
insert into bookings(court_id,start_at,end_at) select 2,(d+interval '10h15m') at time zone 'Asia/Karachi',(d+interval '11h15m') at time zone 'Asia/Karachi' from t;
\echo -- past booking -> RLS
insert into bookings(court_id,start_at,end_at) select 2,(d-interval '2 days'+interval '10h') at time zone 'Asia/Karachi',(d-interval '2 days'+interval '11h') at time zone 'Asia/Karachi' from t;
\echo -- 21:30-23:00 court 2 OK (2nd booking)
insert into bookings(court_id,start_at,end_at) select 2,(d+interval '21h30m') at time zone 'Asia/Karachi',(d+interval '23h') at time zone 'Asia/Karachi' from t;
\echo -- 3rd booking -> limit exception
insert into bookings(court_id,start_at,end_at) select 2,(d+interval '12h') at time zone 'Asia/Karachi',(d+interval '13h') at time zone 'Asia/Karachi' from t;
\echo -- switch to B
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
select full_name from profiles;
\echo -- B sees 0 bookings of A, availability shows 2
select count(*) from bookings;
select court_id, start_at at time zone 'Asia/Karachi' from get_court_availability(now(), now()+interval '3 days');
\echo -- B overlap 10:30-12:00 court1 -> exclusion violation
insert into bookings(court_id,start_at,end_at) select 1,(d+interval '10h30m') at time zone 'Asia/Karachi',(d+interval '12h') at time zone 'Asia/Karachi' from t;
\echo -- B back-to-back 11:00-12:00 OK
insert into bookings(court_id,start_at,end_at) select 1,(d+interval '11h') at time zone 'Asia/Karachi',(d+interval '12h') at time zone 'Asia/Karachi' from t;
\echo -- B cancel A booking (UPDATE 0), delete A booking (DELETE 0)
update bookings set status='cancelled' where user_id='11111111-1111-1111-1111-111111111111';
delete from bookings where user_id='11111111-1111-1111-1111-111111111111';
\echo -- availability range too big -> 0 rows
select count(*) from get_court_availability(now(), now()+interval '30 days');
\echo -- switch to A
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
\echo -- A delete active booking (DELETE 0)
delete from bookings where court_id=1;
\echo -- A change time (perm denied)
update bookings set start_at=start_at+interval '1h';
\echo -- A cancel court1 (UPDATE 1)
update bookings set status='cancelled' where court_id=1;
select status, cancelled_at is not null from bookings where court_id=1;
\echo -- A re-confirm cancelled (UPDATE 0)
update bookings set status='confirmed' where court_id=1;
\echo -- A delete cancelled (DELETE 1)
delete from bookings where court_id=1;
\echo -- A can book again (limit freed) 12:00 court2 OK
insert into bookings(court_id,start_at,end_at) select 2,(d+interval '12h') at time zone 'Asia/Karachi',(d+interval '13h') at time zone 'Asia/Karachi' from t;
reset role;
\echo -- anon
set role anon;
select count(*) from courts;
select * from get_court_availability(now(), now()+interval '1 day');
