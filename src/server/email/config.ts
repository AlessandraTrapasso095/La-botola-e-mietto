import "server-only";

import { getServerEnvironment } from "@/server/env";

type BaseEmailConfiguration = {
  fromAddress: string;
  fromName: string;
};

export type EmailConfiguration =
  | (BaseEmailConfiguration & {
      provider: "resend";
      apiKey: string;
    })
  | (BaseEmailConfiguration & {
      provider: "smtp";
      host: string;
      port: 465;
      user: string;
      password: string;
      testRecipient: string | null;
    });

export function getEmailConfiguration(): EmailConfiguration | null {
  const environment = getServerEnvironment();

  const provider = environment.EMAIL_PROVIDER?.trim().toLowerCase();
  const fromAddress = environment.EMAIL_FROM_ADDRESS?.trim();
  const fromName = environment.EMAIL_FROM_NAME?.trim() || "La Botola e Mietto";

  if (!fromAddress) {
    return null;
  }

  if (provider === "resend") {
    const apiKey = environment.EMAIL_PROVIDER_API_KEY?.trim();

    if (!apiKey) {
      return null;
    }

    return {
      provider: "resend",
      apiKey,
      fromAddress,
      fromName,
    };
  }

  if (provider === "smtp") {
    const host = environment.SMTP_HOST?.trim();
    const user = environment.SMTP_USER?.trim();
    const password = environment.SMTP_PASSWORD;
    const port = environment.SMTP_PORT?.trim();

    if (!host || !user || !password || port !== "465") {
      return null;
    }

    return {
      provider: "smtp",
      host,
      port: 465,
      user,
      password,
      fromAddress,
      fromName,
      testRecipient: environment.EMAIL_TEST_RECIPIENT?.trim().toLowerCase() || null,
    };
  }

  return null;
}


export function getPromotionEmailConfiguration(): EmailConfiguration | null {
  const enabled =
    process.env.PROMOTION_EMAIL_PROVIDER?.trim().toLowerCase();

  if (!enabled) {
    return getEmailConfiguration();
  }

  if (enabled !== "smtp") {
    return null;
  }

  const host = process.env.PROMOTION_SMTP_HOST?.trim();
  const port = process.env.PROMOTION_SMTP_PORT?.trim();
  const user = process.env.PROMOTION_SMTP_USER?.trim();
  const password = process.env.PROMOTION_SMTP_PASSWORD;
  const fromAddress = process.env.PROMOTION_EMAIL_FROM_ADDRESS?.trim();
  const fromName =
    process.env.PROMOTION_EMAIL_FROM_NAME?.trim() || "La Botola e Mietto";

  if (!host || port !== "465" || !user || !password || !fromAddress) {
    return null;
  }

  return {
    provider: "smtp",
    host,
    port: 465,
    user,
    password,
    fromAddress,
    fromName,
    testRecipient:
      process.env.PROMOTION_EMAIL_TEST_RECIPIENT?.trim().toLowerCase() ||
      null,
  };
}
