BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(13);

-- Besöksredigering (Issue #309) korrigerar samma besök. Den respekterar
-- deltagares egna korrigeringar, behåller omdömen och ändrar gäster bara via
-- stabila id:n. Regler för vem som får redigera prövas i
-- registrar-edit-shared-visit.test.sql.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_user('david');
SELECT pg_temp.create_user('erik');
SELECT pg_temp.create_user('frida');
SELECT pg_temp.create_user('gustav');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil', 'cecilia', 'david', 'erik', 'frida', 'gustav']);
SELECT pg_temp.create_place('Lunchstället', 'Vännerna', ARRAY['snabbt']);
SELECT pg_temp.create_visit('Besöket', 'Vännerna', 'Lunchstället', 'anna', ARRAY['anna', 'bertil', 'cecilia', 'gustav']);
INSERT INTO public.visit_guests (id, visit_id, display_name, sort_order) VALUES
  (pg_temp.uid('Gäst 1'), pg_temp.uid('Besöket'), 'Gäst ett', 1),
  (pg_temp.uid('Gäst 2'), pg_temp.uid('Besöket'), 'Gäst två', 2),
  (pg_temp.uid('Gäst 3'), pg_temp.uid('Besöket'), 'Gäst tre', 3),
  (pg_temp.uid('Gäst 4'), pg_temp.uid('Besöket'), 'Gäst fyra', 4),
  (pg_temp.uid('Gäst 5'), pg_temp.uid('Besöket'), 'Gäst fem', 5),
  (pg_temp.uid('Gäst 6'), pg_temp.uid('Besöket'), 'Gäst sex', 6);

-- Gäst 3–5 har en väntande, uppskjuten respektive bekräftad koppling till en
-- medlem. Gäst 6 hade en koppling som avböjdes.
INSERT INTO public.visit_guest_member_proposals
  (visit_id, guest_id, target_group_id, target_user_id, proposed_by, status, responded_at)
SELECT pg_temp.uid('Besöket'), pg_temp.uid(guest), pg_temp.uid('Vännerna'), pg_temp.uid(target),
  pg_temp.uid('anna'), status, CASE WHEN status = 'pending' THEN NULL ELSE now() END
FROM (VALUES ('Gäst 3', 'david', 'pending'), ('Gäst 4', 'erik', 'deferred'),
             ('Gäst 5', 'frida', 'accepted'), ('Gäst 6', 'david', 'declined')) AS proposal(guest, target, status);

CREATE FUNCTION pg_temp.guests_and_links()
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_build_object(
    'guests', (SELECT jsonb_agg(display_name ORDER BY sort_order) FROM public.visit_guests
               WHERE visit_id = pg_temp.uid('Besöket')),
    'links', (SELECT jsonb_agg(jsonb_build_array(guest.display_name, proposal.status) ORDER BY guest.sort_order)
              FROM public.visit_guest_member_proposals proposal
              JOIN public.visit_guests guest ON guest.id = proposal.guest_id)
  )
$$;

SELECT pg_temp.act_as('cecilia');
SELECT public.save_own_review_for_visit_v2(
  pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), 4::smallint, 4::smallint, 4::smallint, NULL, 'Gott'
);
SELECT pg_temp.act_as('bertil');
SELECT public.set_own_visit_participation_v1(pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), false);

-- Gustav var med på besöket men har sedan lämnat gruppen.
SELECT pg_temp.act_as_admin();
UPDATE public.memberships SET status = 'left', left_at = now()
WHERE group_id = pg_temp.uid('Vännerna') AND user_id = pg_temp.uid('gustav');
CREATE TEMP TABLE cecilia_review AS
SELECT id, review_model FROM public.reviews
WHERE visit_id = pg_temp.uid('Besöket') AND user_id = pg_temp.uid('cecilia');

SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  $$SELECT public.update_visit_v1(
    pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), DATE '2026-09-20', 'lunch',
    ARRAY[pg_temp.uid('anna'), pg_temp.uid('bertil')]
  )$$,
  'P0001',
  'En vald deltagare har själv markerat att hen inte var med',
  'registreraren kan inte lägga tillbaka någon som själv korrigerat bort sig'
);

