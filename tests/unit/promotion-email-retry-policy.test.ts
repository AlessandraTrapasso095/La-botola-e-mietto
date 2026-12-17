import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  sendProvider: vi.fn(),
  markSent: vi.fn(),
  markFailed: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/server/email/delivery-log", () => ({
  reserveEmailDelivery: mocks.reserve,
  markEmailDeliverySent: mocks.markSent,
  markEmailDeliveryFailed: mocks.markFailed,
}));

vi.mock("@/server/email/provider", () => ({
  sendEmailMessage: mocks.sendProvider,
}));

import { sendTrackedEmail } from "@/server/email/send";

const message = {
  to: "cliente@example.com",
  subject: "Promozione di prova",
  html: "<p>Test</p>",
  text: "Test",
};

function reservation(
  status: "pending" | "sent" | "failed",
  alreadyExists: boolean,
) {
  mocks.reserve.mockResolvedValue({
    id: "delivery-test",
    eventKey: "promo:test",
    status,
    alreadyExists,
  });
}

function send(retryFailed?: boolean) {
  return sendTrackedEmail({
    eventKey: "promo:test",
    eventType: "promotion.created",
    templateKey: "customer-promotion",
    message,
    ...(retryFailed === undefined ? {} : { retryFailed }),
  });
}

describe("Protezione invii promozionali", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.sendProvider.mockResolvedValue({
      providerMessageId: "provider-test",
    });

    mocks.markSent.mockResolvedValue(undefined);
    mocks.markFailed.mockResolvedValue(undefined);
  });

  it("blocca il reinvio di una email failed se retryFailed è false", async () => {
    reservation("failed", true);

    const result = await send(false);

    expect(result.sent).toBe(false);
    expect(result.duplicate).toBe(true);
    expect(mocks.sendProvider).not.toHaveBeenCalled();
    expect(mocks.markSent).not.toHaveBeenCalled();
    expect(mocks.markFailed).not.toHaveBeenCalled();
  });

  it("blocca una email pending già prenotata", async () => {
    reservation("pending", true);

    const result = await send(false);

    expect(result.sent).toBe(false);
    expect(result.duplicate).toBe(true);
    expect(mocks.sendProvider).not.toHaveBeenCalled();
  });

  it("blocca una email già inviata", async () => {
    reservation("sent", true);

    const result = await send(false);

    expect(result.sent).toBe(false);
    expect(result.duplicate).toBe(true);
    expect(mocks.sendProvider).not.toHaveBeenCalled();
  });

  it("consente un primo invio senza prenotazione precedente", async () => {
    reservation("pending", false);

    const result = await send(false);

    expect(result.sent).toBe(true);
    expect(mocks.sendProvider).toHaveBeenCalledTimes(1);
    expect(mocks.markSent).toHaveBeenCalledWith({
      deliveryId: "delivery-test",
      providerMessageId: "provider-test",
    });
  });

  it("conserva il comportamento originale per le altre email", async () => {
    reservation("failed", true);

    const result = await send();

    expect(result.sent).toBe(true);
    expect(mocks.sendProvider).toHaveBeenCalledTimes(1);
    expect(mocks.markSent).toHaveBeenCalledTimes(1);
  });
});
