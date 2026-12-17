"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  searchPromotionRecipients,
  type PromotionRecipientCustomer,
} from "@/server/admin/admin-promotion-recipients";

type Props = {
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
};

export function PromotionRecipientSelector({
  selectedIds,
  onChange,
  disabled = false,
}: Props) {
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [customers, setCustomers] = useState<PromotionRecipientCustomer[]>([]);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async (search: string, nextPage: number) => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError(null);

    try {
      const result = await searchPromotionRecipients({
        query: search,
        page: nextPage,
      });

      if (currentRequest !== requestId.current) return;

      setCustomers((previous) =>
        nextPage === 1
          ? result.customers
          : [
              ...previous,
              ...result.customers.filter(
                (customer) => !previous.some((item) => item.id === customer.id),
              ),
            ],
      );
      setPage(nextPage);
      setTotalCount(result.totalCount);
      setHasMore(result.hasMore);
    } catch {
      if (currentRequest !== requestId.current) return;
      setError("Non è stato possibile caricare i clienti. Riprova.");
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load("", 1);
    return () => {
      requestId.current++;
    };
  }, [load]);

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const search = query.trim();
    setAppliedQuery(search);
    void load(search, 1);
  }

  function toggleCustomer(id: string) {
    if (disabled) return;

    if (!selectedIds.includes(id) && selectedIds.length >= 10) {
      return;
    }

    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter((value) => value !== id)
        : [...selectedIds, id],
    );
  }

  return (
    <div className="space-y-4 rounded-lg border border-white/10 bg-[#111111] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-white">
            Seleziona i clienti autorizzati
          </p>
          <p className="mt-1 text-xs text-white/45">
            Puoi selezionare più account, anche da ricerche diverse.
          </p>
        </div>
        <span className="rounded-full bg-orange-500/10 px-3 py-1 text-xs font-semibold text-orange-300">
          {selectedIds.length}/10 selezionati
        </span>
      </div>

      <form onSubmit={submitSearch} className="flex flex-col gap-2 md:flex-row">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          disabled={disabled}
          maxLength={120}
          placeholder="Cerca per nome, cognome o email"
          aria-label="Cerca clienti registrati"
          className="min-h-11 min-w-0 flex-1 rounded-md border border-white/10 bg-[#171717] px-3 text-sm text-white outline-none placeholder:text-white/30 focus:border-orange-400/60"
        />
        <button
          type="submit"
          disabled={disabled || loading}
          className="min-h-11 rounded-md border border-orange-500/50 px-5 text-sm font-semibold text-orange-300 transition hover:bg-orange-500/10 disabled:opacity-50"
        >
          Cerca
        </button>
      </form>

      {error ? (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      ) : null}

      <div className="max-h-72 space-y-1 overflow-y-auto">
        {customers.map((customer) => {
          const checked = selectedIds.includes(customer.id);
          const name = [customer.firstName, customer.lastName]
            .filter(Boolean)
            .join(" ");

          return (
            <label
              key={customer.id}
              className="flex cursor-pointer items-start gap-3 rounded-md border border-transparent px-3 py-3 transition hover:border-white/10 hover:bg-white/5"
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={
                  disabled || (!checked && selectedIds.length >= 10)
                }
                onChange={() => toggleCustomer(customer.id)}
                className="mt-1 size-4 accent-orange-500"
              />
              <span className="min-w-0 flex-1">
                {name ? (
                  <span className="block text-sm font-medium text-white">
                    {name}
                  </span>
                ) : null}
                <span className="block break-all text-xs text-white/55">
                  {customer.email}
                </span>
                {!customer.marketingConsent ? (
                  <span className="mt-1 block text-xs text-amber-300/80">
                    Nessun consenso email marketing
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}

        {!loading && !error && customers.length === 0 ? (
          <p className="py-6 text-center text-sm text-white/45">
            Nessun cliente trovato.
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
        <p className="text-xs text-white/45">
          {customers.length} di {totalCount} clienti
          {appliedQuery ? " trovati" : " registrati"}
        </p>

        {hasMore ? (
          <button
            type="button"
            disabled={loading || disabled}
            onClick={() => void load(appliedQuery, page + 1)}
            className="rounded-md border border-white/15 px-3 py-2 text-xs font-semibold text-white/80 hover:border-orange-400/40 disabled:opacity-50"
          >
            {loading ? "Caricamento..." : "Mostra altri clienti"}
          </button>
        ) : null}
      </div>

      <p className="text-xs leading-relaxed text-white/40">
        Puoi selezionare fino a 10 clienti per codice.
        I clienti selezionati potranno utilizzare il codice dal proprio account.
        Le email promozionali saranno inviate soltanto a chi ha espresso
        il consenso marketing.
      </p>
    </div>
  );
}
