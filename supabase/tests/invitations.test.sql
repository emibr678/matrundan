BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(30);

-- Inbjudningar till en grupp. Alla aktiva medlemmar får bjuda in, men bara
-- som vanlig medlem. En länk utan e-post kan användas av flera, en
-- e-postbunden länk av en person. En riktad inbjudan går till en person som
-- redan delar en aktiv grupp med avsändaren, och bara mottagaren kan svara.
-- Ägare och admin ser gruppens inbjudningar och kan återkalla alla; en vanlig
-- medlem återkallar bara sina egna.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_user('david');
SELECT pg_temp.create_user('erik');
SELECT pg_temp.create_user('frida');
SELECT pg_temp.create_user('gustav');
SELECT pg_temp.create_user('helga');
SELECT pg_temp.create_user('ivar');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil']);
-- Bertil delar Grannarna med Cecilia och Erik, och det arkiverade Arkivet med Ivar.
SELECT pg_temp.create_group('Grannarna', 'cecilia', ARRAY['bertil', 'erik']);
SELECT pg_temp.create_group('Arkivet', 'ivar', ARRAY['bertil']);
SELECT pg_temp.create_group('Gamla gänget', 'gustav');
UPDATE public.groups SET lifecycle_status = 'archived', archived_at = now(), archived_by = created_by
WHERE id IN (pg_temp.uid('Arkivet'), pg_temp.uid('Gamla gänget'));
-- Erik har raderat sitt konto men är kvar som medlem i historiken.
UPDATE public.profiles SET deleted_at = now() WHERE id = pg_temp.uid('erik');
INSERT INTO public.memberships (group_id, user_id, role, status)
VALUES (pg_temp.uid('Grannarna'), pg_temp.uid('frida'), 'member', 'active');
-- Helga har lämnat Vännerna.
INSERT INTO public.memberships (group_id, user_id, role, status, left_at)
VALUES (pg_temp.uid('Vännerna'), pg_temp.uid('helga'), 'member', 'left', now());

-- Klientrollen kan inte läsa inbjudningstabellen, så id:n sparas som
-- inställningar medan testet kör som administratör.
CREATE FUNCTION pg_temp.remember_invitation(_key text, _invited_by text, _invited_user text DEFAULT NULL)
RETURNS text
LANGUAGE sql
AS $$
  SELECT set_config('test.invitation_' || _key, id::text, true)
  FROM public.invitations
  WHERE group_id = pg_temp.uid('Vännerna')
    AND invited_by = pg_temp.uid(_invited_by)
    AND invited_user_id IS NOT DISTINCT FROM pg_temp.uid(_invited_user)
$$;

CREATE FUNCTION pg_temp.invitation(_key text)
RETURNS uuid
LANGUAGE sql
AS $$ SELECT current_setting('test.invitation_' || _key)::uuid $$;

CREATE FUNCTION pg_temp.revoked(_key text)
RETURNS boolean
LANGUAGE sql
AS $$ SELECT revoked_at IS NOT NULL FROM public.invitations WHERE id = pg_temp.invitation(_key) $$;

CREATE FUNCTION pg_temp.membership(_group text, _user text)
RETURNS text
LANGUAGE sql
AS $$
  SELECT role || ':' || status FROM public.memberships
  WHERE group_id = pg_temp.uid(_group) AND user_id = pg_temp.uid(_user)
$$;

-- Länkinbjudningar
SELECT pg_temp.act_as('bertil');
SELECT set_config(
  'test.link_token',
  public.create_group_invitation(pg_temp.uid('Vännerna'), NULL, 7) ->> 'token',
  true
);
SELECT pg_temp.act_as_admin();

SELECT is(
  (SELECT role || ':' || is_multi_use FROM public.invitations
   WHERE group_id = pg_temp.uid('Vännerna') AND invited_by = pg_temp.uid('bertil')),
  'member:true',
  'en vanlig medlem kan skapa en länk, och länken ger bara medlemsroll'
);

SELECT pg_temp.act_as('helga');
SELECT throws_ok(
  $$SELECT public.create_group_invitation(pg_temp.uid('Vännerna'), NULL, 7)$$,
  'P0001',
  'Du måste vara aktiv medlem i gruppen för att bjuda in',
  'en tidigare medlem kan inte skapa en länk'
);

SELECT pg_temp.act_as('gustav');
SELECT throws_ok(
  $$SELECT public.create_group_invitation(pg_temp.uid('Gamla gänget'), NULL, 7)$$,
  'P0001',
  'Gruppen är arkiverad och kan bara läsas',
  'en arkiverad grupp kan inte bjuda in'
);

-- Två personer går med via samma länk.
SELECT pg_temp.act_as('helga');
SELECT is(
  public.accept_group_invitation(current_setting('test.link_token')) ->> 'already',
  'false',
  'en tidigare medlem kan gå med igen via länken'
);
SELECT pg_temp.act_as('david');
SELECT public.accept_group_invitation(current_setting('test.link_token'));
SELECT pg_temp.act_as_admin();

