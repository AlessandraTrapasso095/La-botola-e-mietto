
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  sent: vi.fn(),
  failed: vi.fn(),
  send: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/server/email/delivery-log", () => ({
  reserveEmailDelivery: mocks.reserve,
  markEmailDeliverySent: mocks.sent,
  markEmailDeliveryFailed: mocks.failed,
}));

vi.mock("@/server/email/provider", () => ({
  sendEmailMessage: mocks.send,
}));

import { sendTrackedEmail } from "@/server/email/send";

const input = {
  eventKey: "promotion-code-test:cliente@example.invalid",
  eventType: "promotion.created" as const,
  templateKey: "customer-promotion" as const,
  retryFailed: false,
  message: {
    to: "cliente@example.invalid",
    subject: "Codice sconto riservato",
    html: "<p>Codice PROMO10</p>",
    text: "Codice PROMO10",
  },
};

describe("Promozioni: protezione email duplicate", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.reserve.mockResolvedValue({
      id: "delivery-test",
      alreadyExists: false,
      status: "pending",
    });

    mocks.sent.mockResolvedValue(undefined);
    mocks.failed.mockResolvedValue(undefined);

    mocks.send.mockResolvedValue({
      providerMessageId: "provider-test",
    });
  });

  it("primo invio: registra correttamente l'email", async () => {
    const result = await sendTrackedEmail(input);

    expect(result.sent).toBe(true);
    expect(result.duplicate).toBe(false);

    expect(mocks.send).toHaveBeenCalledTimes(1);

    expect(mocks.sent).toHaveBeenCalledWith({
      deliveryId: "delivery-test",
      providerMessageId: "provider-test",
    });

    expect(mocks.failed).not.toHaveBeenCalled();
  });

  it("secondo invio: non richiama il provider", async () => {
    mocks.reserve
      .mockResolvedValueOnce({
        id: "delivery-test",
        alreadyExists: false,
        status: "pending",
      })
      .mockResolvedValueOnce({
        id: "delivery-test",
        alreadyExists: true,
        status: "sent",
      });

    const first = await sendTrackedEmail(input);
    const second = await sendTrackedEmail(input);

    expect(first.sent).toBe(true);
    expect(second.sent).toBe(false);
    expect(second.duplicate).toBe(true);

    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.sent).toHaveBeenCalledTimes(1);
  });

  it("errore precedente: non tenta un nuovo invio automatico", async () => {
    mocks.reserve.mockResolvedValue({
      id: "delivery-failed",
      alreadyExists: true,
      status: "failed",
    });

    const result = await sendTrackedEmail(input);

    expect(result.sent).toBe(false);
    expect(result.duplicate).toBe(true);

    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.sent).not.toHaveBeenCalled();
  });

  it("errore del provider: registra il fallimento", async () => {
    mocks.send.mockRejectedValue(
      new Error("Provider simulato non disponibile"),
    );

    await expect(sendTrackedEmail(input)).rejects.toThrow(
      "Provider simulato non disponibile",
    );

    expect(mocks.failed).toHaveBeenCalledWith({
      deliveryId: "delivery-test",
      errorMessage: "Invio email non riuscito.",
    });

    expect(mocks.sent).not.toHaveBeenCalled();
  });
});
