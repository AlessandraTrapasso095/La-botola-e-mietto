
import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  search: vi.fn(),
}));

vi.mock("@/server/admin/admin-promotion-recipients", () => ({
  searchPromotionRecipients: mocks.search,
}));

import { PromotionRecipientSelector } from
  "@/features/admin/promotion-recipient-selector";

const customers = Array.from({ length: 12 }, (_, i) => ({
  id: `cliente-${i + 1}`,
  firstName: `Cliente${i + 1}`,
  lastName: "Test",
  email: `cliente${i + 1}@example.invalid`,
  marketingConsent: i !== 1,
}));

function Harness() {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  return (
    <div>
      <PromotionRecipientSelector
        selectedIds={selectedIds}
        onChange={setSelectedIds}
      />
      <output data-testid="selected-ids">
        {selectedIds.join(",")}
      </output>
    </div>
  );
}

function checkbox(email: string) {
  return screen.getByRole("checkbox", {
    name: new RegExp(email.replace(".", "\\."), "i"),
  });
}

describe("Selettore clienti promozioni", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.search.mockImplementation(async ({
      query = "",
      page = 1,
    }: {
      query?: string;
      page?: number;
    }) => {
      const filtered = customers.filter((customer) =>
        [
          customer.firstName,
          customer.lastName,
          customer.email,
        ].some((value) =>
          value.toLowerCase().includes(query.toLowerCase()),
        ),
      );

      const pageSize = 10;
      const from = (page - 1) * pageSize;

      return {
        customers: filtered.slice(from, from + pageSize),
        totalCount: filtered.length,
        page,
        hasMore: from + pageSize < filtered.length,
      };
    });
  });

  it("carica i clienti e segnala il consenso marketing", async () => {
    render(<Harness />);

    expect(
      await screen.findByText("cliente1@example.invalid"),
    ).toBeInTheDocument();

    expect(
      screen.getByText("Nessun consenso email marketing"),
    ).toBeInTheDocument();

    expect(screen.getByText("0/10 selezionati")).toBeInTheDocument();
    expect(mocks.search).toHaveBeenCalledWith({
      query: "",
      page: 1,
    });
  });

  it("seleziona e deseleziona un cliente", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const target = await screen.findByText("cliente1@example.invalid");
    const label = target.closest("label");

    expect(label).not.toBeNull();

    const input = within(label!).getByRole("checkbox");

    await user.click(input);

    expect(input).toBeChecked();
    expect(screen.getByText("1/10 selezionati")).toBeInTheDocument();

    await user.click(input);

    expect(input).not.toBeChecked();
    expect(screen.getByText("0/10 selezionati")).toBeInTheDocument();
  });

  it("mantiene la selezione dopo una ricerca differente", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await screen.findByText("cliente1@example.invalid");

    await user.click(
      checkbox("cliente1@example.invalid"),
    );

    const search = screen.getByRole("searchbox", {
      name: "Cerca clienti registrati",
    });

    await user.type(search, "cliente12");

    await user.click(
      screen.getByRole("button", { name: "Cerca" }),
    );

    await screen.findByText("cliente12@example.invalid");

    expect(
      screen.getByTestId("selected-ids"),
    ).toHaveTextContent("cliente-1");

    await user.click(
      checkbox("cliente12@example.invalid"),
    );

    expect(screen.getByText("2/10 selezionati")).toBeInTheDocument();

    await user.clear(search);
    await user.click(
      screen.getByRole("button", { name: "Cerca" }),
    );

    await waitFor(() => {
      expect(checkbox("cliente1@example.invalid")).toBeChecked();
    });

    expect(
      screen.getByTestId("selected-ids"),
    ).toHaveTextContent("cliente-12");
  });

  it("impedisce di selezionare più di 10 clienti", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await screen.findByText("cliente1@example.invalid");

    for (let i = 1; i <= 10; i++) {
      await user.click(
        checkbox(`cliente${i}@example.invalid`),
      );
    }

    expect(screen.getByText("10/10 selezionati")).toBeInTheDocument();

    const selected = screen.getByTestId("selected-ids").textContent;

    expect(selected?.split(",")).toHaveLength(10);

    await user.click(
      screen.getByRole("button", {
        name: "Mostra altri clienti",
      }),
    );

    await screen.findByText("cliente11@example.invalid");

    expect(
      checkbox("cliente11@example.invalid"),
    ).toBeDisabled();

    expect(
      screen.getByTestId("selected-ids").textContent,
    ).toBe(selected);

    await user.click(
      checkbox("cliente1@example.invalid"),
    );

    expect(screen.getByText("9/10 selezionati")).toBeInTheDocument();
    expect(
      checkbox("cliente11@example.invalid"),
    ).toBeEnabled();
  });

  it("carica altre pagine senza perdere i clienti visibili", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await screen.findByText("cliente1@example.invalid");

    await user.click(
      screen.getByRole("button", {
        name: "Mostra altri clienti",
      }),
    );

    await screen.findByText("cliente12@example.invalid");

    expect(
      screen.getByText("cliente1@example.invalid"),
    ).toBeInTheDocument();

    expect(screen.getByText("12 di 12 clienti registrati"))
      .toBeInTheDocument();

    expect(mocks.search).toHaveBeenCalledWith({
      query: "",
      page: 2,
    });
  });
});
