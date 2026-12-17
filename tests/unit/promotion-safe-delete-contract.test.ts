import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("cancellazione sicura delle promozioni", () => {
  const server = readFileSync(
    "src/server/admin/admin-promotion-codes.ts",
    "utf8",
  );

  const manager = readFileSync(
    "src/features/admin/admin-promotion-code-manager.tsx",
    "utf8",
  );

  const migration = readFileSync(
    "supabase/migrations/0087_safe_delete_promotion_code.sql",
    "utf8",
  );

  it("richiede i privilegi amministrativi prima della RPC", () => {
    const action = server.split(
      "export async function deleteAdminPromotionCode(",
    )[1];

    expect(action).toBeTruthy();
    expect(action).toContain("await requireAdmin()");
    expect(action).toContain(
      '"admin_delete_unused_promotion_code"',
    );
    expect(action).toContain("revalidatePath");
  });

  it("protegge gli ordini storici sul database", () => {
    expect(migration).toContain("FROM public.orders");
    expect(migration).toContain("FOR UPDATE");
    expect(migration).toContain("TO service_role");
  });

  it("richiede conferma esplicita nella UI", () => {
    expect(manager).toContain("requestDelete(promotionCode)");
    expect(manager).toContain("confirmDelete()");
    expect(manager).toContain("Elimina definitivamente");
    expect(manager).toContain("onConfirm={confirmDelete}");
    expect(manager).toContain("router.refresh()");
  });
});
