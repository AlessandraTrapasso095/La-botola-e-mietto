"use server";

import { sendPromotionCampaign } from "@/server/email/promotion";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerAdminUser } from "@/server/admin/admin-user";
import { createSupabaseAdminClient } from "@/server/supabase-admin";

export type AdminPromotionCodeDiscountType = "percentage" | "fixed";

export type AdminPromotionCode = {
  id: string;
  code: string;
  description: string | null;
  discountType: AdminPromotionCodeDiscountType;
  discountValue: number;
  currency: string;
  minimumOrderGrossAmountMinor: number;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  audienceScope: "all" | "selected";
  recipientProfileIds: string[];
  usageCount: number;
  paidUsageCount: number;
  paidDiscountGrossAmountMinor: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

const promotionCodeIdSchema = z.string().uuid();
const promotionCodeActiveSchema = z.boolean();

function parsePromotionCodeId(value: string) {
  const result = promotionCodeIdSchema.safeParse(value);

  if (!result.success) {
    throw new Error("Codice promozionale non valido.");
  }

  return result.data;
}

export type AdminPromotionCodeInput = {
  code: string;
  description?: string | null;
  discountType: AdminPromotionCodeDiscountType;
  discountValue: number;
  minimumOrderGrossAmountMinor?: number;
  startsAt?: string | null;
  endsAt?: string | null;
  usageLimit?: number | null;
  isActive?: boolean;
  audienceScope?: "all" | "selected";
  recipientProfileIds?: string[];
};

function normalizeNullableText(value: string | null | undefined) {
  const normalized = value?.trim();

  return normalized ? normalized : null;
}

function normalizeCode(value: string) {
  return value.trim().toUpperCase();
}

function normalizeDate(value: string | null | undefined) {
  const normalized = normalizeNullableText(value);

  if (!normalized) {
    return null;
  }

  const parsed = new Date(normalized);

  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Inserisci una data valida.");
  }

  return parsed.toISOString();
}

function validatePromotionCodeInput(input: AdminPromotionCodeInput) {
  const code = normalizeCode(input.code);

  if (code.length < 1 || code.length > 64) {
    throw new Error("Il codice deve contenere da 1 a 64 caratteri.");
  }

  if (input.discountType !== "percentage" && input.discountType !== "fixed") {
    throw new Error("Tipo di sconto non valido.");
  }

  if (!Number.isSafeInteger(input.discountValue) || input.discountValue <= 0) {
    throw new Error("Inserisci un valore di sconto valido.");
  }

  if (input.discountType === "percentage" && input.discountValue > 90) {
    throw new Error(
      "La percentuale di sconto deve essere compresa tra 1 e 90.",
    );
  }

  const minimumOrderGrossAmountMinor = input.minimumOrderGrossAmountMinor ?? 0;

  if (
    !Number.isSafeInteger(minimumOrderGrossAmountMinor) ||
    minimumOrderGrossAmountMinor < 0
  ) {
    throw new Error("L’importo minimo ordine non è valido.");
  }

  const usageLimit = input.usageLimit ?? null;

  if (
    usageLimit !== null &&
    (!Number.isSafeInteger(usageLimit) || usageLimit <= 0)
  ) {
    throw new Error(
      "Il limite di utilizzi deve essere un numero intero maggiore di zero.",
    );
  }

  const startsAt = normalizeDate(input.startsAt);
  const endsAt = normalizeDate(input.endsAt);

  if (
    startsAt &&
    endsAt &&
    new Date(endsAt).getTime() <= new Date(startsAt).getTime()
  ) {
    throw new Error(
      "La data di fine deve essere successiva alla data di inizio.",
    );
  }

  return {
    code,
    description: normalizeNullableText(input.description),
    discountType: input.discountType,
    discountValue: input.discountValue,
    minimumOrderGrossAmountMinor,
    startsAt,
    endsAt,
    usageLimit,
    isActive: input.isActive ?? true,
  };
}

function mapPromotionCodeError(error: { message: string; code?: string }) {
  if (
    error.code === "23505" ||
    error.message.toLowerCase().includes("duplicate")
  ) {
    return "Esiste già un codice promozionale con questo codice.";
  }

  console.error("[admin-promotion-code] operazione database fallita", {
    code: error.code,
  });

  return "Impossibile aggiornare il codice promozionale. Riprova.";
}

