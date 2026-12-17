import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transactionalConfig: vi.fn(),
  promotionConfig: vi.fn(),
  createTransport: vi.fn(),
  smtpSend: vi.fn(),
  smtpClose: vi.fn(),
  resendSend: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/server/email/config", () => ({
  getEmailConfiguration: mocks.transactionalConfig,
  getPromotionEmailConfiguration: mocks.promotionConfig,
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: mocks.createTransport,
  },
}));

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: mocks.resendSend };
  },
}));

import { sendEmailMessage } from "@/server/email/provider";

const recipient = "authorized@example.test";

const message = {
  to: recipient,
  subject: "Test promozione",
  html: "<p>Test</p>",
  text: "Test",
};

const smtp = {
  provider: "smtp",
  host: "smtp.example.test",
  port: 465,
  user: "sender@example.test",
  password: "fake-test-password",
  fromAddress: "sender@example.test",
  fromName: "Test",
  testRecipient: null,
};

describe("Isolamento SMTP promozioni", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");

    mocks.transactionalConfig.mockReturnValue({
      provider: "resend",
      apiKey: "fake-test-key",
      fromAddress: "orders@example.test",
      fromName: "Ordini",
    });

    mocks.promotionConfig.mockReturnValue({ ...smtp });

    mocks.createTransport.mockReturnValue({
      sendMail: mocks.smtpSend,
      close: mocks.smtpClose,
    });

    mocks.smtpSend.mockResolvedValue({
      messageId: "smtp-test-id",
      accepted: [recipient],
    });

    mocks.resendSend.mockResolvedValue({
      data: { id: "resend-test-id" },
      error: null,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("mantiene il provider transazionale esistente", async () => {
    const result = await sendEmailMessage(message);

    expect(result.providerMessageId).toBe("resend-test-id");
    expect(mocks.resendSend).toHaveBeenCalledTimes(1);
    expect(mocks.createTransport).not.toHaveBeenCalled();
    expect(mocks.promotionConfig).not.toHaveBeenCalled();
  });

  it("utilizza SMTP soltanto per il canale promozionale", async () => {
    const result = await sendEmailMessage(message, "promotion");

    expect(result.providerMessageId).toBe("smtp-test-id");
    expect(mocks.smtpSend).toHaveBeenCalledTimes(1);
    expect(mocks.smtpClose).toHaveBeenCalledTimes(1);
    expect(mocks.resendSend).not.toHaveBeenCalled();
    expect(mocks.transactionalConfig).not.toHaveBeenCalled();
  });

  it("blocca SMTP in sviluppo senza destinatario autorizzato", async () => {
    vi.stubEnv("NODE_ENV", "development");

    await expect(
      sendEmailMessage(message, "promotion"),
    ).rejects.toThrow("destinatario non autorizzato");

    expect(mocks.createTransport).not.toHaveBeenCalled();
  });

  it("blocca SMTP nelle preview senza destinatario autorizzato", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");

    await expect(
      sendEmailMessage(message, "promotion"),
    ).rejects.toThrow("destinatario non autorizzato");

    expect(mocks.createTransport).not.toHaveBeenCalled();
  });

  it("consente nelle preview il destinatario autorizzato", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");

    mocks.promotionConfig.mockReturnValue({
      ...smtp,
      testRecipient: recipient,
    });

    await sendEmailMessage(message, "promotion");

    expect(mocks.smtpSend).toHaveBeenCalledTimes(1);
  });

  it("blocca destinatari diversi anche in produzione con allowlist", async () => {
    mocks.promotionConfig.mockReturnValue({
      ...smtp,
      testRecipient: "another@example.test",
    });

    await expect(
      sendEmailMessage(message, "promotion"),
    ).rejects.toThrow("destinatario non autorizzato");

    expect(mocks.createTransport).not.toHaveBeenCalled();
  });

  it("non ripiega sul provider ordini se SMTP non e configurato", async () => {
    mocks.promotionConfig.mockReturnValue(null);

    await expect(
      sendEmailMessage(message, "promotion"),
    ).rejects.toThrow("Provider email non configurato");

    expect(mocks.resendSend).not.toHaveBeenCalled();
    expect(mocks.createTransport).not.toHaveBeenCalled();
  });

  it("chiude la connessione SMTP anche in caso di errore", async () => {
    mocks.smtpSend.mockRejectedValue(new Error("SMTP unavailable"));

    await expect(
      sendEmailMessage(message, "promotion"),
    ).rejects.toThrow("SMTP unavailable");

    expect(mocks.smtpClose).toHaveBeenCalledTimes(1);
    expect(mocks.resendSend).not.toHaveBeenCalled();
  });
});
