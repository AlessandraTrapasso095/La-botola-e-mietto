import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  type Customer = {
    id: string;
    email: string;
    first_name: string;
    last_name: string | null;
    role: string;
    marketing_consent: boolean;
    deleted_at: string | null;
  };

  return {
    customers: [] as Customer[],
    send: vi.fn(),
    eventKey: vi.fn(),
    message: vi.fn(),
    filters: [] as Array<[string, unknown]>,
  };
});

vi.mock("server-only", () => ({}));

vi.mock("@/server/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    from: (table: string) => {
      if (table !== "profiles") {
        throw new Error("Tabella inattesa: " + table);
      }

      let selected = [...mocks.customers];

      const query = {
        select: (_columns: string) => query,
        eq: (field: string, value: unknown) => {
          mocks.filters.push([field, value]);
          selected = selected.filter(
            (item) => item[field as keyof typeof item] === value,
          );
          return query;
        },
        is: (field: string, value: unknown) => {
          mocks.filters.push([field, value]);
          selected = selected.filter(
            (item) => item[field as keyof typeof item] === value,
          );
          return query;
        },
        in: (field: string, values: string[]) => {
          mocks.filters.push([field, values]);
          selected = selected.filter(
            (item) => values.includes(String(item[field as keyof typeof item])),
          );
          return query;
        },
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve({ data: selected, error: null }).then(resolve),
      };

      return query;
    },
  }),
}));

vi.mock("@/server/email/send", () => ({
  sendTrackedEmail: mocks.send,
}));

vi.mock("@/server/email/event-key", () => ({
  createEmailEventKey: mocks.eventKey,
}));

vi.mock("@/server/email/message", () => ({
  createBrandedEmailMessage: mocks.message,
}));

import { sendPromotionCampaign } from "@/server/email/promotion";

const customer = (
  id: string,
  consent: boolean,
  deletedAt: string | null = null,
) => ({
  id,
  email: `${id}@example.invalid`,
  first_name: id,
  last_name: null,
  role: "customer",
  marketing_consent: consent,
  deleted_at: deletedAt,
});

const campaign = {
  campaignId: "promotion-code-111",
  subject: "Sconto per te",
  title: "Uno sconto speciale",
  intro: "abbiamo uno sconto riservato.",
  content: "Usa il codice PROMO10.",
  audience: {
    mode: "selected" as const,
    profileIds: ["cliente1", "cliente2", "cliente3"],
  },
};

describe("Invio diretto promozioni riservate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.filters.length = 0;
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");

    mocks.customers = [
      customer("cliente1", true),
      customer("cliente2", false),
      customer("cliente3", true, "2026-01-01T00:00:00Z"),
    ];

    mocks.send.mockResolvedValue({
      sent: true,
      duplicate: false,
    });

    mocks.eventKey.mockImplementation(
      ({ entityId, recipient }: { entityId: string; recipient: string }) =>
        `${entityId}:${recipient}`,
    );

    mocks.message.mockImplementation((value: unknown) => value);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("invia solo al cliente selezionato con consenso valido", async () => {
    const result = await sendPromotionCampaign(campaign);

    expect(result).toEqual({
      eligible: 1,
      sent: 1,
      duplicate: 0,
      failed: 0,
    });

    expect(mocks.send).toHaveBeenCalledTimes(1);

    expect(mocks.filters).toContainEqual(["role", "customer"]);
    expect(mocks.filters).toContainEqual(["marketing_consent", true]);
    expect(mocks.filters).toContainEqual(["deleted_at", null]);
    expect(mocks.filters).toContainEqual([
      "id", ["cliente1", "cliente2", "cliente3"],
    ]);

    expect(mocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        retryFailed: false,
        eventType: "promotion.created",
        templateKey: "customer-promotion",
        eventKey: "promotion-code-111:cliente1@example.invalid",
      }),
    );
  });

  it("non invia email senza destinatari con consenso", async () => {
    mocks.customers = [customer("cliente2", false)];

    await expect(sendPromotionCampaign(campaign)).rejects.toThrow(
      "Nessuno dei destinatari selezionati",
    );

    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("riconosce una comunicazione già registrata come duplicata", async () => {
    mocks.send.mockResolvedValue({
      sent: false,
      duplicate: true,
    });

    const result = await sendPromotionCampaign(campaign);

    expect(result.duplicate).toBe(1);
    expect(result.sent).toBe(0);
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it("registra gli errori senza fermare l'intera campagna", async () => {
    mocks.customers = [
      customer("cliente1", true),
      customer("cliente4", true),
    ];

    mocks.send
      .mockRejectedValueOnce(new Error("Provider simulato non disponibile"))
      .mockResolvedValueOnce({ sent: true, duplicate: false });

    const result = await sendPromotionCampaign({
      ...campaign,
      audience: {
        mode: "selected",
        profileIds: ["cliente1", "cliente4"],
      },
    });

    expect(result).toEqual({
      eligible: 2,
      sent: 1,
      duplicate: 0,
      failed: 1,
    });

    expect(mocks.send).toHaveBeenCalledTimes(2);
  });

  it("non accetta una selezione vuota", async () => {
    await expect(
      sendPromotionCampaign({
        ...campaign,
        audience: { mode: "selected", profileIds: [] },
      }),
    ).rejects.toThrow("Seleziona almeno un destinatario.");

    expect(mocks.send).not.toHaveBeenCalled();
  });
});