SELECT is(
  ARRAY[pg_temp.membership('Vännerna', 'helga'), pg_temp.membership('Vännerna', 'david')],
  ARRAY['member:active', 'member:active'],
  'en länk utan e-post kan användas av flera och ger medlemsroll'
);

SELECT is(
  public.get_invitation_preview(current_setting('test.link_token')) ->> 'state',
  'valid',
  'länken förblir giltig efter att den använts'
);

SELECT is(
  (SELECT count(*)::int FROM public.activity
   WHERE group_id = pg_temp.uid('Vännerna') AND kind = 'member-joined'),
  2,
  'varje ny medlem loggas i gruppens aktivitet'
);

-- E-postbunden länk
SELECT pg_temp.act_as('anna');
SELECT set_config(
  'test.email_token',
  public.create_group_invitation(pg_temp.uid('Vännerna'), 'Frida@Example.invalid', 7) ->> 'token',
  true
);

SELECT pg_temp.act_as('gustav');
SELECT set_config('request.jwt.claims', '{"email":"gustav@example.invalid"}', true);
SELECT throws_ok(
  $$SELECT public.accept_group_invitation(current_setting('test.email_token'))$$,
  'P0001',
  'Inbjudan är knuten till en annan e-postadress',
  'en e-postbunden länk kan inte användas med en annan adress'
);

SELECT pg_temp.act_as('frida');
SELECT set_config('request.jwt.claims', '{"email":"frida@example.invalid"}', true);
SELECT public.accept_group_invitation(current_setting('test.email_token'));

SELECT pg_temp.act_as('gustav');
SELECT set_config('request.jwt.claims', '{"email":"frida@example.invalid"}', true);
SELECT throws_ok(
  $$SELECT public.accept_group_invitation(current_setting('test.email_token'))$$,
  'P0001',
  'Inbjudan är redan använd',
  'en e-postbunden länk kan bara användas en gång'
);
SELECT set_config('request.jwt.claims', '', true);

SELECT is(
  public.get_invitation_preview(current_setting('test.email_token')) ->> 'state',
  'accepted',
  'förhandsvisningen visar att e-postlänken är använd'
);

-- Riktade inbjudningar: Bertil kan bara välja bland dem han delar en aktiv
-- grupp med, och bara de som inte redan är medlemmar.
SELECT pg_temp.act_as('bertil');
SELECT is(
  (SELECT array_agg(display_name ORDER BY display_name)
   FROM public.list_group_invite_candidates(pg_temp.uid('Vännerna'))),
  ARRAY['cecilia'],
  'kandidaterna är personer i aktiva gemensamma grupper, utan raderade konton och befintliga medlemmar'
);

SELECT throws_ok(
  format('SELECT public.create_group_member_invitations(%L, ARRAY[%L]::uuid[])',
         pg_temp.uid('Vännerna'), pg_temp.uid('gustav')),
  'P0001',
  'En vald person kan inte bjudas in från dina grupper',
  'den som inte delar en grupp med avsändaren kan inte bjudas in'
);

SELECT throws_ok(
  format('SELECT public.create_group_member_invitations(%L, ARRAY[%L]::uuid[])',
         pg_temp.uid('Vännerna'), pg_temp.uid('erik')),
  'P0001',
  'En vald person kan inte bjudas in från dina grupper',
  'ett raderat konto kan inte bjudas in'
);

SELECT throws_ok(
  format('SELECT public.create_group_member_invitations(%L, ARRAY[%L]::uuid[])',
         pg_temp.uid('Vännerna'), pg_temp.uid('ivar')),
  'P0001',
  'En vald person kan inte bjudas in från dina grupper',
  'en arkiverad gemensam grupp räknas inte'
);

SELECT throws_ok(
  format('SELECT public.create_group_member_invitations(%L, ARRAY(SELECT gen_random_uuid() FROM generate_series(1, 26)))',
         pg_temp.uid('Vännerna')),
  'P0001',
  'Du kan bjuda in högst 25 personer åt gången',
  'högst 25 personer kan bjudas in åt gången'
);

SELECT is(
  public.create_group_member_invitations(
    pg_temp.uid('Vännerna'),
    ARRAY[pg_temp.uid('cecilia'), pg_temp.uid('cecilia'), pg_temp.uid('frida')]
  ),
  '{"created_count": 1, "already_pending_count": 0, "already_member_count": 1}'::jsonb,
  'samma person bjuds in en gång och befintliga medlemmar hoppas över'
);

SELECT pg_temp.act_as_admin();
SELECT pg_temp.remember_invitation('cecilia', 'bertil', 'cecilia');
SELECT is(
  (SELECT role || ':' || (token_hash IS NULL) FROM public.invitations
   WHERE id = pg_temp.invitation('cecilia')),
  'member:true',
  'en riktad inbjudan ger medlemsroll och har ingen länk'
);

