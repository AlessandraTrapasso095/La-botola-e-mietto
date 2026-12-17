-- PROMO PERSONALIZZATE - STEP 5
-- Dipende dalla migration 0084.
--
-- La funzione legacy rifiuta i codici riservati.
-- La nuova funzione account-specifica li verifica.
-- Il checkout applica il controllo prima di creare l'ordine.
-- Nessuna modifica alle formule economiche.

create or replace function public.validate_promotion_code(
  p_code text,
  p_subtotal_gross_amount_minor bigint,
  p_currency text default 'EUR'
)
returns table (
  promotion_code_id uuid,
  promotion_code text,
  discount_type text,
  discount_value bigint,
  discount_gross_amount_minor bigint,
  minimum_order_gross_amount_minor bigint,
  usage_limit integer,
  usage_count bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_normalized_code text;
  v_promotion public.promotion_codes%rowtype;
  v_usage_count bigint;
  v_discount_gross_amount_minor bigint;
begin
  v_normalized_code := upper(btrim(coalesce(p_code, '')));

  if v_normalized_code = '' then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non valido.';
  end if;

  if char_length(v_normalized_code) > 64 then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non valido.';
  end if;

  if p_subtotal_gross_amount_minor is null
    or p_subtotal_gross_amount_minor <= 0 then
    raise exception using
      errcode = '22023',
      message = 'Subtotale ordine non valido.';
  end if;

  if p_currency is null
    or upper(btrim(p_currency)) <> 'EUR' then
    raise exception using
      errcode = '22023',
      message = 'Valuta non supportata.';
  end if;

  select promotion.*
  into v_promotion
  from public.promotion_codes as promotion
  where promotion.code = v_normalized_code
  limit 1;

  if v_promotion.id is null then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non valido.';
  end if;

  
  -- I codici riservati richiedono la funzione account-specifica.
  if v_promotion.audience_scope = 'selected' then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non valido per questo account.';
  end if;

  if not v_promotion.is_active then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non attivo.';
  end if;

  if v_promotion.starts_at is not null
    and v_promotion.starts_at > now() then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non ancora valido.';
  end if;

  if v_promotion.ends_at is not null
    and v_promotion.ends_at <= now() then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale scaduto.';
  end if;

  if upper(v_promotion.currency) <> upper(btrim(p_currency)) then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non valido per questa valuta.';
  end if;

  if p_subtotal_gross_amount_minor <
    v_promotion.minimum_order_gross_amount_minor then
    raise exception using
      errcode = 'P0001',
      message = 'Importo minimo ordine non raggiunto per questo codice promozionale.';
  end if;

  select count(*)::bigint
  into v_usage_count
  from public.orders as existing_order
  where existing_order.promotion_code_id = v_promotion.id
    and existing_order.status <> 'cancelled'
    and existing_order.payment_status in (
      'pending',
      'authorized',
      'paid'
    );

  if v_promotion.usage_limit is not null
    and v_usage_count >= v_promotion.usage_limit then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non più disponibile.';
  end if;

  if v_promotion.discount_type = 'percentage' then
    v_discount_gross_amount_minor :=
      round(
        p_subtotal_gross_amount_minor::numeric
        * v_promotion.discount_value::numeric
        / 100
      )::bigint;

  elsif v_promotion.discount_type = 'fixed' then
    v_discount_gross_amount_minor :=
      least(
        v_promotion.discount_value,
        p_subtotal_gross_amount_minor
      );

  else
    raise exception using
      errcode = 'P0001',
      message = 'Configurazione codice promozionale non valida.';
  end if;

  if v_discount_gross_amount_minor <= 0 then
    raise exception using
      errcode = 'P0001',
      message = 'Il codice promozionale non genera uno sconto valido.';
  end if;

  return query
  select
    v_promotion.id,
    v_promotion.code,
    v_promotion.discount_type,
    v_promotion.discount_value,
    v_discount_gross_amount_minor,
    v_promotion.minimum_order_gross_amount_minor,
    v_promotion.usage_limit,
    v_usage_count;
end;
$$;

create or replace function public.validate_account_promotion_code(
  p_code text,
  p_subtotal_gross_amount_minor bigint,
  p_currency text default 'EUR',
  p_profile_id uuid default null
)
returns table (
  promotion_code_id uuid,
  promotion_code text,
  discount_type text,
  discount_value bigint,
  discount_gross_amount_minor bigint,
  minimum_order_gross_amount_minor bigint,
  usage_limit integer,
  usage_count bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_normalized_code text;
  v_promotion public.promotion_codes%rowtype;
  v_usage_count bigint;
  v_discount_gross_amount_minor bigint;
begin
  v_normalized_code := upper(btrim(coalesce(p_code, '')));

  if v_normalized_code = '' then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non valido.';
  end if;

  if char_length(v_normalized_code) > 64 then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non valido.';
  end if;

  if p_subtotal_gross_amount_minor is null
    or p_subtotal_gross_amount_minor <= 0 then
    raise exception using
      errcode = '22023',
      message = 'Subtotale ordine non valido.';
  end if;

  if p_currency is null
    or upper(btrim(p_currency)) <> 'EUR' then
    raise exception using
      errcode = '22023',
      message = 'Valuta non supportata.';
  end if;

  select promotion.*
  into v_promotion
  from public.promotion_codes as promotion
  where promotion.code = v_normalized_code
  limit 1;

  if v_promotion.id is null then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non valido.';
  end if;

  
  -- Il profilo viene fornito dal server dopo la verifica
  -- dell'identità autenticata, mai dal browser direttamente.
  if v_promotion.audience_scope = 'selected' and not exists (
    select 1
    from public.promotion_code_recipients as recipient
    inner join public.profiles as customer
      on customer.id = recipient.profile_id
    where recipient.promotion_code_id = v_promotion.id
      and recipient.profile_id = p_profile_id
      and customer.role = 'customer'
      and customer.deleted_at is null
  ) then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non valido per questo account.';
  end if;

  if not v_promotion.is_active then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non attivo.';
  end if;

  if v_promotion.starts_at is not null
    and v_promotion.starts_at > now() then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non ancora valido.';
  end if;

  if v_promotion.ends_at is not null
    and v_promotion.ends_at <= now() then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale scaduto.';
  end if;

  if upper(v_promotion.currency) <> upper(btrim(p_currency)) then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non valido per questa valuta.';
  end if;

  if p_subtotal_gross_amount_minor <
    v_promotion.minimum_order_gross_amount_minor then
    raise exception using
      errcode = 'P0001',
      message = 'Importo minimo ordine non raggiunto per questo codice promozionale.';
  end if;

  select count(*)::bigint
  into v_usage_count
  from public.orders as existing_order
  where existing_order.promotion_code_id = v_promotion.id
    and existing_order.status <> 'cancelled'
    and existing_order.payment_status in (
      'pending',
      'authorized',
      'paid'
    );

  if v_promotion.usage_limit is not null
    and v_usage_count >= v_promotion.usage_limit then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non più disponibile.';
  end if;

  if v_promotion.discount_type = 'percentage' then
    v_discount_gross_amount_minor :=
      round(
        p_subtotal_gross_amount_minor::numeric
        * v_promotion.discount_value::numeric
        / 100
      )::bigint;

  elsif v_promotion.discount_type = 'fixed' then
    v_discount_gross_amount_minor :=
      least(
        v_promotion.discount_value,
        p_subtotal_gross_amount_minor
      );

  else
    raise exception using
      errcode = 'P0001',
      message = 'Configurazione codice promozionale non valida.';
  end if;

  if v_discount_gross_amount_minor <= 0 then
    raise exception using
      errcode = 'P0001',
      message = 'Il codice promozionale non genera uno sconto valido.';
  end if;

  return query
  select
    v_promotion.id,
    v_promotion.code,
    v_promotion.discount_type,
    v_promotion.discount_value,
    v_discount_gross_amount_minor,
    v_promotion.minimum_order_gross_amount_minor,
    v_promotion.usage_limit,
    v_usage_count;
end;
$$;

-- Soltanto il server può eseguire l'anteprima account-specifica.
REVOKE ALL ON FUNCTION
  public.validate_account_promotion_code(
    text, bigint, text, uuid
  )
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.validate_account_promotion_code(
    text, bigint, text, uuid
  )
  TO service_role;

create or replace function public.checkout_account_cart(
  p_shipping_address_id uuid,
  p_billing_address_id uuid,
  p_shipping_method public.shipping_method,
  p_payment_method public.payment_method,
  p_promotion_code text default null
)
returns table (
  order_id uuid,
  order_number text,
  order_status public.order_status,
  payment_status public.payment_status,
  shipping_method public.shipping_method,
  payment_method public.payment_method,
  subtotal_net_amount_minor bigint,
  vat_amount_minor bigint,
  shipping_gross_amount_minor bigint,
  promotion_code text,
  discount_gross_amount_minor bigint,
  total_gross_amount_minor bigint,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_cart_id uuid;
  v_order_id uuid;
  v_order_number text;
  v_shipping_address jsonb;
  v_billing_address jsonb;
  v_cart_item_count integer;
  v_valid_item_count integer;
  v_subtotal_net_amount_minor bigint;
  v_vat_amount_minor bigint;
  v_subtotal_gross_amount_minor bigint;
  v_shipping_gross_amount_minor bigint;
  v_total_gross_amount_minor bigint;

  v_normalized_promotion_code text;
  v_promotion public.promotion_codes%rowtype;
  v_promotion_usage_count bigint := 0;
  v_discount_gross_amount_minor bigint := 0;
  v_discount_net_amount_minor bigint := 0;
  v_discount_vat_amount_minor bigint := 0;

  v_created_at timestamptz;
  v_shipping_country_code text;
  v_effective_shipping_method public.shipping_method;
begin
  v_profile_id := auth.uid();

  if v_profile_id is null then
    raise exception using
      errcode = '42501',
      message = 'Accesso richiesto.';
  end if;

  if p_shipping_method is null then
    raise exception using
      errcode = '22023',
      message = 'Metodo di spedizione non valido.';
  end if;

  if p_payment_method is null then
    raise exception using
      errcode = '22023',
      message = 'Metodo di pagamento non valido.';
  end if;

  select
    jsonb_build_object(
      'id', address.id,
      'type', address.type,
      'label', address.label,
      'firstName', address.first_name,
      'lastName', address.last_name,
      'company', address.company,
      'street', address.street,
      'streetNumber', address.street_number,
      'line2', address.line2,
      'postalCode', address.postal_code,
      'city', address.city,
      'province', address.province,
      'countryCode', address.country_code,
      'phone', address.phone
    )
  into v_billing_address
  from public.addresses as address
  where address.id = p_billing_address_id
    and address.profile_id = v_profile_id
    and address.type in ('billing', 'shipping')
    and address.deleted_at is null;

  if v_billing_address is null then
    raise exception using
      errcode = 'P0001',
      message = 'Indirizzo di fatturazione non valido.';
  end if;

  if p_shipping_method <> 'store_pickup' then
    select
      jsonb_build_object(
        'id', address.id,
        'type', address.type,
        'label', address.label,
      'firstName', address.first_name,
      'lastName', address.last_name,
      'company', address.company,
        'street', address.street,
      'streetNumber', address.street_number,
        'line2', address.line2,
        'postalCode', address.postal_code,
        'city', address.city,
        'province', address.province,
        'countryCode', address.country_code
      )
    into v_shipping_address
    from public.addresses as address
    where address.id = p_shipping_address_id
      and address.profile_id = v_profile_id
      and address.type = 'shipping'
      and address.deleted_at is null;

    if v_shipping_address is null then
      raise exception using
        errcode = 'P0001',
        message = 'Indirizzo di spedizione non valido.';
    end if;
  else
    v_shipping_address := jsonb_build_object(
      'id', null,
      'type', 'shipping',
      'label', 'Ritiro in negozio',
      'firstName', 'La Botola',
      'lastName', 'e Mietto',
      'company', 'Mietto Giuliano',
      'street', 'Via Stradona',
      'streetNumber', '27',
      'line2', 'Ritiro in negozio',
      'postalCode', '35010',
      'city', 'Campo San Martino',
      'province', 'PD',
      'countryCode', 'IT',
      'phone', '+39 348 260 7738',
      'storePickup', true
    );
  end if;

  /*
   * Il corriere effettivo viene determinato dal server
   * in base al Paese dell'indirizzo.
   *
   * Italia -> TNT
   * Estero -> FedEx
   * Ritiro -> store_pickup
   */
  if p_shipping_method = 'store_pickup' then
    v_effective_shipping_method := 'store_pickup';
    v_shipping_country_code := 'IT';
  else
    v_shipping_country_code :=
      upper(
        coalesce(
          v_shipping_address ->> 'countryCode',
          ''
        )
      );

    if v_shipping_country_code = '' then
      raise exception using
        errcode = 'P0001',
        message = 'Paese di spedizione non valido.';
    end if;

    /*
     * La Botola e Mietto spedisce esclusivamente nei 29 Paesi
     * appartenenti allo spazio Schengen.
     *
     * Questa allowlist viene applicata anche nel database come
     * defense in depth: non ci affidiamo soltanto alla validazione
     * dell'indirizzo eseguita dall'applicazione.
     */
    if v_shipping_country_code not in (
      'AT',
      'BE',
      'BG',
      'CH',
      'CZ',
      'DE',
      'DK',
      'EE',
      'ES',
      'FI',
      'FR',
      'GR',
      'HR',
      'HU',
      'IS',
      'IT',
      'LI',
      'LT',
      'LU',
      'LV',
      'MT',
      'NL',
      'NO',
      'PL',
      'PT',
      'RO',
      'SE',
      'SI',
      'SK'
    ) then
      raise exception using
        errcode = 'P0001',
        message = 'Paese di spedizione non supportato.';
    end if;

    if v_shipping_country_code = 'IT' then
      v_effective_shipping_method := 'tnt';
    else
      v_effective_shipping_method := 'fedex';
    end if;
  end if;

  select cart.id
  into v_cart_id
  from public.carts as cart
  where cart.profile_id = v_profile_id
    and cart.status = 'active'
  for update;

  if v_cart_id is null then
    raise exception using
      errcode = 'P0001',
      message = 'Carrello vuoto.';
  end if;

  if exists (
    select 1
    from public.orders as existing_order
    where existing_order.source_cart_id = v_cart_id
      and existing_order.status <> 'cancelled'
      and existing_order.payment_status in ('pending', 'authorized', 'paid')
  ) then
    return query
    select
      existing_order.id,
      existing_order.order_number,
      existing_order.status,
      existing_order.payment_status,
      existing_order.shipping_method,
      existing_order.payment_method,
      existing_order.subtotal_net_amount_minor,
      existing_order.vat_amount_minor,
      existing_order.shipping_gross_amount_minor,
      existing_order.promotion_code,
      existing_order.discount_gross_amount_minor,
      existing_order.total_gross_amount_minor,
      existing_order.created_at
    from public.orders as existing_order
    where existing_order.source_cart_id = v_cart_id
      and existing_order.status <> 'cancelled'
      and existing_order.payment_status in ('pending', 'authorized', 'paid')
    order by existing_order.created_at desc
    limit 1;

    return;
  end if;

  select count(*)::integer
  into v_cart_item_count
  from public.cart_items
  where cart_id = v_cart_id;

  if v_cart_item_count = 0 then
    raise exception using
      errcode = 'P0001',
      message = 'Carrello vuoto.';
  end if;

  perform inventory.product_id
  from public.inventory as inventory
  inner join public.cart_items as cart_item
    on cart_item.product_id = inventory.product_id
  where cart_item.cart_id = v_cart_id
  for update of inventory;

  with valid_lines as (
    select
      cart_item.product_id,
      cart_item.quantity,
      coalesce(
        active_offer.promotional_net_amount_minor,
        current_price.net_amount_minor
      )::bigint as unit_net_amount_minor,
      current_price.vat_rate_basis_points,
      (
        coalesce(
          active_offer.promotional_net_amount_minor,
          current_price.net_amount_minor
        ) +
        (
          coalesce(
            active_offer.promotional_net_amount_minor,
            current_price.net_amount_minor
          ) * current_price.vat_rate_basis_points + 5000
        ) / 10000
      )::bigint as unit_gross_amount_minor
    from public.cart_items as cart_item
    inner join public.products as product
      on product.id = cart_item.product_id
     and product.status = 'active'
     and product.deleted_at is null
    inner join public.inventory as inventory
      on inventory.product_id = product.id
     and inventory.available_quantity >= cart_item.quantity
    inner join lateral (
      select
        price.net_amount_minor,
        price.vat_rate_basis_points
      from public.prices as price
      where price.product_id = product.id
        and price.currency = 'EUR'
        and price.valid_from <= now()
        and (
          price.valid_to is null
          or price.valid_to > now()
        )
      order by price.valid_from desc
      limit 1
    ) as current_price on true
    left join lateral (
      select offer.promotional_net_amount_minor
      from public.offers as offer
      where offer.product_id = product.id
        and offer.is_active
        and offer.promotional_net_amount_minor is not null
        and (
          offer.starts_at is null
          or offer.starts_at <= now()
        )
        and (
          offer.ends_at is null
          or offer.ends_at > now()
        )
      order by
        offer.starts_at desc nulls last,
        offer.created_at desc
      limit 1
    ) as active_offer on true
    where cart_item.cart_id = v_cart_id
  )
  select
    count(*)::integer,
    coalesce(
      sum(unit_net_amount_minor * quantity),
      0
    )::bigint,
    coalesce(
      sum(
        (
          unit_gross_amount_minor -
          unit_net_amount_minor
        ) * quantity
      ),
      0
    )::bigint,
    coalesce(
      sum(unit_gross_amount_minor * quantity),
      0
    )::bigint
  into
    v_valid_item_count,
    v_subtotal_net_amount_minor,
    v_vat_amount_minor,
    v_subtotal_gross_amount_minor
  from valid_lines;

  if v_valid_item_count <> v_cart_item_count then
    raise exception using
      errcode = 'P0001',
      message = 'Uno o più prodotti non sono più disponibili nella quantità richiesta.';
  end if;

  /*
   * CODICE PROMOZIONALE
   *
   * La riga viene bloccata fino alla conclusione della transazione.
   * In questo modo due checkout concorrenti non possono oltrepassare
   * usage_limit.
   *
   * La soglia per la spedizione gratuita continua a essere determinata
   * sul subtotale prodotti precedente al codice promozionale.
   */
  v_normalized_promotion_code :=
    upper(btrim(coalesce(p_promotion_code, '')));

  if v_normalized_promotion_code <> '' then
    if char_length(v_normalized_promotion_code) > 64 then
      raise exception using
        errcode = 'P0001',
        message = 'Codice promozionale non valido.';
    end if;

    select promotion.*
    into v_promotion
    from public.promotion_codes as promotion
    where promotion.code = v_normalized_promotion_code
    for update;

    if v_promotion.id is null then
      raise exception using
        errcode = 'P0001',
        message = 'Codice promozionale non valido.';
    end if;

    
  -- Verifica obbligatoria all'interno della transazione ordine.
  if v_promotion.audience_scope = 'selected' and not exists (
    select 1
    from public.promotion_code_recipients as recipient
    inner join public.profiles as customer
      on customer.id = recipient.profile_id
    where recipient.promotion_code_id = v_promotion.id
      and recipient.profile_id = v_profile_id
      and customer.role = 'customer'
      and customer.deleted_at is null
  ) then
    raise exception using
      errcode = 'P0001',
      message = 'Codice promozionale non valido per questo account.';
  end if;

  if not v_promotion.is_active then
      raise exception using
        errcode = 'P0001',
        message = 'Codice promozionale non attivo.';
    end if;

    if v_promotion.starts_at is not null
      and v_promotion.starts_at > now() then
      raise exception using
        errcode = 'P0001',
        message = 'Codice promozionale non ancora valido.';
    end if;

    if v_promotion.ends_at is not null
      and v_promotion.ends_at <= now() then
      raise exception using
        errcode = 'P0001',
        message = 'Codice promozionale scaduto.';
    end if;

    if v_promotion.currency <> 'EUR' then
      raise exception using
        errcode = 'P0001',
        message = 'Codice promozionale non valido per questa valuta.';
    end if;

    if v_subtotal_gross_amount_minor <
      v_promotion.minimum_order_gross_amount_minor then
      raise exception using
        errcode = 'P0001',
        message = 'Importo minimo ordine non raggiunto per questo codice promozionale.';
    end if;

    select count(*)::bigint
    into v_promotion_usage_count
    from public.orders as existing_promotion_order
    where existing_promotion_order.promotion_code_id = v_promotion.id
      and existing_promotion_order.status <> 'cancelled'
      and existing_promotion_order.payment_status in (
        'pending',
        'authorized',
        'paid'
      );

    if v_promotion.usage_limit is not null
      and v_promotion_usage_count >= v_promotion.usage_limit then
      raise exception using
        errcode = 'P0001',
        message = 'Codice promozionale non più disponibile.';
    end if;

    if v_promotion.discount_type = 'percentage' then
      v_discount_gross_amount_minor :=
        round(
          v_subtotal_gross_amount_minor::numeric
          * v_promotion.discount_value::numeric
          / 100
        )::bigint;

    elsif v_promotion.discount_type = 'fixed' then
      v_discount_gross_amount_minor :=
        least(
          v_promotion.discount_value,
          v_subtotal_gross_amount_minor
        );

    else
      raise exception using
        errcode = 'P0001',
        message = 'Configurazione codice promozionale non valida.';
    end if;

    if v_discount_gross_amount_minor <= 0 then
      raise exception using
        errcode = 'P0001',
        message = 'Il codice promozionale non genera uno sconto valido.';
    end if;

    /*
     * Ripartizione proporzionale del lordo scontato tra imponibile e IVA.
     * Mantiene sempre:
     *
     * discount_gross =
     *   discount_net + discount_vat
     */
    v_discount_net_amount_minor :=
      round(
        v_discount_gross_amount_minor::numeric
        * v_subtotal_net_amount_minor::numeric
        / v_subtotal_gross_amount_minor::numeric
      )::bigint;

    v_discount_net_amount_minor :=
      least(
        v_discount_net_amount_minor,
        v_subtotal_net_amount_minor
      );

    v_discount_vat_amount_minor :=
      v_discount_gross_amount_minor -
      v_discount_net_amount_minor;
  end if;

  if v_effective_shipping_method = 'store_pickup' then
    v_shipping_gross_amount_minor := 0;

  elsif v_effective_shipping_method = 'tnt'
    and v_subtotal_gross_amount_minor >= 10000 then
    v_shipping_gross_amount_minor := 0;

  elsif v_effective_shipping_method = 'tnt' then
    v_shipping_gross_amount_minor := 990;

  else
    -- Spedizioni internazionali FedEx:
    -- nessuna soglia gratuita.
    v_shipping_gross_amount_minor := 2290;
  end if;

  v_total_gross_amount_minor :=
    v_subtotal_gross_amount_minor -
    v_discount_gross_amount_minor +
    v_shipping_gross_amount_minor;

  /*
   * Il flusso attuale di pagamento presuppone un importo positivo.
   * Non creiamo quindi ordini completamente gratuiti tramite coupon.
   *
   * Se rimane da pagare anche solo la spedizione, il checkout è valido.
   */
  if v_total_gross_amount_minor <= 0 then
    raise exception using
      errcode = 'P0001',
      message = 'Il codice promozionale non può azzerare completamente l’importo dell’ordine.';
  end if;

  v_order_id := gen_random_uuid();

  v_order_number :=
    'LBM-' ||
    to_char(clock_timestamp(), 'YYYYMMDD') ||
    '-' ||
    lpad(
      nextval('public.order_number_sequence')::text,
      6,
      '0'
    );

  insert into public.orders (
    id,
    order_number,
    profile_id,
    status,
    payment_status,
    currency,
    subtotal_net_amount_minor,
    vat_amount_minor,
    shipping_gross_amount_minor,
    promotion_code_id,
    promotion_code,
    promotion_discount_type,
    promotion_discount_value,
    discount_net_amount_minor,
    discount_vat_amount_minor,
    discount_gross_amount_minor,
    total_gross_amount_minor,
    shipping_address,
    billing_address,
    shipping_method,
    payment_method,
    source_cart_id
  )
  values (
    v_order_id,
    v_order_number,
    v_profile_id,
    'received',
    'pending',
    'EUR',
    v_subtotal_net_amount_minor,
    v_vat_amount_minor,
    v_shipping_gross_amount_minor,
    case
      when v_normalized_promotion_code <> ''
      then v_promotion.id
      else null
    end,
    case
      when v_normalized_promotion_code <> ''
      then v_promotion.code
      else null
    end,
    case
      when v_normalized_promotion_code <> ''
      then v_promotion.discount_type
      else null
    end,
    case
      when v_normalized_promotion_code <> ''
      then v_promotion.discount_value
      else null
    end,
    v_discount_net_amount_minor,
    v_discount_vat_amount_minor,
    v_discount_gross_amount_minor,
    v_total_gross_amount_minor,
    v_shipping_address,
    v_billing_address,
    v_effective_shipping_method,
    p_payment_method,
    v_cart_id
  )
  returning public.orders.created_at
  into v_created_at;

  insert into public.order_items (
    order_id,
    product_id,
    product_code,
    product_name,
    quantity,
    unit_net_amount_minor,
    vat_rate_basis_points,
    unit_gross_amount_minor,
    line_gross_amount_minor
  )
  select
    v_order_id,
    product.id,
    product.code,
    product.name,
    cart_item.quantity,
    coalesce(
      active_offer.promotional_net_amount_minor,
      current_price.net_amount_minor
    )::bigint,
    current_price.vat_rate_basis_points,
    (
      coalesce(
        active_offer.promotional_net_amount_minor,
        current_price.net_amount_minor
      ) +
      (
        coalesce(
          active_offer.promotional_net_amount_minor,
          current_price.net_amount_minor
        ) * current_price.vat_rate_basis_points + 5000
      ) / 10000
    )::bigint,
    (
      (
        coalesce(
          active_offer.promotional_net_amount_minor,
          current_price.net_amount_minor
        ) +
        (
          coalesce(
            active_offer.promotional_net_amount_minor,
            current_price.net_amount_minor
          ) * current_price.vat_rate_basis_points + 5000
        ) / 10000
      ) * cart_item.quantity
    )::bigint
  from public.cart_items as cart_item
  inner join public.products as product
    on product.id = cart_item.product_id
  inner join lateral (
    select
      price.net_amount_minor,
      price.vat_rate_basis_points
    from public.prices as price
    where price.product_id = product.id
      and price.currency = 'EUR'
      and price.valid_from <= now()
      and (
        price.valid_to is null
        or price.valid_to > now()
      )
    order by price.valid_from desc
    limit 1
  ) as current_price on true
  left join lateral (
    select offer.promotional_net_amount_minor
    from public.offers as offer
    where offer.product_id = product.id
      and offer.is_active
      and offer.promotional_net_amount_minor is not null
      and (
        offer.starts_at is null
        or offer.starts_at <= now()
      )
      and (
        offer.ends_at is null
        or offer.ends_at > now()
      )
    order by
      offer.starts_at desc nulls last,
      offer.created_at desc
    limit 1
  ) as active_offer on true
  where cart_item.cart_id = v_cart_id;

  update public.inventory as inventory
  set
    reserved_quantity =
      inventory.reserved_quantity + cart_item.quantity,
    updated_at = now()
  from public.cart_items as cart_item
  where cart_item.cart_id = v_cart_id
    and inventory.product_id = cart_item.product_id;

  if p_payment_method = 'bank_transfer' then
    delete from public.cart_items
    where cart_id = v_cart_id;

    update public.carts
    set
      status = 'converted',
      updated_at = now()
    where id = v_cart_id;
  end if;

  return query
  select
    created_order.id,
    created_order.order_number,
    created_order.status,
    created_order.payment_status,
    created_order.shipping_method,
    created_order.payment_method,
    created_order.subtotal_net_amount_minor,
    created_order.vat_amount_minor,
    created_order.shipping_gross_amount_minor,
    created_order.promotion_code,
    created_order.discount_gross_amount_minor,
    created_order.total_gross_amount_minor,
    created_order.created_at
  from public.orders as created_order
  where created_order.id = v_order_id;
end;
$$;

-- Si mantengono le autorizzazioni già presenti
-- sulla funzione checkout_account_cart.