async function requireAdmin() {
  const adminUser = await getServerAdminUser();

  if (!adminUser) {
    throw new Error("Accesso amministratore richiesto.");
  }

  return adminUser;
}

function revalidatePromotionCodePaths() {
  revalidatePath("/admin/sconti");
  revalidatePath("/checkout");
}

export async function getAdminPromotionCodes(): Promise<AdminPromotionCode[]> {
  await requireAdmin();

  const admin = createSupabaseAdminClient();

  const codesResponse = await admin
    .from("promotion_codes")
    .select(
      `
        id,
        code,
        description,
        discount_type,
        discount_value,
        currency,
        minimum_order_gross_amount_minor,
        starts_at,
        ends_at,
        usage_limit,
        audience_scope,
        is_active,
        created_at,
        updated_at
      `,
    )
    .order("created_at", { ascending: false });

  if (codesResponse.error) {
    console.error("[admin-promotion-code] caricamento codici fallito", {
      code: codesResponse.error.code,
    });

    throw new Error("Impossibile caricare i codici promozionali. Riprova.");
  }

  const rows = codesResponse.data ?? [];
  const ids = rows.map((row) => row.id);

  const recipientsByPromotionCode = new Map<string, string[]>();

  if (ids.length > 0) {
    const response = await admin
      .from("promotion_code_recipients")
      .select("promotion_code_id,profile_id")
      .in("promotion_code_id", ids);

    if (response.error) {
      console.error("[admin-promotion-code] destinatari", {
        code: response.error.code,
      });
      throw new Error("Impossibile caricare i destinatari.");
    }

    for (const recipient of response.data ?? []) {
      const current =
        recipientsByPromotionCode.get(recipient.promotion_code_id) ?? [];

      current.push(recipient.profile_id);
      recipientsByPromotionCode.set(recipient.promotion_code_id, current);
    }
  }

  const usageCountByPromotionCode = new Map<string, number>();
  const paidUsageCountByPromotionCode = new Map<string, number>();
  const paidDiscountByPromotionCode = new Map<string, number>();

  if (ids.length > 0) {
    const usageResponse = await admin
      .from("orders")
      .select(
        "promotion_code_id,status,payment_status,discount_gross_amount_minor",
      )
      .in("promotion_code_id", ids)
      .neq("status", "cancelled")
      .in("payment_status", ["pending", "authorized", "paid"]);

    if (usageResponse.error) {
      console.error("[admin-promotion-code] caricamento utilizzi fallito", {
        code: usageResponse.error.code,
      });

      throw new Error(
        "Impossibile caricare gli utilizzi dei codici promozionali. Riprova.",
      );
    }

    for (const order of usageResponse.data ?? []) {
      if (!order.promotion_code_id) {
        continue;
      }

      usageCountByPromotionCode.set(
        order.promotion_code_id,
        (usageCountByPromotionCode.get(order.promotion_code_id) ?? 0) + 1,
      );

      if (order.payment_status === "paid") {
        paidUsageCountByPromotionCode.set(
          order.promotion_code_id,
          (paidUsageCountByPromotionCode.get(order.promotion_code_id) ?? 0) + 1,
        );

        paidDiscountByPromotionCode.set(
          order.promotion_code_id,
          (paidDiscountByPromotionCode.get(order.promotion_code_id) ?? 0) +
            Number(order.discount_gross_amount_minor ?? 0),
        );
      }
    }
  }

  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    description: row.description,
    discountType: row.discount_type as AdminPromotionCodeDiscountType,
    discountValue: Number(row.discount_value),
    currency: row.currency,
    minimumOrderGrossAmountMinor: Number(row.minimum_order_gross_amount_minor),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    usageLimit: row.usage_limit,
    audienceScope: row.audience_scope,
    recipientProfileIds: recipientsByPromotionCode.get(row.id) ?? [],
    usageCount: usageCountByPromotionCode.get(row.id) ?? 0,
    paidUsageCount: paidUsageCountByPromotionCode.get(row.id) ?? 0,
    paidDiscountGrossAmountMinor: paidDiscountByPromotionCode.get(row.id) ?? 0,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

function validatePromotionAudience(input: AdminPromotionCodeInput) {
  const audienceScope = input.audienceScope ?? "all";

  if (audienceScope !== "all" && audienceScope !== "selected") {
    throw new Error("Validità del codice non valida.");
  }

  if (audienceScope === "all") {
    return {
      audienceScope,
      recipientProfileIds: [] as string[],
    };
  }

  const rawIds = input.recipientProfileIds ?? [];

  if (!Array.isArray(rawIds) || rawIds.length > 10) {
    throw new Error("Seleziona al massimo 10 clienti per codice.");
  }

  const recipientProfileIds = [
    ...new Set(rawIds.map((id) => z.string().uuid().parse(id))),
  ];

  if (recipientProfileIds.length === 0) {
    throw new Error("Seleziona almeno un cliente autorizzato.");
  }

  return { audienceScope, recipientProfileIds };
}

function promotionAtomicSaveError(error: {
  message: string;
  code?: string;
}) {
  const allowedMessages = [
    "Seleziona almeno un cliente autorizzato.",
    "Uno o più clienti selezionati non sono validi.",
    "Troppi clienti selezionati.",
    "Codice promozionale non trovato.",
    "Validità del codice promozionale non valida.",
  ];

  const message = allowedMessages.find((value) =>
    error.message.includes(value),
  );

  return message ?? mapPromotionCodeError(error);
}

async function savePromotionCode(
  promotionCodeId: string | null,
  input: AdminPromotionCodeInput,
) {
  await requireAdmin();

  const normalized = validatePromotionCodeInput(input);
  const audience = validatePromotionAudience(input);
  const admin = createSupabaseAdminClient();

  const { data, error } = await admin.rpc(
    "save_admin_promotion_code",
    {
      p_promotion_code_id: promotionCodeId,
      p_code: normalized.code,
      p_description: normalized.description,
      p_discount_type: normalized.discountType,
      p_discount_value: normalized.discountValue,
      p_minimum_order_gross_amount_minor:
        normalized.minimumOrderGrossAmountMinor,
      p_starts_at: normalized.startsAt,
      p_ends_at: normalized.endsAt,
      p_usage_limit: normalized.usageLimit,
      p_is_active: normalized.isActive,
      p_audience_scope: audience.audienceScope,
      p_profile_ids: audience.recipientProfileIds,
    },
  );

  if (error) {
    throw new Error(promotionAtomicSaveError(error));
  }

  if (!data || typeof data !== "string") {
    throw new Error("Salvataggio codice promozionale non riuscito.");
  }

  revalidatePromotionCodePaths();

  let emailReport: {
    status: "not_requested" | "completed" | "error";
    eligible: number;
    sent: number;
    duplicate: number;
    failed: number;
  } = {
    status: "not_requested",
    eligible: 0,
    sent: 0,
    duplicate: 0,
    failed: 0,
  };

  // Invio diretto tramite il sistema email già utilizzato
  // dal negozio. Nessuna coda o pianificazione necessaria.
  if (audience.audienceScope === "selected" && normalized.isActive) {
    const now = Date.now();
    const starts = normalized.startsAt
      ? new Date(normalized.startsAt).getTime()
      : null;
    const ends = normalized.endsAt
      ? new Date(normalized.endsAt).getTime()
      : null;

    const currentlyValid =
      (starts === null || (Number.isFinite(starts) && starts <= now)) &&
      (ends === null || (Number.isFinite(ends) && ends > now));

    if (currentlyValid) {
      try {
        const outcome = await sendPromotionCampaign({
          campaignId: `promotion-code-${data}`,
          subject: "Un codice sconto riservato per te - La Botola e Mietto",
          title: "Un codice sconto per te!",
          intro: "abbiamo riservato uno sconto speciale al tuo account.",
          content:
            `Usa il codice ${normalized.code} durante il checkout. ` +
            "Questo codice è riservato al tuo account.",
          audience: {
            mode: "selected",
            profileIds: audience.recipientProfileIds,
          },
        });

        emailReport = {
          status: "completed",
          eligible: outcome.eligible,
          sent: outcome.sent,
          duplicate: outcome.duplicate,
          failed: outcome.failed,
        };

        if (outcome.failed > 0) {
          console.error("[promotion] alcuni invii non riusciti", {
            promotionCodeId: data,
            failed: outcome.failed,
          });
        }
      } catch {
        emailReport = {
          ...emailReport,
          status: "error",
        };

        // Il codice è già stato salvato: non annullarlo
        // per un problema successivo del servizio email.
        console.error("[promotion] invio email non riuscito", {
          promotionCodeId: data,
        });
      }
    }
  }

  return { id: data, email: emailReport };
}

export async function createAdminPromotionCode(
  input: AdminPromotionCodeInput,
) {
  return savePromotionCode(null, input);
}

export async function updateAdminPromotionCode(
  promotionCodeId: string,
  input: AdminPromotionCodeInput,
) {
  return savePromotionCode(parsePromotionCodeId(promotionCodeId), input);
}

export async function setAdminPromotionCodeActive(
  promotionCodeId: string,
  isActive: boolean,
) {
  await requireAdmin();

  const normalizedPromotionCodeId = parsePromotionCodeId(promotionCodeId);

  const normalizedIsActive = promotionCodeActiveSchema.parse(isActive);

  const admin = createSupabaseAdminClient();

  const { data, error } = await admin
    .from("promotion_codes")
    .update({
      is_active: normalizedIsActive,
      updated_at: new Date().toISOString(),
    })
    .eq("id", normalizedPromotionCodeId)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(mapPromotionCodeError(error));
  }

  if (!data) {
    throw new Error("Codice promozionale non trovato.");
  }

  revalidatePromotionCodePaths();

  return data.id;
}


