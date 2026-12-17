-- PROMO PERSONALIZZATE - STEP 3
-- Fondazione codici riservati ad account selezionati.
-- Nessuna modifica ai codici esistenti: default 'all'.

ALTER TABLE public.promotion_codes
  ADD COLUMN audience_scope text NOT NULL DEFAULT 'all';

ALTER TABLE public.promotion_codes
  ADD CONSTRAINT promotion_codes_audience_scope_check
  CHECK (audience_scope IN ('all', 'selected'));

CREATE TABLE public.promotion_code_recipients (
  promotion_code_id uuid NOT NULL
    REFERENCES public.promotion_codes(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL
    REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (promotion_code_id, profile_id)
);

CREATE INDEX promotion_code_recipients_profile_idx
  ON public.promotion_code_recipients(profile_id);

ALTER TABLE public.promotion_code_recipients
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.promotion_code_recipients
  FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, DELETE
  ON TABLE public.promotion_code_recipients
  TO service_role;

-- I controlli sull'account autorizzato saranno integrati
-- nelle funzioni SQL di anteprima e checkout.
-- Fino ad allora i codici riservati non devono essere
-- attivati né creati tramite il pannello amministratore.
