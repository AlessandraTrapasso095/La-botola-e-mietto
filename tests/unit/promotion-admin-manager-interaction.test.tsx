
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  activate: vi.fn(),
  search: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock("@/server/admin/admin-promotion-codes", () => ({
  safeCreateAdminPromotionCode: async (...args: unknown[]) => ({
    ok: true,
    data: await mocks.create(...args),
  }),
  safeUpdateAdminPromotionCode: async (...args: unknown[]) => ({
    ok: true,
    data: await mocks.update(...args),
  }),
  safeSetAdminPromotionCodeActive: async (...args: unknown[]) => ({
    ok: true,
    data: await mocks.activate(...args),
  }),
}));

vi.mock("@/server/admin/admin-promotion-recipients", () => ({
  searchPromotionRecipients: mocks.search,
}));

// Simuliamo soltanto la conferma, mantenendo reale
// l'intero componente amministrativo e il selettore.
vi.mock("@/features/admin/admin-confirm-dialog", () => ({
  AdminConfirmDialog: ({
    open,
    title,
    onConfirm,
    onCancel,
  }: {
    open: boolean;
    title: string;
    onConfirm: () => void;
    onCancel: () => void;
  }) =>
    open ? (
      <div role="alertdialog" aria-label={title}>
        <button type="button" onClick={onConfirm}>
          Conferma operazione
        </button>
        <button type="button" onClick={onCancel}>
          Annulla conferma
        </button>
      </div>
    ) : null,
}));

import { AdminPromotionCodeManager } from
  "@/features/admin/admin-promotion-code-manager";

const firstId = "11111111-1111-4111-8111-111111111111";
const secondId = "22222222-2222-4222-8222-222222222222";
const promotionId = "33333333-3333-4333-8333-333333333333";

const customers = [
  {
    id: firstId,
    firstName: "Cliente",
    lastName: "Uno",
    email: "uno@example.invalid",
    marketingConsent: true,
  },
  {
    id: secondId,
    firstName: "Cliente",
    lastName: "Due",
    email: "due@example.invalid",
    marketingConsent: false,
  },
];

const emailReport = {
  status: "completed" as const,
  eligible: 1,
  sent: 1,
  duplicate: 0,
  failed: 0,
};

const existingCode = {
  id: promotionId,
  code: "RISERVATO10",
  description: "Test riservato",
  discountType: "percentage" as const,
  discountValue: 10,
  currency: "EUR",
  minimumOrderGrossAmountMinor: 0,
  startsAt: null,
  endsAt: null,
  usageLimit: null,
  audienceScope: "selected" as const,
  recipientProfileIds: [firstId],
  usageCount: 0,
  paidUsageCount: 0,
  paidDiscountGrossAmountMinor: 0,
  isActive: true,
  createdAt: "2026-01-01T10:00:00Z",
  updatedAt: "2026-01-01T10:00:00Z",
};

function openCreate(): HTMLElement {
  const button = screen.getAllByRole("button")[0];

  if (!button) {
    throw new Error("Pulsante di creazione non trovato.");
  }

  return button;
}

async function selectCustomer(email: string) {
  const element = await screen.findByText(email);
  const label = element.closest("label");
  expect(label).not.toBeNull();

  const checkbox = within(label!).getByRole("checkbox");
  await userEvent.setup().click(checkbox);
}

describe("Finestra amministrativa promozioni", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.search.mockImplementation(async () => ({
      customers,
      totalCount: customers.length,
      page: 1,
      hasMore: false,
    }));

    mocks.create.mockResolvedValue({
      id: promotionId,
      email: emailReport,
    });

    mocks.update.mockResolvedValue({
      id: promotionId,
      email: emailReport,
    });
  });

  it("apre il codice con validità per tutti predefinita", async () => {
    const user = userEvent.setup();
    render(<AdminPromotionCodeManager promotionCodes={[]} />);

    await user.click(openCreate());

    const dialog = screen.getByRole("dialog", {
      name: "Nuovo codice",
    });

    expect(
      within(dialog).getByRole("radio", {
        name: /Valido per tutti/i,
      }),
    ).toBeChecked();

    expect(
      within(dialog).getByRole("radio", {
        name: /Valido per utenti selezionati/i,
      }),
    ).not.toBeChecked();
  });

  it("blocca il salvataggio senza clienti selezionati", async () => {
    const user = userEvent.setup();
    render(<AdminPromotionCodeManager promotionCodes={[]} />);

    await user.click(openCreate());

    const dialog = screen.getByRole("dialog");

    await user.type(
      within(dialog).getByRole("textbox", { name: "Codice" }),
      "TESTPROMO10",
    );

    await user.click(
      within(dialog).getByRole("radio", {
        name: /Valido per utenti selezionati/i,
      }),
    );

    await user.click(
      within(dialog).getByRole("button", {
        name: "Crea codice",
      }),
    );

    expect(
      await within(dialog).findByRole("alert"),
    ).toHaveTextContent("Seleziona almeno un cliente autorizzato.");

    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("salva solo i clienti scelti e mostra il report email", async () => {
    const user = userEvent.setup();
    render(<AdminPromotionCodeManager promotionCodes={[]} />);

    await user.click(openCreate());

    const dialog = screen.getByRole("dialog");

    await user.type(
      within(dialog).getByRole("textbox", { name: "Codice" }),
      "testpromo10",
    );

    await user.click(
      within(dialog).getByRole("radio", {
        name: /Valido per utenti selezionati/i,
      }),
    );

    await selectCustomer("uno@example.invalid");
    await selectCustomer("due@example.invalid");

    await user.click(
      within(dialog).getByRole("button", {
        name: "Crea codice",
      }),
    );

    await user.click(
      screen.getByRole("button", {
        name: "Conferma operazione",
      }),
    );

    await waitFor(() => {
      expect(mocks.create).toHaveBeenCalledTimes(1);
    });

    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "TESTPROMO10",
        audienceScope: "selected",
        recipientProfileIds: [firstId, secondId],
      }),
    );

    expect(
      await screen.findByText(/Email inviate: 1/),
    ).toBeInTheDocument();

    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("modifica i destinatari di un codice esistente", async () => {
    const user = userEvent.setup();

    render(
      <AdminPromotionCodeManager promotionCodes={[existingCode]} />,
    );

    await user.click(
      screen.getByRole("button", { name: /modifica/i }),
    );

    const dialog = screen.getByRole("dialog", {
      name: "Modifica RISERVATO10",
    });

    expect(
      within(dialog).getByRole("radio", {
        name: /Valido per utenti selezionati/i,
      }),
    ).toBeChecked();

    const first = await within(dialog).findByText(
      "uno@example.invalid",
    );

    const firstLabel = first.closest("label");
    expect(firstLabel).not.toBeNull();

    expect(
      within(firstLabel!).getByRole("checkbox"),
    ).toBeChecked();

    await selectCustomer("due@example.invalid");

    await user.click(
      within(firstLabel!).getByRole("checkbox"),
    );

    await user.click(
      within(dialog).getByRole("button", {
        name: "Salva modifiche",
      }),
    );

    await user.click(
      screen.getByRole("button", {
        name: "Conferma operazione",
      }),
    );

    await waitFor(() => {
      expect(mocks.update).toHaveBeenCalledTimes(1);
    });

    expect(mocks.update).toHaveBeenCalledWith(
      promotionId,
      expect.objectContaining({
        audienceScope: "selected",
        recipientProfileIds: [secondId],
      }),
    );
  });
});