-- Bara mottagaren ser och svarar på en riktad inbjudan.
SELECT pg_temp.act_as('frida');
SELECT is(
  (SELECT count(*)::int FROM public.list_my_group_invitations()),
  0,
  'en annan användare ser inte inbjudan'
);

SELECT throws_ok(
  format('SELECT public.accept_group_member_invitation(%L)', pg_temp.invitation('cecilia')),
  'P0001',
  'Inbjudan tillhör en annan användare',
  'en annan användare kan inte acceptera inbjudan'
);

SELECT throws_ok(
  format('SELECT public.decline_group_member_invitation(%L)', pg_temp.invitation('cecilia')),
  'P0001',
  'Inbjudan tillhör en annan användare',
  'en annan användare kan inte avböja inbjudan'
);

SELECT pg_temp.act_as('cecilia');
SELECT is(
  (SELECT array_agg(group_name) FROM public.list_my_group_invitations()),
  ARRAY['Vännerna'],
  'mottagaren ser sin inbjudan'
);

SELECT public.accept_group_member_invitation(pg_temp.invitation('cecilia'));
SELECT pg_temp.act_as_admin();
SELECT is(
  pg_temp.membership('Vännerna', 'cecilia'),
  'member:active',
  'mottagaren blir medlem när hon accepterar'
);

-- Återkallande. Anna (ägare) har en väntande inbjudan till Gustav.
SELECT pg_temp.act_as_admin();
INSERT INTO public.invitations (group_id, invited_user_id, role, invited_by, expires_at)
VALUES (pg_temp.uid('Vännerna'), pg_temp.uid('gustav'), 'member', pg_temp.uid('anna'), now() + interval '7 days');
SELECT pg_temp.remember_invitation('gustav', 'anna', 'gustav');
SELECT pg_temp.remember_invitation('bertils_link', 'bertil');

SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  format('SELECT public.revoke_group_invitation(%L)', pg_temp.invitation('gustav')),
  'P0001',
  'Du kan bara återkalla dina egna inbjudningar',
  'en vanlig medlem kan inte återkalla någon annans inbjudan'
);

SELECT is(
  (SELECT count(*)::int FROM public.list_group_invitations(pg_temp.uid('Vännerna'))),
  0,
  'en vanlig medlem ser inte gruppens inbjudningar'
);

SELECT public.revoke_group_invitation(pg_temp.invitation('bertils_link'));
SELECT pg_temp.act_as_admin();
SELECT ok(pg_temp.revoked('bertils_link'), 'en vanlig medlem kan återkalla sin egen inbjudan');

SELECT is(
  public.get_invitation_preview(current_setting('test.link_token')) ->> 'state',
  'revoked',
  'en återkallad länk kan inte längre användas'
);

SELECT pg_temp.act_as('anna');
SELECT ok(
  (SELECT count(*) > 0 FROM public.list_group_invitations(pg_temp.uid('Vännerna'))),
  'ägaren ser gruppens inbjudningar'
);
SELECT public.revoke_group_invitation(pg_temp.invitation('gustav'));
SELECT pg_temp.act_as_admin();
SELECT ok(pg_temp.revoked('gustav'), 'ägaren kan återkalla någon annans inbjudan');

-- När Erik lämnar Grannarna återkallas hans väntande inbjudningar där,
-- men inte Bertils.
INSERT INTO public.invitations (group_id, invited_user_id, role, invited_by, expires_at)
VALUES
  (pg_temp.uid('Grannarna'), pg_temp.uid('helga'), 'member', pg_temp.uid('bertil'), now() + interval '7 days'),
  (pg_temp.uid('Grannarna'), pg_temp.uid('gustav'), 'member', pg_temp.uid('erik'), now() + interval '7 days');
UPDATE public.memberships
SET status = 'left', left_at = now()
WHERE group_id = pg_temp.uid('Grannarna') AND user_id = pg_temp.uid('erik');

SELECT is(
  (SELECT jsonb_object_agg(inviter.display_name, invitation.revoked_at IS NOT NULL)
   FROM public.invitations invitation
   JOIN public.profiles inviter ON inviter.id = invitation.invited_by
   WHERE invitation.group_id = pg_temp.uid('Grannarna')
     AND invitation.invited_by IN (pg_temp.uid('erik'), pg_temp.uid('bertil'))),
  '{"erik": true, "bertil": false}'::jsonb,
  'den som lämnar gruppen får sina väntande inbjudningar återkallade, andras ligger kvar'
);

SELECT is(
  pg_temp.client_table_privileges('public.invitations'),
  ARRAY[]::text[],
  'klienten når inte inbjudningstabellen direkt'
);

SELECT * FROM finish();
ROLLBACK;
