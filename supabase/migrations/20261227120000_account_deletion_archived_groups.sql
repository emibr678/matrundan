-- Kontoradering i arkiverade grupper (Issue #605).
--
-- Arkiverade grupper får bara läsas. Kontoraderingen måste ändå kunna städa
-- där: radera ensamgrupper och deras besök, ta bort favoriter, återkalla
-- inbjudningar, dölja kommentarer och anonymisera aktivitet. Utan undantag
-- stoppade arkivskyddet hela raderingen.
--
-- Undantaget gäller bara medan prepare_own_account_deletion kör, styrs av en
-- transaktionslokal flagga som funktionen själv sätter och släpper aldrig
-- igenom nya rader. Inga data ändras av migrationen.
BEGIN;

CREATE OR REPLACE FUNCTION public.enforce_group_writable() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE _group uuid;
BEGIN
 _group:=CASE WHEN TG_OP='DELETE' THEN OLD.group_id ELSE NEW.group_id END;
 IF _group IS NULL THEN RAISE EXCEPTION 'Gruppkoppling saknas'; END IF;
 -- Kontoraderingen städar befintliga rader, också i arkiverade grupper.
 IF TG_OP<>'INSERT' AND current_setting('matrundan.account_deletion',true)='on' THEN
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
 END IF;
 IF NOT public.group_is_active(_group) AND NOT private.place_merge_permits_v1(TG_RELID,
    CASE WHEN TG_OP<>'INSERT' THEN to_jsonb(OLD) END,CASE WHEN TG_OP<>'DELETE' THEN to_jsonb(NEW) END)
 THEN RAISE EXCEPTION 'Gruppen är arkiverad och kan bara läsas'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION public.enforce_group_writable() FROM PUBLIC,anon,authenticated;

-- Flaggan sätts tillsammans med ägarbytesflaggan, före första skrivningen,
-- och släpps tillsammans med den när städningen är klar.
DO $do$
DECLARE
  _source text;
  _patched text;
  _on constant text := 'PERFORM set_config(''matrundan.allow_owner_change'', ''on'', true);';
  _off constant text := 'PERFORM set_config(''matrundan.allow_owner_change'', ''off'', true);';
BEGIN
  SELECT pg_get_functiondef(to_regprocedure('public.prepare_own_account_deletion(jsonb,boolean)'))
  INTO _source;

  IF _source IS NULL THEN
    RAISE EXCEPTION 'prepare_own_account_deletion saknas';
  END IF;

  IF position('matrundan.account_deletion' IN _source) = 0 THEN
    IF array_length(string_to_array(_source, _on), 1) <> 2
       OR array_length(string_to_array(_source, _off), 1) <> 2 THEN
      RAISE EXCEPTION 'Kontoraderingen kunde inte utökas för arkiverade grupper';
    END IF;

    _patched := replace(
      replace(
        _source,
        _on,
        _on || E'\n  ' || 'PERFORM set_config(''matrundan.account_deletion'', ''on'', true);'
      ),
      _off,
      _off || E'\n  ' || 'PERFORM set_config(''matrundan.account_deletion'', ''off'', true);'
    );

    EXECUTE _patched;
  END IF;
END
$do$;

COMMIT;
