-- PROMO PERSONALIZZATE - STEP 14
-- Richiede le migration 0084 e 0085.
-- Salvataggio atomico del codice e dei clienti autorizzati.
-- Accesso riservato esclusivamente al service_role.

CREATE OR REPLACE FUNCTION public.save_admin_promotion_code(
  p_promotion_code_id uuid,
  p_code text,
  p_description text,
  p_discount_type text,
  p_discount_value bigint,
  p_minimum_order_gross_amount_minor bigint,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_usage_limit integer,
  p_is_active boolean,
  p_audience_scope text,
  p_profile_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_profile_ids uuid[];
  v_valid_count integer;
BEGIN
  IF p_audience_scope NOT IN ('all', 'selected')
     OR p_audience_scope IS NULL THEN
    RAISE EXCEPTION
      'Validità del codice promozionale non valida.';
  END IF;

  -- Normalizzazione e rimozione duplicati.
  SELECT coalesce(array_agg(DISTINCT id), ARRAY[]::uuid[])
    INTO v_profile_ids
  FROM unnest(coalesce(p_profile_ids, ARRAY[]::uuid[])) AS id
  WHERE id IS NOT NULL;

  IF cardinality(v_profile_ids) > 10 THEN
    RAISE EXCEPTION 'Troppi clienti selezionati.';
  END IF;

  IF p_audience_scope = 'selected' THEN
    IF cardinality(v_profile_ids) = 0 THEN
      RAISE EXCEPTION 'Seleziona almeno un cliente autorizzato.';
    END IF;

    SELECT count(*)::integer
      INTO v_valid_count
    FROM public.profiles AS profile
    WHERE profile.id = ANY(v_profile_ids)
      AND profile.role = 'customer'
      AND profile.deleted_at IS NULL
      AND profile.email IS NOT NULL
      AND btrim(profile.email) <> '';

    IF v_valid_count <> cardinality(v_profile_ids) THEN
      RAISE EXCEPTION
        'Uno o più clienti selezionati non sono validi.';
    END IF;
  ELSE
    -- Per i codici pubblici non conserviamo destinatari.
    v_profile_ids := ARRAY[]::uuid[];
  END IF;

  IF p_promotion_code_id IS NULL THEN
    INSERT INTO public.promotion_codes (
      code,
      description,
      discount_type,
      discount_value,
      currency,
      minimum_order_gross_amount_minor,
      starts_at,
      ends_at,
      usage_limit,
      is_active,
      audience_scope
    )
    VALUES (
      p_code,
      p_description,
      p_discount_type,
      p_discount_value,
      'EUR',
      p_minimum_order_gross_amount_minor,
      p_starts_at,
      p_ends_at,
      p_usage_limit,
      p_is_active,
      p_audience_scope
    )
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.promotion_codes
    SET
      code = p_code,
      description = p_description,
      discount_type = p_discount_type,
      discount_value = p_discount_value,
      minimum_order_gross_amount_minor =
        p_minimum_order_gross_amount_minor,
      starts_at = p_starts_at,
      ends_at = p_ends_at,
      usage_limit = p_usage_limit,
      is_active = p_is_active,
      audience_scope = p_audience_scope,
      updated_at = now()
    WHERE id = p_promotion_code_id
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Codice promozionale non trovato.';
    END IF;
  END IF;

  -- La sostituzione dei destinatari avviene nella
  -- stessa transazione dell'inserimento/aggiornamento.
  DELETE FROM public.promotion_code_recipients
  WHERE promotion_code_id = v_id;

  IF p_audience_scope = 'selected' THEN
    INSERT INTO public.promotion_code_recipients (
      promotion_code_id,
      profile_id
    )
    SELECT v_id, unnest(v_profile_ids);
  END IF;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_admin_promotion_code(
  uuid, text, text, text, bigint, bigint,
  timestamptz, timestamptz, integer, boolean,
  text, uuid[]
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.save_admin_promotion_code(
  uuid, text, text, text, bigint, bigint,
  timestamptz, timestamptz, integer, boolean,
  text, uuid[]
) TO service_role;