-- Cecilia och den tidigare medlemmen Gustav tas bort som deltagare; första
-- gästen byter namn och den andra lämnas utanför listan.
SELECT public.update_visit_v1(
  pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), DATE '2026-09-21', 'middag',
  ARRAY[pg_temp.uid('anna')],
  _guests => jsonb_build_array(jsonb_build_object('id', pg_temp.uid('Gäst 1'), 'name', 'Gäst ett ändrad'))
);
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT array_agg((id, visited_on, meal_type)::text) FROM public.visits WHERE place_id = pg_temp.uid('Lunchstället')),
  ARRAY[(pg_temp.uid('Besöket'), DATE '2026-09-21', 'middag'::text)::text],
  'samma besök korrigeras och inget nytt skapas'
);
SELECT is(
  (SELECT array_agg(user_id) FROM public.visit_participants WHERE visit_id = pg_temp.uid('Besöket')),
  ARRAY[pg_temp.uid('anna')],
  'deltagarlistan ersätts, även för en tidigare medlem'
);
SELECT ok(
  (SELECT review.id = saved.id AND review.review_model = saved.review_model
   FROM public.reviews review, cecilia_review saved
   WHERE review.visit_id = pg_temp.uid('Besöket') AND review.user_id = pg_temp.uid('cecilia')),
  'omdömet från en borttagen deltagare ligger kvar med samma id och modell'
);
SELECT is(
  (SELECT display_name FROM public.visit_guests WHERE id = pg_temp.uid('Gäst 1')),
  'Gäst ett ändrad',
  'en gäst byter namn med behållet id'
);
SELECT ok(
  EXISTS (SELECT 1 FROM public.visit_guests WHERE id = pg_temp.uid('Gäst 2')),
  'en gäst som inte skickas med tas inte bort'
);

SELECT pg_temp.act_as('anna');
SELECT public.update_visit_v1(
  pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), DATE '2026-09-21', 'middag',
  ARRAY[pg_temp.uid('anna')],
  _guests => jsonb_build_array(jsonb_build_object('id', pg_temp.uid('Gäst 1'), 'name', 'Gäst ett ändrad')),
  _removed_guest_ids => ARRAY[pg_temp.uid('Gäst 2')]
);
SELECT pg_temp.act_as_admin();
SELECT ok(
  NOT EXISTS (SELECT 1 FROM public.visit_guests WHERE id = pg_temp.uid('Gäst 2')),
  'en gäst tas bort bara när den anges uttryckligen'
);

-- En gäst med pågående eller bekräftad medlemskoppling kan inte tas bort här.
CREATE TEMP TABLE links_before AS SELECT pg_temp.guests_and_links() AS snapshot;
GRANT SELECT ON links_before TO authenticated;
CREATE FUNCTION pg_temp.remove_guest(_guest text) RETURNS void LANGUAGE sql AS $$
  SELECT public.update_visit_v1(
    pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), DATE '2026-09-21', 'middag',
    ARRAY[pg_temp.uid('anna')],
    _guests => jsonb_build_array(jsonb_build_object('id', pg_temp.uid('Gäst 1'), 'name', 'Gäst ett ändrad')),
    _removed_guest_ids => ARRAY[pg_temp.uid(_guest)]
  )
$$;

SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  format('SELECT pg_temp.remove_guest(%L)', guest),
  'P0001',
  'En gäst med pågående eller bekräftad medlemskoppling kan inte tas bort här',
  format('en gäst med %s koppling kan inte tas bort', label)
)
FROM (VALUES ('Gäst 3', 'väntande'), ('Gäst 4', 'uppskjuten'), ('Gäst 5', 'bekräftad')) AS guest_case(guest, label);
SELECT pg_temp.act_as_admin();
SELECT is(pg_temp.guests_and_links(), (SELECT snapshot FROM links_before), 'gästerna och deras kopplingar ligger kvar');

SELECT pg_temp.act_as('anna');
SELECT pg_temp.remove_guest('Gäst 6');
SELECT pg_temp.act_as_admin();
SELECT is(
  pg_temp.guests_and_links()->'guests',
  '["Gäst ett ändrad", "Gäst tre", "Gäst fyra", "Gäst fem"]'::jsonb,
  'en gäst vars koppling avböjdes kan tas bort'
);

SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  $$SELECT public.update_visit_v1(
    pg_temp.uid('Vännerna'), pg_temp.uid('Besöket'), DATE '2026-09-21', 'middag',
    ARRAY[pg_temp.uid('anna')],
    _guests => jsonb_build_array(jsonb_build_object('id', pg_temp.uid('Gäst 1'), 'name', 'Gäst ett')),
    _removed_guest_ids => ARRAY[pg_temp.uid('Gäst 1')]
  )$$,
  'P0001',
  'Samma gäst kan inte både behållas och tas bort',
  'en gäst kan inte både behållas och tas bort'
);

SELECT * FROM finish();
ROLLBACK;
