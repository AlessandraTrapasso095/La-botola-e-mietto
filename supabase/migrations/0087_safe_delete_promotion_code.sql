CREATE OR REPLACE FUNCTION public.admin_delete_unused_promotion_code(
  p_promotion_code_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_id uuid;
BEGIN
  IF p_promotion_code_id IS NULL THEN
    RAISE EXCEPTION 'Codice promozionale non valido.';
  END IF;

  -- Blocca il codice durante il controllo:
  -- un checkout concorrente non può associargli un ordine.
  SELECT pc.id INTO v_id
  FROM public.promotion_codes pc
  WHERE pc.id = p_promotion_code_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Codice promozionale non trovato.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.orders o
    WHERE o.promotion_code_id = v_id
  ) THEN
    RAISE EXCEPTION
      'Questo codice è già associato a ordini e non può essere eliminato. Puoi disattivarlo.';
  END IF;

  DELETE FROM public.promotion_codes
  WHERE id = v_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Eliminazione non riuscita.';
  END IF;

  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION
  public.admin_delete_unused_promotion_code(uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.admin_delete_unused_promotion_code(uuid)
TO service_role;