export async function deleteAdminPromotionCode(
  promotionCodeId: string,
) {
  await requireAdmin();

  const normalizedId = parsePromotionCodeId(promotionCodeId);
  const admin = createSupabaseAdminClient();

  const { data, error } = await admin.rpc(
    "admin_delete_unused_promotion_code",
    {
      p_promotion_code_id: normalizedId,
    },
  );

  if (error) {
    throw new Error(
      error.message ||
        "Impossibile eliminare il codice promozionale.",
    );
  }

  if (data !== normalizedId) {
    throw new Error("Eliminazione del codice non confermata.");
  }

  revalidatePromotionCodePaths();
  revalidatePath("/");

  return data;
}


/**
 * Restituisce gli errori amministrativi attesi come dati
 * serializzabili, senza esporre eccezioni interne al client.
 */
async function promotionActionResult<T>(
  operation: () => Promise<T>,
): Promise<
  | { ok: true; data: T }
  | { ok: false; error: string }
> {
  try {
    return { ok: true, data: await operation() };
  } catch (caught) {
    const allowedMessages = new Set([
      "Accesso amministratore richiesto.",
      "Esiste già un codice promozionale con questo codice.",
      "Questo codice è già associato a ordini e non può essere eliminato. Puoi disattivarlo.",
      "Codice promozionale non trovato.",
      "Codice promozionale non valido.",
      "Seleziona almeno un cliente autorizzato.",
      "Uno o più clienti selezionati non sono validi.",
      "Troppi clienti selezionati.",
      "Seleziona al massimo 10 clienti per codice.",
      "Validità del codice promozionale non valida.",
      "Validità del codice non valida.",
      "Inserisci una data valida.",
      "Il codice deve contenere da 1 a 64 caratteri.",
      "Tipo di sconto non valido.",
      "Inserisci un valore di sconto valido.",
      "La percentuale di sconto deve essere compresa tra 1 e 90.",
      "L’importo minimo ordine non è valido.",
      "Il limite di utilizzi deve essere un numero intero maggiore di zero.",
      "La data di fine deve essere successiva alla data di inizio.",
    ]);

    if (
      caught instanceof Error &&
      allowedMessages.has(caught.message)
    ) {
      return { ok: false, error: caught.message };
    }

    console.error("[admin-promotion-code] operazione non completata");

    return {
      ok: false,
      error: "Non è stato possibile completare l’operazione. Riprova.",
    };
  }
}

export async function safeCreateAdminPromotionCode(
  input: AdminPromotionCodeInput,
) {
  return promotionActionResult(
    () => createAdminPromotionCode(input),
  );
}

export async function safeUpdateAdminPromotionCode(
  promotionCodeId: string,
  input: AdminPromotionCodeInput,
) {
  return promotionActionResult(
    () => updateAdminPromotionCode(promotionCodeId, input),
  );
}

export async function safeSetAdminPromotionCodeActive(
  promotionCodeId: string,
  isActive: boolean,
) {
  return promotionActionResult(
    () => setAdminPromotionCodeActive(promotionCodeId, isActive),
  );
}

export async function safeDeleteAdminPromotionCode(
  promotionCodeId: string,
) {
  return promotionActionResult(
    () => deleteAdminPromotionCode(promotionCodeId),
  );
}
