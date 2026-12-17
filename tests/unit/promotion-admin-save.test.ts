import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  send: vi.fn(),
  revalidate: vi.fn(),
  admin: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidate,
}));
vi.mock("@/server/admin/admin-user", () => ({
  getServerAdminUser: mocks.admin,
}));
vi.mock("@/server/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc }),
}));
vi.mock("@/server/email/promotion", () => ({
  sendPromotionCampaign: mocks.send,
}));

import {
  createAdminPromotionCode,
  updateAdminPromotionCode,
} from "@/server/admin/admin-promotion-codes";

const PROMO_ID = "11111111-1111-4111-8111-111111111111";
const CUSTOMER_ID = "22222222-2222-4222-8222-222222222222";

const input = {
  code: "PROMO10",
  discountType: "percentage" as const,
  discountValue: 10,
  isActive: true,
  audienceScope: "selected" as const,
  recipientProfileIds: [CUSTOMER_ID],
};

describe("Salvataggio codici promozionali e email", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.admin.mockResolvedValue({ id: "admin-test" });
    mocks.rpc.mockResolvedValue({ data: PROMO_ID, error: null });
    mocks.send.mockResolvedValue({
      eligible: 1,
      sent: 1,
      duplicate: 0,
      failed: 0,
    });
  });

  it("salva prima di inviare la comunicazione", async () => {
    await createAdminPromotionCode(input);

    expect(mocks.rpc).toHaveBeenCalledWith(
      "save_admin_promotion_code",
      expect.objectContaining({
        p_promotion_code_id: null,
        p_audience_scope: "selected",
        p_profile_ids: [CUSTOMER_ID],
      }),
    );

    expect(mocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        campaignId: `promotion-code-${PROMO_ID}`,
        audience: {
          mode: "selected",
          profileIds: [CUSTOMER_ID],
        },
      }),
    );

    const saveOrder = mocks.rpc.mock.invocationCallOrder[0];
    const emailOrder = mocks.send.mock.invocationCallOrder[0];

    expect(saveOrder).toBeDefined();
    expect(emailOrder).toBeDefined();

    expect(saveOrder!).toBeLessThan(emailOrder!);
  });

  it("restituisce il riepilogo degli invii a Sofia", async () => {
    mocks.send.mockResolvedValue({
      eligible: 3,
      sent: 2,
      duplicate: 1,
      failed: 0,
    });

    const result = await createAdminPromotionCode(input);

    expect(result).toEqual({
      id: PROMO_ID,
      email: {
        status: "completed",
        eligible: 3,
        sent: 2,
        duplicate: 1,
        failed: 0,
      },
    });
  });

  it("conferma il salvataggio senza invii per codici pubblici", async () => {
    const result = await createAdminPromotionCode({
      ...input,
      audienceScope: "all",
      recipientProfileIds: [],
    });

    expect(result.email.status).toBe("not_requested");
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("non invia email per codici validi per tutti", async () => {
    await createAdminPromotionCode({
      ...input,
      audienceScope: "all",
      recipientProfileIds: [],
    });

    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("non invia email per codici disattivati", async () => {
    await createAdminPromotionCode({ ...input, isActive: false });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("non invia email per codici con inizio futuro", async () => {
    await createAdminPromotionCode({
      ...input,
      startsAt: "2099-01-01T00:00:00.000Z",
    });

    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("mantiene la stessa campagna durante le modifiche", async () => {
    await updateAdminPromotionCode(PROMO_ID, input);

    expect(mocks.rpc).toHaveBeenCalledWith(
      "save_admin_promotion_code",
      expect.objectContaining({
        p_promotion_code_id: PROMO_ID,
      }),
    );

    expect(mocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        campaignId: `promotion-code-${PROMO_ID}`,
      }),
    );
  });

  it("non invia email quando il database rifiuta il salvataggio", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: "Errore simulato", code: "XX000" },
    });

    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      await expect(createAdminPromotionCode(input)).rejects.toThrow();
      expect(mocks.send).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("conserva il salvataggio se il servizio email fallisce", async () => {
    mocks.send.mockRejectedValue(new Error("Errore simulato"));

    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      await expect(createAdminPromotionCode(input))
        .resolves.toMatchObject({
          id: PROMO_ID,
          email: { status: "error" },
        });

      expect(mocks.rpc).toHaveBeenCalledTimes(1);
      expect(mocks.send).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  it("blocca il salvataggio senza amministratore", async () => {
    mocks.admin.mockResolvedValue(null);

    await expect(createAdminPromotionCode(input))
      .rejects.toThrow("Accesso amministratore richiesto.");

    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });
});
