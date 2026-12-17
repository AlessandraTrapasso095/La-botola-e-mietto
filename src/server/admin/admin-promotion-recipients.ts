"use server";

import { z } from "zod";

import { getServerAdminUser } from "@/server/admin/admin-user";
import { createSupabaseAdminClient } from "@/server/supabase-admin";

const searchSchema = z.object({
  query: z.string().trim().max(120).default(""),
  page: z.number().int().min(1).max(10000).default(1),
});

export type PromotionRecipientCustomer = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  marketingConsent: boolean;
};

export type PromotionRecipientSearchResult = {
  customers: PromotionRecipientCustomer[];
  totalCount: number;
  page: number;
  hasMore: boolean;
};

const PAGE_SIZE = 30;

function escapeSearch(value: string) {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("%", "\\%")
    .replaceAll("_", "\\_")
    .replaceAll(",", "\\,")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)");
}

export async function searchPromotionRecipients(
  input: { query?: string; page?: number } = {},
): Promise<PromotionRecipientSearchResult> {
  const adminUser = await getServerAdminUser();

  if (!adminUser) {
    throw new Error("Accesso amministratore richiesto.");
  }

  const parsed = searchSchema.parse(input);
  const admin = createSupabaseAdminClient();

  const from = (parsed.page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  let request = admin
    .from("profiles")
    .select(
      "id,first_name,last_name,email,marketing_consent",
      { count: "exact" },
    )
    .eq("role", "customer")
    .is("deleted_at", null)
    .not("email", "is", null)
    .order("created_at", { ascending: false });

  if (parsed.query) {
    const term = escapeSearch(parsed.query);

    request = request.or(
      [
        `email.ilike.%${term}%`,
        `first_name.ilike.%${term}%`,
        `last_name.ilike.%${term}%`,
      ].join(","),
    );
  }

  const { data, error, count } = await request.range(from, to);

  if (error) {
    console.error("[promotion-recipients] ricerca fallita", {
      code: error.code,
    });

    throw new Error("Impossibile cercare i clienti. Riprova.");
  }

  const customers = (data ?? [])
    .filter(
      (customer) =>
        typeof customer.email === "string" &&
        customer.email.trim().length > 0,
    )
    .map((customer) => ({
      id: customer.id,
      firstName: customer.first_name ?? "",
      lastName: customer.last_name ?? "",
      email: customer.email!,
      marketingConsent: customer.marketing_consent === true,
    }));

  const totalCount = count ?? 0;

  return {
    customers,
    totalCount,
    page: parsed.page,
    hasMore: from + PAGE_SIZE < totalCount,
  };
}
