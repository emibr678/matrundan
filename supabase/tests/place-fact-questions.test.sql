-- Beteendetester för ja- och nej-frågorna om ett ställe (Issue #590):
-- delning, svar, månadsregeln, samma person i två grupper, stängt för gott,
-- kartkällans ändringar och att inget avslöjar en annan grupp.
-- Körs som en transaktion som rullas tillbaka.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT no_plan();

-- a1, a2 är med i grupp A. b1 i B. c1 i C. a1 är också med i D.
INSERT INTO auth.users(id, email) SELECT ('59000000-0000-4000-8000-0000000000' || k)::uuid, k || '-590@example.invalid'
FROM unnest(ARRAY['a1','a2','b1','b2','c1','ee','ff']) k;
INSERT INTO public.profiles(id, display_name)
SELECT id, email FROM auth.users WHERE id::text LIKE '59000000-%' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.groups(id, name, created_by) VALUES
  ('59100000-0000-4000-8000-00000000000a', 'Hemliga A', '59000000-0000-4000-8000-0000000000a1'),
  ('59100000-0000-4000-8000-00000000000b', 'Hemliga B', '59000000-0000-4000-8000-0000000000b1'),
  ('59100000-0000-4000-8000-00000000000c', 'Hemliga C', '59000000-0000-4000-8000-0000000000c1'),
  ('59100000-0000-4000-8000-00000000000d', 'Hemliga D', '59000000-0000-4000-8000-0000000000a1');
INSERT INTO public.memberships(group_id, user_id, role) VALUES
  ('59100000-0000-4000-8000-00000000000a', '59000000-0000-4000-8000-0000000000a1', 'owner'),
  ('59100000-0000-4000-8000-00000000000a', '59000000-0000-4000-8000-0000000000a2', 'member'),
  ('59100000-0000-4000-8000-00000000000b', '59000000-0000-4000-8000-0000000000b1', 'owner'),
  ('59100000-0000-4000-8000-00000000000b', '59000000-0000-4000-8000-0000000000b2', 'member'),
  ('59100000-0000-4000-8000-00000000000c', '59000000-0000-4000-8000-0000000000c1', 'owner'),
  ('59100000-0000-4000-8000-00000000000d', '59000000-0000-4000-8000-0000000000a1', 'owner')
ON CONFLICT DO NOTHING;
INSERT INTO public.places(id, name, category, added_by, address, city, lat, lng)
SELECT ('59200000-0000-4000-8000-00000000000' || n)::uuid, 'Ställe ' || n, 'restaurang',
  '59000000-0000-4000-8000-0000000000a1', 'Gatan ' || n, 'Stad', 59.3, 18.0
FROM generate_series(1, 9) n;
INSERT INTO public.group_places(group_id, place_id, added_by)
SELECT g.id, p.id, g.created_by FROM public.groups g, public.places p
WHERE g.id::text LIKE '59100000-%' AND p.id::text LIKE '59200000-%';
INSERT INTO public.place_maintainers(user_id) VALUES ('59000000-0000-4000-8000-0000000000ff');

CREATE FUNCTION pg_temp.u(k text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
  $$SELECT ('59000000-0000-4000-8000-0000000000' || k)::uuid$$;
CREATE FUNCTION pg_temp.g(k text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
  $$SELECT ('59100000-0000-4000-8000-00000000000' || k)::uuid$$;
CREATE FUNCTION pg_temp.p(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS
  $$SELECT ('59200000-0000-4000-8000-00000000000' || n)::uuid$$;
CREATE FUNCTION pg_temp.hours(_value text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('days', jsonb_agg(jsonb_build_object('code', code, 'label', code,
    'intervals', jsonb_build_array(_value), 'closed', false, 'known', true) ORDER BY ord), 'partiallyParsed', false)
  FROM unnest(ARRAY['Mo','Tu','We','Th','Fr','Sa','Su']) WITH ORDINALITY AS d(code, ord);
$$;
-- Varje anrop görs som en vanlig inloggad användare.
CREATE FUNCTION pg_temp.act(_user text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', pg_temp.u(_user)::text, true),
         set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(_user), 'role', 'authenticated')::text, true);
  SELECT NULL::void;
$$;
CREATE FUNCTION pg_temp.info(_user text, _group text, _n integer) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _r jsonb;
BEGIN
  PERFORM pg_temp.act(_user); SET LOCAL ROLE authenticated;
  _r := public.get_group_place_practical_info_v3(('59100000-0000-4000-8000-00000000000' || _group)::uuid,
    ('59200000-0000-4000-8000-00000000000' || _n)::uuid);
  RESET ROLE; RETURN _r;
END $$;
CREATE FUNCTION pg_temp.site(_user text, _group text, _n integer) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(i->>'websiteOverride', i->'sharedFacts'->'website'->>'value') FROM pg_temp.info(_user, _group, _n) i;
$$;
CREATE FUNCTION pg_temp.ask(_user text, _group text, _n integer, _field text) RETURNS text LANGUAGE sql AS $$
  SELECT i->'questions'->_field->>'kind' FROM pg_temp.info(_user, _group, _n) i;
$$;
CREATE FUNCTION pg_temp.save(_user text, _group text, _n integer, _fields text[], _website text, _hours jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _r jsonb; _v timestamptz;
BEGIN
  SELECT practical_info_updated_at INTO _v FROM public.group_places
  WHERE group_id = pg_temp.g(_group) AND place_id = pg_temp.p(_n);
  PERFORM pg_temp.act(_user); SET LOCAL ROLE authenticated;
  _r := public.update_group_place_practical_info_v4(('59100000-0000-4000-8000-00000000000' || _group)::uuid,
    ('59200000-0000-4000-8000-00000000000' || _n)::uuid, _fields, _website, _hours, _v);
  RESET ROLE; RETURN _r;
END $$;
CREATE FUNCTION pg_temp.web(_user text, _group text, _n integer, _website text) RETURNS text LANGUAGE sql AS
  $$SELECT pg_temp.save(_user, _group, _n, ARRAY['website'], _website)->>'website'$$;
CREATE FUNCTION pg_temp.answer(_user text, _group text, _n integer, _field text, _yes boolean) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE _r text; _id uuid := (pg_temp.info(_user, _group, _n)->'questions'->_field->>'id')::uuid;
BEGIN
  PERFORM pg_temp.act(_user); SET LOCAL ROLE authenticated;
  _r := public.answer_place_fact_question_v1(('59100000-0000-4000-8000-00000000000' || _group)::uuid,
    ('59200000-0000-4000-8000-00000000000' || _n)::uuid, _id, _yes);
  RESET ROLE; RETURN _r;
END $$;
CREATE FUNCTION pg_temp.close(_user text, _group text, _n integer, _closed boolean) RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE _r boolean;
BEGIN
  PERFORM pg_temp.act(_user); SET LOCAL ROLE authenticated;
  _r := public.set_group_place_closed_v1(('59100000-0000-4000-8000-00000000000' || _group)::uuid,
    ('59200000-0000-4000-8000-00000000000' || _n)::uuid, _closed);
  RESET ROLE; RETURN _r;
END $$;
CREATE FUNCTION pg_temp.closed(_user text, _group text, _n integer) RETURNS boolean LANGUAGE sql AS
  $$SELECT (pg_temp.info(_user, _group, _n)->>'closed')::boolean$$;
CREATE FUNCTION pg_temp.source_site(_n integer, _website text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.merge_place_external_info_snapshot_v1(pg_temp.p(_n), 'geo-59-' || _n, _website, false, NULL, false,
    NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, clock_timestamp());
$$;
CREATE FUNCTION pg_temp.fast_forward(_n integer) RETURNS void LANGUAGE sql AS
  $$UPDATE public.place_shared_facts SET settles_at = now() - interval '1 second'
    WHERE place_id = pg_temp.p(_n) AND superseded_at IS NULL$$;

-- 1. Saknas uppgiften gäller den direkt för alla, med en fråga till andra.
SELECT is(pg_temp.web('a1','a',1,'https://ett.example/'), 'shared', 'första webbplatsen blir gemensam');
SELECT ok(pg_temp.site('a1','a',1) LIKE 'https://ett.example%', 'egna gruppen ser den');
SELECT ok(pg_temp.site('b1','b',1) LIKE 'https://ett.example%', 'andra grupper ser den direkt');
SELECT is(pg_temp.ask('b1','b',1,'website'), 'check', 'andra får frågan om den stämmer');
SELECT is(pg_temp.ask('a2','a',1,'website'), 'check', 'en annan medlem i samma grupp kan också svara');
SELECT is(pg_temp.ask('a1','a',1,'website'), NULL, 'den som lade in uppgiften får ingen fråga');
SELECT is(pg_temp.ask('a1','d',1,'website'), NULL, 'inte heller i en annan av sina grupper');
SELECT throws_ok(format($$SELECT public.answer_place_fact_question_v1(%L, %L, %L, true)$$,
  pg_temp.g('b'), pg_temp.p(1), gen_random_uuid()), 'Du är inte aktiv medlem i gruppen',
  'bara medlemmar kan svara') FROM pg_temp.act('c1');
SELECT pg_temp.act('a1');
SELECT is(public.answer_place_fact_question_v1(pg_temp.g('d'), pg_temp.p(1),
  (SELECT id FROM public.place_shared_facts WHERE place_id = pg_temp.p(1)), true), 'outdated',
  'servern avvisar ett eget ja via en annan grupp');
SELECT is((SELECT checked_at FROM public.place_shared_facts WHERE place_id = pg_temp.p(1)), NULL, 'uppgiften är inte kollad än');
SELECT is(pg_temp.answer('b1','b',1,'website',true), 'saved', 'ett ja från en annan person sparas');
SELECT is(pg_temp.ask('c1','c',1,'website'), NULL, 'sedan får ingen mer frågan');

-- 2. Finns redan en medlemsuppgift skrivs den inte över.
SELECT is(pg_temp.web('b1','b',1,'https://tva.example/'), 'shared', 'en rättning läggs fram');
SELECT ok(pg_temp.site('b1','b',1) LIKE 'https://tva.example%', 'den gäller direkt i egna gruppen');
SELECT ok(pg_temp.site('a1','a',1) LIKE 'https://ett.example%', 'grupp A behåller sin uppgift');
SELECT ok(pg_temp.site('c1','c',1) LIKE 'https://ett.example%', 'grupp C behåller den kollade uppgiften');
SELECT is(pg_temp.ask('a1','a',1,'website'), 'changed', 'A får frågan om den nya');
SELECT ok(pg_temp.info('a1','a',1)->'questions'->'website'->>'value' LIKE 'https://tva.example%', 'frågan visar den nya webbplatsen');
-- Nej utan rättning.
SELECT is(pg_temp.answer('a1','a',1,'website',false), 'saved', 'A svarar nej');
SELECT ok(pg_temp.site('a1','a',1) LIKE 'https://ett.example%', 'efter nej behåller A sin uppgift');
SELECT is(pg_temp.ask('a1','a',1,'website'), NULL, 'A får inte samma fråga igen');
SELECT is(pg_temp.ask('a2','a',1,'website'), NULL, 'inte heller någon annan i A');
SELECT is(pg_temp.ask('a1','d',1,'website'), NULL, 'och inte samma person i sin andra grupp');
SELECT pg_temp.fast_forward(1);
SELECT ok(pg_temp.site('c1','c',1) LIKE 'https://ett.example%', 'efter ett nej räcker det inte att en månad går');
SELECT is(pg_temp.answer('c1','c',1,'website',true), 'saved', 'C svarar ja');
SELECT ok(pg_temp.site('c1','c',1) LIKE 'https://tva.example%', 'C får den nya');
SELECT ok(pg_temp.site('a1','a',1) LIKE 'https://ett.example%', 'A som sagt nej behåller sin');
SELECT ok(pg_temp.site('a1','d',1) LIKE 'https://tva.example%', 'D följer jaet');

-- 3. Nej följt av rättning ger en ny fråga till de andra.
SELECT is(pg_temp.web('a1','a',1,'https://tre.example/'), 'shared', 'A rättar efter sitt nej');
SELECT ok(pg_temp.site('b1','b',1) LIKE 'https://tva.example%', 'B behåller sin');
SELECT is(pg_temp.ask('b1','b',1,'website'), 'changed', 'B får frågan om rättningen');
-- Samma uppgift från en annan person är ett ja.
SELECT is(pg_temp.web('c1','c',1,'https://tre.example/'), 'already_known', 'C skriver in samma sak');
SELECT ok(pg_temp.site('b1','b',1) LIKE 'https://tre.example%', 'då är den kollad och gäller alla');

-- 4. Svarar ingen inom en månad gäller den nya uppgiften.
SELECT pg_temp.web('a1','a',2,'https://ett.example/'), pg_temp.answer('b1','b',2,'website',true),
  pg_temp.web('b1','b',2,'https://tva.example/');
SELECT ok(pg_temp.site('a1','a',2) LIKE 'https://ett.example%', 'före månaden gäller den gamla');
SELECT pg_temp.fast_forward(2);
SELECT ok(pg_temp.site('a1','a',2) LIKE 'https://tva.example%', 'efter månaden gäller den nya');
SELECT is(pg_temp.ask('a1','a',2,'website'), NULL, 'och frågan är borta');

-- 5. Den som rättar sitt eget stavfel lämnar inget fel kvar hos andra.
SELECT pg_temp.web('a1','a',3,'https://stafvel.example/'), pg_temp.web('a1','a',3,'https://stavfel.example/');
SELECT ok(pg_temp.site('b1','b',3) LIKE 'https://stavfel.example%', 'andra ser den rättade direkt');
SELECT is(pg_temp.ask('b1','b',3,'website'), 'check', 'med samma lugna fråga');
SELECT is(pg_temp.web('a1','a',3,NULL), 'cleared', 'den kan också tas bort');
SELECT is(pg_temp.site('b1','b',3), NULL, 'och försvinner då hos andra');
-- En tömd uppgift försvinner bara i den egna gruppen.
SELECT pg_temp.web('a1','a',3,'https://ny.example/'), pg_temp.answer('b1','b',3,'website',true);
SELECT is(pg_temp.web('b1','b',3,NULL), 'cleared', 'B tömmer webbplatsen');
SELECT is(pg_temp.site('b1','b',3), NULL, 'den visas inte i B');
SELECT ok(pg_temp.site('c1','c',3) LIKE 'https://ny.example%', 'men finns kvar i C');

-- 6. Tidigare privata uppgifter förblir privata men deltar i frågorna.
UPDATE public.group_places SET website_override = 'https://privat.example/',
  website_override_updated_at = now() - interval '1 day'
WHERE group_id = pg_temp.g('a') AND place_id = pg_temp.p(4);
SELECT ok(pg_temp.site('a1','a',4) LIKE 'https://privat.example%', 'gruppens gamla uppgift syns i gruppen');
SELECT is(pg_temp.site('b1','b',4), NULL, 'men inte i någon annan grupp');
SELECT pg_temp.web('b1','b',4,'https://offentlig.example/');
SELECT ok(pg_temp.site('a1','a',4) LIKE 'https://privat.example%', 'en ny uppgift skriver inte över den');
SELECT is(pg_temp.ask('a1','a',4,'website'), 'changed', 'gruppen får frågan');
SELECT ok(pg_temp.info('b1','b',4)::text NOT LIKE '%privat.example%', 'den privata uppgiften läcker inte');
-- Osäkra länkar delas inte.
SELECT is(pg_temp.web('c1','c',4,'https://192.168.0.1/meny'), 'local', 'en privat adress sparas bara i gruppen');

-- 7. Öppettider: samma regler, ingen källänk och ingen utgång.
SELECT is(pg_temp.save('a1','a',5,ARRAY['opening_hours'],NULL,pg_temp.hours('11–22'))->>'openingHours', 'shared', 'tider delas utan källänk');
SELECT is((SELECT expires_at FROM public.place_shared_facts WHERE place_id = pg_temp.p(5)), NULL, 'tider går inte ut');
SELECT is(pg_temp.answer('b1','b',5,'openingHours',true), 'saved', 'B bekräftar tiderna');
UPDATE public.place_shared_facts SET entered_at = now() - interval '8 months', checked_at = now() - interval '7 months'
WHERE place_id = pg_temp.p(5);
SELECT is(pg_temp.ask('c1','c',5,'openingHours'), 'stillValid', 'gamla tider får en fråga');
SELECT ok(pg_temp.info('c1','c',5)->'sharedFacts'->'openingHours'->'value' IS NOT NULL, 'men ligger kvar');
SELECT pg_temp.act('c1');
SELECT public.answer_place_hours_still_valid_v1(pg_temp.g('c'), pg_temp.p(5), true);
SELECT is(pg_temp.ask('c1','c',5,'openingHours'), NULL, 'efter ja är frågan borta');
SELECT is(pg_temp.ask('b1','b',5,'openingHours'), NULL, 'även i andra grupper');
UPDATE public.place_shared_facts SET revalidated_at = now() - interval '7 months' WHERE place_id = pg_temp.p(5);
UPDATE public.group_places SET opening_hours_confirmed_at = NULL, opening_hours_asked_at = NULL WHERE place_id = pg_temp.p(5);
SELECT pg_temp.act('b1');
SELECT public.answer_place_hours_still_valid_v1(pg_temp.g('b'), pg_temp.p(5), false);
SELECT is(pg_temp.ask('b2','b',5,'openingHours'), NULL, 'efter nej frågas gruppen inte igen');
SELECT is(pg_temp.ask('c1','c',5,'openingHours'), 'stillValid', 'men andra grupper får frågan');

-- 8. Stängt för gott.
SELECT is(pg_temp.close('a1','a',6,true), true, 'A säger att stället har stängt');
SELECT is(pg_temp.closed('a2','a',6), true, 'det syns direkt i A');
SELECT is(pg_temp.closed('b1','b',6), false, 'men inte i B');
SELECT is(pg_temp.closed('a1','d',6), false, 'inte heller i samma persons andra grupp');
SELECT is(pg_temp.ask('b1','b',6,'status'), 'changed', 'B får frågan');
SELECT is(pg_temp.ask('a2','a',6,'status'), NULL, 'A får ingen fråga om det A redan visar');
SELECT is(pg_temp.ask('a1','d',6,'status'), NULL, 'samma person får inte svara åt sig själv');
SELECT pg_temp.fast_forward(6);
SELECT is(pg_temp.closed('b1','b',6), false, 'en månad räcker inte för stängt');
SELECT is(pg_temp.answer('b1','b',6,'status',true), 'saved', 'B svarar ja');
SELECT is(pg_temp.closed('b1','b',6), true, 'då är det stängt i B');
SELECT is(pg_temp.closed('c1','c',6), true, 'och i C');
SELECT is(pg_temp.closed('a1','d',6), true, 'och i D');
SELECT pg_temp.act('c1');
SELECT ok(pg_temp.p(6) = ANY(public.list_group_closed_places_v1(pg_temp.g('c'))), 'listan visar det stängda stället');
SELECT ok(NOT pg_temp.p(5) = ANY(public.list_group_closed_places_v1(pg_temp.g('c'))), 'men inte de öppna');
SELECT throws_ok(format('SELECT public.list_group_closed_places_v1(%L)', pg_temp.g('b')),
  'Du saknar åtkomst till gruppen', 'andra gruppers lista går inte att läsa');
-- Öppet igen.
SELECT is(pg_temp.close('c1','c',6,false), true, 'C säger att det har öppnat igen');
SELECT is(pg_temp.closed('c1','c',6), false, 'C ser det direkt');
SELECT is(pg_temp.closed('b1','b',6), true, 'B ser fortfarande stängt');
SELECT is(pg_temp.ask('b1','b',6,'status'), 'changed', 'och får frågan om det har öppnat igen');
SELECT is(pg_temp.answer('b1','b',6,'status',false), 'saved', 'B svarar nej');
SELECT is(pg_temp.closed('b1','b',6), true, 'då är det fortfarande stängt i B');
SELECT is(pg_temp.answer('a2','a',6,'status',true), 'saved', 'A svarar ja');
SELECT is(pg_temp.closed('a1','a',6), false, 'då är det öppet i A');
SELECT is(pg_temp.closed('b1','b',6), true, 'men B behåller sitt nej');
-- Den som ångrar sig stör ingen annan.
SELECT pg_temp.close('a1','a',7,true), pg_temp.close('a1','a',7,false);
SELECT is(pg_temp.closed('a1','a',7), false, 'ett misstag går att ångra direkt');
SELECT is(pg_temp.ask('b1','b',7,'status'), NULL, 'utan att andra får en fråga');
-- En annan i samma grupp säger emot.
SELECT pg_temp.close('a1','a',7,true), pg_temp.close('a2','a',7,false);
SELECT is(pg_temp.closed('a1','a',7), false, 'gruppen visar öppet');
SELECT is((SELECT count(*)::integer FROM public.place_shared_facts WHERE place_id = pg_temp.p(7)
  AND status = 'open'), 0, 'ingen onödig fråga om öppet igen skapas');

-- 9. Kartkällan ändras efter en medlems uppgift.
INSERT INTO public.place_sources(place_id, provider, provider_place_id, status)
VALUES (pg_temp.p(8), 'geoapify', 'geo-59-8', 'active');
SELECT pg_temp.source_site(8, 'https://karta.example/');
SELECT is(pg_temp.web('a1','a',8,'https://karta.example/'), 'already_known', 'kartans egen uppgift blir ingen ny');
SELECT is((SELECT count(*)::integer FROM public.place_shared_facts WHERE place_id = pg_temp.p(8)), 0, 'och ger ingen fråga');
SELECT pg_temp.web('a1','a',8,'https://medlem.example/');
SELECT ok(pg_temp.site('b1','b',8) LIKE 'https://medlem.example%', 'medlemmens uppgift går före kartan direkt');
SELECT pg_temp.source_site(8, 'https://karta.example/');
SELECT is((SELECT checked_at FROM public.place_shared_facts WHERE place_id = pg_temp.p(8)), NULL, 'oförändrad karta ger varken ja eller fråga');
SELECT pg_temp.source_site(8, 'https://nykarta.example/');
SELECT ok(pg_temp.site('b1','b',8) LIKE 'https://medlem.example%', 'en ändrad karta skriver inte över');
SELECT is(pg_temp.ask('a1','a',8,'website'), 'changed', 'alla får frågan, även den som lade in uppgiften');
SELECT pg_temp.source_site(8, 'https://nykarta.example/');
SELECT is((SELECT count(*)::integer FROM public.place_shared_facts WHERE place_id = pg_temp.p(8)), 2, 'samma karta frågar inte två gånger');
SELECT pg_temp.source_site(8, 'https://medlem.example/');
SELECT ok(pg_temp.site('c1','c',8) LIKE 'https://medlem.example%', 'visar kartan sedan medlemmens uppgift');
SELECT is(pg_temp.ask('c1','c',8,'website'), NULL, 'är frågan löst utan svar');

-- 10. Frågan får aldrig svaras två gånger och inte i en arkiverad grupp.
SELECT pg_temp.web('a1','a',9,'https://ett.example/');
SELECT is(pg_temp.answer('b1','b',9,'website',false), 'saved', 'B säger nej till den enda uppgiften');
SELECT ok(pg_temp.site('b1','b',9) LIKE 'https://ett.example%', 'då ligger den kvar tills någon rättar den');
SELECT is(pg_temp.ask('b2','b',9,'website'), NULL, 'men gruppen får inte frågan igen');
SELECT is(pg_temp.web('b1','b',9,NULL), 'cleared', 'B kan tömma fältet i stället');
SELECT is(pg_temp.site('b1','b',9), NULL, 'och då visas den inte i B');
SELECT ok(pg_temp.site('a1','a',9) LIKE 'https://ett.example%', 'men finns kvar hos A');
SELECT is(pg_temp.web('c1','c',9,'https://tva.example/'), 'shared', 'C rättar');
SELECT ok(pg_temp.site('b1','b',9) LIKE 'https://tva.example%', 'B, som saknar uppgift, ser rättningen direkt');
UPDATE public.places SET website = 'https://karta.example/' WHERE id = pg_temp.p(9);
SELECT is(pg_temp.answer('b1','b',9,'website',false), 'saved', 'B säger nej när kartan har en annan uppgift');
SELECT is(pg_temp.site('b1','b',9), NULL, 'då visas kartans uppgift igen');
SELECT ok(pg_temp.info('b1','b',9)::text !~* '(Hemliga|59100000|59000000-0000-4000-8000-0000000000a1|created_by|disputed)',
  'svaret avslöjar varken grupp, person eller antal');
SELECT pg_temp.act('c1');
SELECT throws_ok(format($$SELECT public.decline_place_location_v1(%L, %L, 'x')$$, pg_temp.g('b'), pg_temp.p(9)),
  'Du är inte aktiv medlem i gruppen', 'utomstående kan inte svara om adressen');
SELECT pg_temp.act('b2');
SELECT throws_ok(format($$SELECT public.decline_place_location_v1(%L, %L, 'x')$$, pg_temp.g('b'), pg_temp.p(9)),
  'Bara ägare och admin kan svara om adressen', 'bara ägare och admin får frågan om adressen');
SELECT pg_temp.act('b1');
SELECT lives_ok(format($$SELECT public.decline_place_location_v1(%L, %L, 'ny-adress')$$, pg_temp.g('b'), pg_temp.p(9)), 'ägaren kan säga nej till adressen');
SELECT is(pg_temp.info('b2','b',9)->>'declinedLocationKey', 'ny-adress', 'gruppen frågas inte om samma adress igen');
SELECT ok(pg_temp.info('c1','c',9)->>'declinedLocationKey' IS NULL, 'andra grupper påverkas inte');
SELECT pg_temp.act('c1');
SELECT public.archive_group(pg_temp.g('c')) WHERE to_regprocedure('public.archive_group(uuid)') IS NOT NULL;
UPDATE public.groups SET lifecycle_status = 'archived', archived_at = COALESCE(archived_at, now()),
  archived_by = COALESCE(archived_by, pg_temp.u('c1')) WHERE id = pg_temp.g('c') AND lifecycle_status <> 'archived';
SELECT is(pg_temp.info('c1','c',9)->'questions', '{}'::jsonb, 'en arkiverad grupp får inga frågor');
SELECT throws_ok(format('SELECT public.set_group_place_closed_v1(%L, %L, true)', pg_temp.g('c'), pg_temp.p(9)),
  'Gruppen är arkiverad och kan bara läsas', 'och kan inte ändra något');

-- 11. Tabellerna går inte att läsa direkt, och kontoradering tar bort kopplingen.
SELECT ok(NOT has_table_privilege('authenticated', 'public.place_fact_answers', 'SELECT'), 'svaren är inte läsbara');
SELECT ok(NOT has_table_privilege('authenticated', 'public.place_shared_facts', 'SELECT'), 'uppgifternas avsändare är inte läsbar');
UPDATE public.profiles SET deleted_at = now() WHERE id = pg_temp.u('b1');
SELECT is((SELECT count(*)::integer FROM public.place_shared_facts WHERE created_by = pg_temp.u('b1')), 0, 'raderat konto lämnar inga uppgifter i sitt namn');
SELECT is((SELECT count(*)::integer FROM public.place_fact_answers WHERE user_id = pg_temp.u('b1')), 0, 'och inga svar');

SELECT * FROM finish();
ROLLBACK;
