BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(17);

-- Härledd reviewmodell (Issue #307): servern väljer modell och räknar fram
-- helhetsbetyget. Klienten skickar bara delbetyg.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil']);
SELECT pg_temp.create_place('Snabbstället', 'Vännerna', ARRAY['snabbt']);
SELECT pg_temp.create_place('Middagsstället', 'Vännerna', ARRAY['middag']);
SELECT pg_temp.create_place('Hämtstället', 'Vännerna', ARRAY['middag']);
SELECT pg_temp.create_place('Oklassat ställe', 'Vännerna');
SELECT pg_temp.create_place('Oklassat hämtställe', 'Vännerna');
SELECT pg_temp.create_place('Klassat hämtställe', 'Vännerna');
SELECT pg_temp.create_place('Arkiverat ställe', 'Vännerna', ARRAY['snabbt']);

CREATE FUNCTION pg_temp.own_review(_place text, _user text)
RETURNS public.reviews
LANGUAGE sql
AS $$
  SELECT review.*
  FROM public.reviews review
  JOIN public.visits visit ON visit.id = review.visit_id
  WHERE visit.place_id = pg_temp.uid(_place)
    AND review.user_id = pg_temp.uid(_user)
$$;

-- Helhetsbetyget är ett ovägt medelvärde av delbetygen.
SELECT is(
  public.derive_review_overall_v1('food_v1_quick', 5::smallint, 4::smallint, 4::smallint, NULL),
  4.33::numeric,
  'tre delbetyg ger medelvärdet avrundat till två decimaler'
);
SELECT is(
  public.derive_review_overall_v1('food_v1_atmosphere', 5::smallint, 4::smallint, 4::smallint, 2::smallint),
  3.75::numeric,
  'atmosfär räknas som fjärde delbetyg med samma vikt'
);
SELECT throws_ok(
  $$SELECT public.derive_review_overall_v1('food_v1_quick', 5::smallint, 4::smallint, 4::smallint, 3::smallint)$$,
  'P0001',
  'Atmosfär ingår inte i den här reviewmodellen',
  'atmosfär avvisas när modellen saknar den'
);
SELECT throws_ok(
  $$SELECT public.derive_review_overall_v1('food_v1_atmosphere', 5::smallint, 4::smallint, 4::smallint, NULL)$$,
  'P0001',
  'Atmosfär måste vara 1–5',
  'atmosfärsmodellen kräver alla fyra delbetyg'
);

-- Modellen väljs av servern utifrån Hämtmat och gruppens Typ av upplevelse.
SELECT pg_temp.act_as('anna');
SELECT public.create_visit_with_review_v6(
  _group_id => pg_temp.uid('Vännerna'), _place_id => pg_temp.uid('Snabbstället'),
  _visited_on => DATE '2026-09-01', _meal_type => 'lunch', _participant_ids => ARRAY[pg_temp.uid('anna')],
  _taste => 4::smallint, _value => 4::smallint, _service => 3::smallint
);
SELECT public.create_visit_with_review_v6(
  _group_id => pg_temp.uid('Vännerna'), _place_id => pg_temp.uid('Middagsstället'),
  _visited_on => DATE '2026-09-02', _meal_type => 'middag', _participant_ids => ARRAY[pg_temp.uid('anna')],
  _taste => 5::smallint, _value => 4::smallint, _service => 4::smallint, _atmosphere => 3::smallint
);
SELECT public.create_visit_with_review_v6(
  _group_id => pg_temp.uid('Vännerna'), _place_id => pg_temp.uid('Hämtstället'),
  _visited_on => DATE '2026-09-03', _meal_type => 'middag', _participant_ids => ARRAY[pg_temp.uid('anna')],
  _is_takeaway => true, _taste => 4::smallint, _value => 3::smallint, _service => 5::smallint
);
SELECT throws_ok(
  $$SELECT public.create_visit_with_review_v6(
    _group_id => pg_temp.uid('Vännerna'), _place_id => pg_temp.uid('Oklassat ställe'),
    _visited_on => DATE '2026-09-04', _meal_type => 'lunch', _participant_ids => ARRAY[pg_temp.uid('anna')],
    _taste => 4::smallint, _value => 4::smallint, _service => 4::smallint
  )$$,
  'P0001',
  'Välj vad stället passar för innan omdömet sparas',
  'ett oklassat ställe kräver Typ av upplevelse för ett omdöme på plats'
);
SELECT throws_ok(
  $$SELECT public.create_visit_with_review_v6(
    _group_id => pg_temp.uid('Vännerna'), _place_id => pg_temp.uid('Oklassat ställe'),
    _visited_on => DATE '2026-09-04', _meal_type => 'lunch', _participant_ids => ARRAY[pg_temp.uid('anna')],
    _taste => 4::smallint, _value => 4::smallint, _service => 4::smallint,
    _review_occasions => ARRAY['snabbt', 'okänt']
  )$$,
  'P0001',
  'Passar för innehåller ogiltiga eller för många val',
  'okända val av Typ av upplevelse avvisas'
);
SELECT public.create_visit_with_review_v6(
  _group_id => pg_temp.uid('Vännerna'), _place_id => pg_temp.uid('Oklassat ställe'),
  _visited_on => DATE '2026-09-04', _meal_type => 'lunch', _participant_ids => ARRAY[pg_temp.uid('anna')],
  _taste => 4::smallint, _value => 4::smallint, _service => 4::smallint, _atmosphere => 5::smallint,
  _review_occasions => ARRAY['avslappnat']
);
SELECT public.create_visit_with_review_v6(
  _group_id => pg_temp.uid('Vännerna'), _place_id => pg_temp.uid('Oklassat hämtställe'),
  _visited_on => DATE '2026-09-05', _meal_type => 'middag', _participant_ids => ARRAY[pg_temp.uid('anna')],
  _is_takeaway => true, _taste => 3::smallint, _value => 3::smallint, _service => 3::smallint
);
SELECT public.create_visit_with_review_v6(
  _group_id => pg_temp.uid('Vännerna'), _place_id => pg_temp.uid('Klassat hämtställe'),
  _visited_on => DATE '2026-09-06', _meal_type => 'middag', _participant_ids => ARRAY[pg_temp.uid('anna')],
  _is_takeaway => true, _taste => 3::smallint, _value => 4::smallint, _service => 5::smallint,
  _review_occasions => ARRAY['middag']
);
SELECT pg_temp.act_as_admin();

SELECT is(
  ((pg_temp.own_review('Snabbstället', 'anna')).review_model, (pg_temp.own_review('Snabbstället', 'anna')).overall),
  ('food_v1_quick'::text, 3.67::numeric(4,2)),
  'ett snabbt ställe ger tre delbetyg och härlett helhetsbetyg'
);
SELECT is(
  ((pg_temp.own_review('Middagsstället', 'anna')).review_model, (pg_temp.own_review('Middagsstället', 'anna')).overall),
  ('food_v1_atmosphere'::text, 4.00::numeric(4,2)),
  'ett middagsställe tar med atmosfär'
);
SELECT is(
  (pg_temp.own_review('Hämtstället', 'anna')).review_model,
  'food_v1_takeaway',
  'Hämtmat går före gruppens Typ av upplevelse'
);
SELECT is(
  ((pg_temp.own_review('Oklassat ställe', 'anna')).review_model,
   (SELECT occasions FROM public.group_places WHERE place_id = pg_temp.uid('Oklassat ställe'))),
  ('food_v1_atmosphere'::text, ARRAY['avslappnat']::text[]),
  'första omdömet klassar ett oklassat ställe för gruppen'
);
SELECT is(
  ((pg_temp.own_review('Oklassat hämtställe', 'anna')).review_model,
   (SELECT occasions FROM public.group_places WHERE place_id = pg_temp.uid('Oklassat hämtställe'))),
  ('food_v1_takeaway'::text, ARRAY[]::text[]),
  'Hämtmat kan sparas utan att stället klassas'
);
SELECT is(
  ((pg_temp.own_review('Klassat hämtställe', 'anna')).review_model,
   (SELECT occasions FROM public.group_places WHERE place_id = pg_temp.uid('Klassat hämtställe'))),
  ('food_v1_takeaway'::text, ARRAY['middag']::text[]),
  'en frivillig klassning vid Hämtmat sparas utan att modellen byts'
);

-- Historiska besök kan kompletteras även om stället senare arkiverats.
SELECT pg_temp.create_visit('Gammalt besök', 'Vännerna', 'Arkiverat ställe', 'anna', ARRAY['anna', 'bertil']);
UPDATE public.group_places
SET collection_status = 'archived', archived_at = now(), archived_by = pg_temp.uid('anna')
WHERE place_id = pg_temp.uid('Arkiverat ställe');
SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  $$SELECT public.create_visit_with_review_v6(
    _group_id => pg_temp.uid('Vännerna'), _place_id => pg_temp.uid('Arkiverat ställe'),
    _visited_on => DATE '2026-09-10', _meal_type => 'lunch', _participant_ids => ARRAY[pg_temp.uid('bertil')],
    _taste => 3::smallint, _value => 4::smallint, _service => 5::smallint
  )$$,
  'P0001',
  'Matstället finns inte i gruppens aktiva lista',
  'ett nytt besök kan inte registreras på ett arkiverat ställe'
);
SELECT lives_ok(
  $$SELECT public.save_own_review_for_visit_v2(
    pg_temp.uid('Vännerna'), pg_temp.uid('Gammalt besök'), 3::smallint, 4::smallint, 5::smallint, NULL, NULL
  )$$,
  'en deltagare kan komplettera ett besök på ett arkiverat ställe'
);
SELECT pg_temp.act_as_admin();
SELECT is(
  (pg_temp.own_review('Arkiverat ställe', 'bertil')).review_model,
  'food_v1_quick',
  'det kompletterade omdömet får modell från ställets klassning'
);

-- Modell och helhetsbetyg kan inte ändras i efterhand.
SELECT throws_ok(
  $$UPDATE public.reviews SET review_model = 'food_v1_takeaway'
    WHERE id = (pg_temp.own_review('Snabbstället', 'anna')).id$$,
  'P0001',
  'Reviewmodellen är historiskt låst',
  'en sparad modell kan inte bytas'
);
UPDATE public.reviews SET overall = 1 WHERE id = (pg_temp.own_review('Snabbstället', 'anna')).id;
SELECT is(
  (pg_temp.own_review('Snabbstället', 'anna')).overall,
  3.67::numeric(4,2),
  'helhetsbetyget räknas alltid om från delbetygen'
);

SELECT * FROM finish();
ROLLBACK;
