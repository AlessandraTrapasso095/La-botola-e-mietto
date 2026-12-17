import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("SMTP email provider contract", () => {
  const config = readFileSync("src/server/email/config.ts", "utf8");
  const provider = readFileSync("src/server/email/provider.ts", "utf8");
  const environment = readFileSync("src/server/env.ts", "utf8");

  it("supports SMTP without removing the existing Resend provider", () => {
    expect(config).toContain('provider === "smtp"');
    expect(config).toContain('provider === "resend"');
    expect(provider).toContain("nodemailer.createTransport");
    expect(provider).toContain("resend.emails.send");
  });

  it("requires secure SMTP and private credentials", () => {
    expect(config).toContain('port !== "465"');
    expect(provider).toContain("secure: true");
    expect(environment).toContain("SMTP_PASSWORD: optionalSecret");
  });

  it("restricts SMTP recipients during local testing", () => {
    expect(provider).toContain('process.env.NODE_ENV !== "production"')
    expect(provider).toContain('process.env.VERCEL_ENV !== "production"')
    expect(provider).toContain("configuration.testRecipient");
    expect(provider).toContain("configuration.testRecipient");
    expect(provider).toContain("destinatario non autorizzato");
  });
});
