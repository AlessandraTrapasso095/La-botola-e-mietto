import "server-only";

import nodemailer from "nodemailer";
import { Resend } from "resend";

import type { EmailMessage, EmailSendResult } from "@/server/email/contracts";
import {
  getEmailConfiguration,
  getPromotionEmailConfiguration,
} from "@/server/email/config";

export function isEmailProviderConfigured() {
  return getEmailConfiguration() !== null;
}

export async function sendEmailMessage(
  message: EmailMessage,
  channel: "transactional" | "promotion" = "transactional",
): Promise<EmailSendResult> {
  const configuration =
    channel === "promotion"
      ? getPromotionEmailConfiguration()
      : getEmailConfiguration();

  if (!configuration) {
    throw new Error("Provider email non configurato.");
  }

  if (configuration.provider === "smtp") {
    if (
      process.env.NODE_ENV !== "production" ||
      (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") ||
      configuration.testRecipient
    ) {
      if (
        !configuration.testRecipient ||
        message.to.trim().toLowerCase() !== configuration.testRecipient
      ) {
        throw new Error(
          "Invio SMTP locale bloccato: destinatario non autorizzato.",
        );
      }
    }

    const transport = nodemailer.createTransport({
      host: configuration.host,
      port: configuration.port,
      secure: true,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
      auth: {
        user: configuration.user,
        pass: configuration.password,
      },
      tls: {
        minVersion: "TLSv1.2",
      },
    });

    try {
      const result = await transport.sendMail({
        from: {
          name: configuration.fromName,
          address: configuration.fromAddress,
        },
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
      });

      if (!result.messageId) {
        throw new Error("SMTP non ha restituito un identificativo.");
      }

      if (
        !Array.isArray(result.accepted) ||
        !result.accepted.some(
          (recipient) =>
            recipient.toLowerCase() === message.to.trim().toLowerCase(),
        )
      ) {
        throw new Error("Il server SMTP non ha accettato il destinatario.");
      }

      return {
        providerMessageId: result.messageId,
      };
    } finally {
      transport.close();
    }
  }

  const resend = new Resend(configuration.apiKey);

  const result = await resend.emails.send({
    from: `${configuration.fromName} <${configuration.fromAddress}>`,
    to: [message.to],
    subject: message.subject,
    html: message.html,
    text: message.text,
  });

  if (result.error) {
    throw new Error(result.error.message || "Invio email non riuscito.");
  }

  if (!result.data?.id) {
    throw new Error("Il provider email non ha restituito un identificativo.");
  }

  return {
    providerMessageId: result.data.id,
  };
}
