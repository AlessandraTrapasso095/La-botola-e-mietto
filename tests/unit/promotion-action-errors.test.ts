import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  admin: vi.fn(),
  send: vi.fn(),
  revalidate: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidate,
}));

vi.mock("@/server/admin/admin-user", () => ({
  getServerAdminUser: mocks.admin,
}));

vi.mock("@/server/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: mocks.rpc,
  }),
}));

vi.mock("@/server/email/promotion", () => ({
  sendPromotionCampaign: mocks.send,
}));

import {
  safeCreateAdminPromotionCode,
  safeDeleteAdminPromotionCode,
  safeUpdateAdminPromotionCode,
  safeSetAdminPromotionCodeActive,
} from "@/server/admin/admin-promotion-codes";

const ID = "11111111-1111-4111-8111-111111111111";

const input = {
  code: "PROVA",
  discountType: "percentage" as const,
  discountValue: 10,
  audienceScope: "all" as const,
  isActive: true,
};

describe("Errori serializzabili promozioni", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.admin.mockResolvedValue({ id: "admin-test" });
    mocks.rpc.mockResolvedValue({
      data: ID,
      error: null,
    });
  });

  it("restituisce il messaggio per un codice duplicato", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: {
        code: "23505",
        message: "duplicate key",
      },
    });

    await expect(
      safeCreateAdminPromotionCode(input),
    ).resolves.toEqual({
      ok: false,
      error: "Esiste già un codice promozionale con questo codice.",
    });

    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("spiega perché un codice storico non è eliminabile", async () => {
    const message =
      "Questo codice è già associato a ordini e non può essere eliminato. Puoi disattivarlo.";

    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: "P0001", message },
    });

    await expect(
      safeDeleteAdminPromotionCode(ID),
    ).resolves.toEqual({
      ok: false,
      error: message,
    });

    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it("conferma l'eliminazione di un codice inutilizzato", async () => {
    await expect(
      safeDeleteAdminPromotionCode(ID),
    ).resolves.toEqual({
      ok: true,
      data: ID,
    });

    expect(mocks.rpc).toHaveBeenCalledWith(
      "admin_delete_unused_promotion_code",
      { p_promotion_code_id: ID },
    );
  });

  it("non espone errori tecnici del database", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: {
        code: "XX000",
        message: "INTERNAL_DATABASE_SECRET",
      },
    });

    await expect(
      safeDeleteAdminPromotionCode(ID),
    ).resolves.toEqual({
      ok: false,
      error: "Non è stato possibile completare l’operazione. Riprova.",
    });
  });

  it("mantiene il risultato del salvataggio riuscito", async () => {
    await expect(
      safeCreateAdminPromotionCode(input),
    ).resolves.toMatchObject({
      ok: true,
      data: {
        id: ID,
        email: { status: "not_requested" },
      },
    });
  });

  it("blocca tutte le operazioni senza amministratore", async () => {
    mocks.admin.mockResolvedValue(null);

    const results = await Promise.all([
      safeCreateAdminPromotionCode(input),
      safeUpdateAdminPromotionCode(ID, input),
      safeDeleteAdminPromotionCode(ID),
      safeSetAdminPromotionCodeActive(ID, false),
    ]);

    for (const result of results) {
      expect(result).toEqual({
        ok: false,
        error: "Accesso amministratore richiesto.",
      });
    }

    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });
});
