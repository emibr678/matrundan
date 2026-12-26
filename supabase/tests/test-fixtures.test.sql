BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(6);

-- Självtest av de delade fixturerna, så att ett fel i rollbytet syns här och
-- inte som oväntade resultat i domäntesterna.

SELECT is(pg_temp.uid('anna'), pg_temp.uid('anna'), 'samma etikett ger samma UUID');
SELECT isnt(pg_temp.uid('anna'), pg_temp.uid('bertil'), 'olika etiketter ger olika UUID');

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');

SELECT pg_temp.act_as('anna');
SELECT is(
  jsonb_build_object('role', current_user, 'user', auth.uid()),
  jsonb_build_object('role', 'authenticated', 'user', pg_temp.uid('anna')),
  'act_as loggar in som användaren'
);
SELECT pg_temp.act_as('bertil');
SELECT is(auth.uid(), pg_temp.uid('bertil'), 'act_as byter användare');
SELECT pg_temp.act_as_admin();
SELECT is(
  jsonb_build_object('role', current_user, 'user', auth.uid()),
  jsonb_build_object('role', 'postgres', 'user', NULL),
  'act_as_admin återställer roll och användare'
);
SELECT is(
  (SELECT display_name FROM public.profiles WHERE id = pg_temp.uid('anna')),
  'anna',
  'create_user skapar en profil med etiketten som namn'
);

SELECT * FROM finish();
ROLLBACK;
