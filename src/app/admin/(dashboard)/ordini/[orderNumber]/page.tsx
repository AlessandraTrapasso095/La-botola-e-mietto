import type { Metadata } from "next";
import Link from "next/link";
import { AdminOrderCancellationActions } from "@/features/admin/order-cancellation-actions";
import { AdminReceivedOrderCancellation } from "@/features/admin/received-order-cancellation";
import { AdminOrderShippingForm } from "@/features/admin/order-shipping-form";
import { ConfirmBankTransferButton } from "@/features/admin/confirm-bank-transfer-button";
import { AdminOrderStatusActions } from "@/features/admin/order-status-actions";
import { notFound } from "next/navigation";

import {
  getServerAdminOrderByNumber,
  type AdminCancellationRequestStatus,
  type AdminOrderStatus,
  type AdminPaymentMethod,
  type AdminPaymentStatus,
  type AdminShippingMethod,
} from "@/server/admin/orders";

type AdminOrderDetailPageProps = {
  params: Promise<{
    orderNumber: string;
  }>;
};

type AddressView = {
  firstName?: string;
  lastName?: string;
  company?: string;
  addressLine1?: string;
  streetNumber?: string;
  addressLine2?: string;
  postalCode?: string;
  city?: string;
  province?: string;
  country?: string;
  phone?: string;
};

export async function generateMetadata({
  params,
}: AdminOrderDetailPageProps): Promise<Metadata> {
  const { orderNumber } = await params;

  return {
    title: `Ordine ${orderNumber}`,
  };
}

function formatMoney(amountMinor: number) {
  return new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
  }).format(amountMinor / 100);
}

function formatDate(value: string | null) {
  if (!value) {
    return "—";
  }

  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function orderStatusLabel(status: AdminOrderStatus) {
  switch (status) {
    case "received":
      return "Ricevuto";
    case "preparing":
      return "Preso in carico";
    case "shipped":
      return "Spedito";
    case "delivered":
      return "Consegnato";
    case "cancelled":
      return "Annullato";
  }
}

function paymentStatusLabel(status: AdminPaymentStatus) {
  switch (status) {
    case "pending":
      return "In attesa";
    case "authorized":
      return "Autorizzato";
    case "paid":
      return "Pagato";
    case "failed":
      return "Fallito";
    case "refunded":
      return "Rimborsato";
  }
}

function paymentMethodLabel(method: AdminPaymentMethod) {
  switch (method) {
    case "stripe":
      return "Carta / Stripe";
    case "bank_transfer":
      return "Bonifico bancario";
    case "satispay":
      return "Satispay";
  }
}

function shippingMethodLabel(method: AdminShippingMethod) {
  switch (method) {
    case "store_pickup":
      return "Ritiro in negozio";
    case "tnt":
      return "Spedizione TNT";
    case "fedex":
      return "Spedizione FedEx";
  }
}

function cancellationLabel(status: AdminCancellationRequestStatus) {
  switch (status) {
    case "pending":
      return "Da gestire";
    case "approved":
      return "Approvata";
    case "rejected":
      return "Rifiutata";
    case null:
      return "Nessuna richiesta";
  }
}

function toAddressView(value: unknown): AddressView {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  const source = value as Record<string, unknown>;

  const read = (...keys: string[]) => {
    for (const key of keys) {
      const candidate = source[key];

      if (typeof candidate === "string" && candidate.trim()) {
        return candidate;
      }
    }

    return undefined;
  };

  return {
    firstName: read("firstName", "first_name"),
    lastName: read("lastName", "last_name"),
    company: read("company"),
    addressLine1: read(
      "addressLine1",
      "address_line_1",
      "address_line1",
      "street",
      "address",
    ),
    streetNumber: read(
      "streetNumber",
      "street_number",
      "houseNumber",
      "house_number",
    ),
    addressLine2: read("addressLine2", "address_line_2", "address_line2"),
    postalCode: read("postalCode", "postal_code", "zip"),
    city: read("city"),
    province: read("province", "state"),
    country: read("country", "country_code"),
    phone: read("phone"),
  };
}

function AddressCard({ title, value }: { title: string; value: unknown }) {
  const address = toAddressView(value);

  const fullName = [address.firstName, address.lastName]
    .filter(Boolean)
    .join(" ");

  const cityLine = [
    address.postalCode,
    address.city,
    address.province ? `(${address.province})` : undefined,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section className="rounded-lg border border-white/10 bg-[#171717] p-5">
      <h2 className="font-semibold">{title}</h2>

      <div className="mt-4 grid gap-1 text-sm text-white/60">
        {fullName && <p className="font-medium text-white">{fullName}</p>}
        {address.company && <p>{address.company}</p>}
        {(address.addressLine1 || address.streetNumber) && (
          <p>
            {[address.addressLine1, address.streetNumber]
              .filter(Boolean)
              .join(", ")}
          </p>
        )}
        {address.addressLine2 && <p>{address.addressLine2}</p>}
        {cityLine && <p>{cityLine}</p>}
        {address.country && <p>{address.country}</p>}
        {address.phone && <p className="pt-2">Tel. {address.phone}</p>}

        {!fullName &&
          !address.addressLine1 &&
          !cityLine &&
          !address.country && <p>Indirizzo non disponibile.</p>}
      </div>
    </section>
  );
}

export default async function AdminOrderDetailPage({
  params,
}: AdminOrderDetailPageProps) {
  const { orderNumber } = await params;

  const order = await getServerAdminOrderByNumber(orderNumber);

  if (!order) {
    notFound();
  }

  const customerName = [order.customer.firstName, order.customer.lastName]
    .filter(Boolean)
    .join(" ");

  const shipping = toAddressView(order.shippingAddress);
  const billing = toAddressView(order.billingAddress);

  const deliveryStreet = [shipping.addressLine1, shipping.streetNumber]
    .filter(Boolean)
    .join(", ");

  const deliveryCity = [
    shipping.postalCode,
    shipping.city,
    shipping.province ? `(${shipping.province})` : undefined,
  ].filter(Boolean).join(" ");

  const customerPhone = billing.phone || shipping.phone;

  return (
    <div>
      <Link
        href="/admin/ordini"
        className="text-sm font-medium text-white/50 transition hover:text-orange-300"
      >
        ← Torna agli ordini
      </Link>

      <div className="mt-5 flex min-w-0 flex-col gap-4 sm:mt-6 sm:flex-row sm:items-start sm:justify-between sm:gap-5">
        <div>
          <p className="text-xs font-semibold tracking-[0.16em] text-orange-400 uppercase">
            Dettaglio ordine
          </p>

          <h1 className="mt-2 max-w-full text-xl font-bold tracking-tight break-all text-white sm:text-2xl lg:text-3xl sm:break-words">
            {order.orderNumber}
          </h1>

          <p className="mt-2 text-sm text-white/50">
            Creato il {formatDate(order.createdAt)}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold">
            {orderStatusLabel(order.status)}
          </span>

          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold">
            Pagamento: {paymentStatusLabel(order.paymentStatus)}
          </span>
        </div>
      </div>

      {order.cancellationRequestStatus === "pending" && (
        <section className="mt-7 rounded-lg border border-orange-400/30 bg-orange-400/10 p-4 sm:p-5">
          <p className="font-semibold text-orange-300">
            Richiesta di annullamento da gestire
          </p>

          <p className="mt-2 text-sm leading-6 text-orange-100/60">
            Il cliente ha richiesto l’annullamento il{" "}
            {formatDate(order.cancellationRequestedAt)}.
          </p>

          <AdminOrderCancellationActions
            orderId={order.id}
            paymentMethod={order.paymentMethod}
            totalGrossAmountMinor={order.totalGrossAmountMinor}
          />
        </section>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <div className="min-w-0 rounded-xl border border-emerald-400/20 bg-[#16342c] p-5">
          <p className="text-xs font-semibold text-emerald-200">Totale ordine</p>
          <p className="mt-3 text-2xl font-bold text-white lg:text-3xl">
            {formatMoney(order.totalGrossAmountMinor)}
          </p>
          <p className="mt-2 text-xs text-emerald-200/70">IVA inclusa</p>
        </div>

        <div className="min-w-0 rounded-xl border border-sky-400/20 bg-[#1d3047] p-5">
          <p className="text-xs font-semibold text-sky-200">Articoli</p>
          <p className="mt-3 text-2xl font-bold text-white lg:text-3xl">
            {order.itemCount}
          </p>
          <p className="mt-2 text-xs text-sky-200/70">Prodotti acquistati</p>
        </div>

        <div className="min-w-0 rounded-xl border border-lime-400/20 bg-[#283625] p-5">
          <p className="text-xs font-semibold text-lime-200">Pagamento</p>
          <p className="mt-3 font-semibold text-white">
            {paymentMethodLabel(order.paymentMethod)}
          </p>
          <p className="mt-2 text-xs font-semibold text-lime-200">
            {paymentStatusLabel(order.paymentStatus)}
          </p>
          {order.paidAt && (
            <p className="mt-2 text-xs text-lime-100/60">
              Ricevuto il {formatDate(order.paidAt)}
            </p>
          )}
          {order.paymentMethod === "bank_transfer" &&
          order.paymentStatus === "pending" &&
          order.status !== "cancelled" ? (
            <ConfirmBankTransferButton orderId={order.id} />
          ) : null}
        </div>

        <div className="min-w-0 rounded-xl border border-orange-400/25 bg-[#3a2519] p-5">
          <p className="text-xs font-semibold text-orange-200">Consegna</p>
          <p className="mt-3 font-semibold text-white">
            {shippingMethodLabel(order.shippingMethod)}
          </p>
          {deliveryStreet && (
            <p className="mt-2 text-sm text-orange-100/90">
              {deliveryStreet}
            </p>
          )}
          {deliveryCity && (
            <p className="mt-1 text-xs text-orange-100/70">
              {deliveryCity}
            </p>
          )}
        </div>
      </div>

      <div className="mt-5 grid min-w-0 items-start gap-4 sm:gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(340px,0.75fr)]">
        <div className="grid min-w-0 content-start gap-4 sm:gap-5">
          <section className="overflow-hidden rounded-xl border border-white/10 bg-[#171717] shadow-lg shadow-black/10">
            <div className="border-b border-white/10 px-5 py-4">
              <h2 className="font-semibold">Prodotti</h2>
            </div>

            <div className="hidden lg:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-white/10 bg-white/[0.025] text-xs text-white/40 uppercase">
                  <tr>
                    <th className="px-5 py-4 font-medium">Prodotto</th>
                    <th className="px-5 py-4 font-medium">Q.tà</th>
                    <th className="px-5 py-4 font-medium">IVA</th>
                    <th className="px-5 py-4 text-right font-medium">
                      Unitario
                    </th>
                    <th className="px-5 py-4 text-right font-medium">Totale</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-white/5">
                  {order.products.map((product) => (
                    <tr key={product.id}>
                      <td className="px-5 py-4">
                        <p className="font-medium">{product.name}</p>
                        <p className="mt-1 text-xs text-white/40">
                          {product.code}
                        </p>
                      </td>

                      <td className="px-5 py-4 text-white/70">
                        {product.quantity}
                      </td>

                      <td className="px-5 py-4 text-white/70">
                        {(product.vatRateBasisPoints / 100).toLocaleString(
                          "it-IT",
                        )}
                        %
                      </td>

                      <td className="px-5 py-4 text-right text-white/70">
                        {formatMoney(product.unitGrossAmountMinor)}
                      </td>

                      <td className="px-5 py-4 text-right font-semibold">
                        {formatMoney(product.lineGrossAmountMinor)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-white/5 lg:hidden">
              {order.products.map((product) => (
                <article key={product.id} className="px-4 py-4">
                  <div className="min-w-0">
                    <p className="font-medium break-words text-white">
                      {product.name}
                    </p>

                    <p className="mt-1 text-xs break-all text-white/40">
                      {product.code}
                    </p>
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                    <div>
                      <dt className="text-xs text-white/40">Quantità</dt>
                      <dd className="mt-1 text-white/75">{product.quantity}</dd>
                    </div>

                    <div>
                      <dt className="text-xs text-white/40">IVA</dt>
                      <dd className="mt-1 text-white/75">
                        {(product.vatRateBasisPoints / 100).toLocaleString(
                          "it-IT",
                        )}
                        %
                      </dd>
                    </div>

                    <div>
                      <dt className="text-xs text-white/40">Unitario</dt>
                      <dd className="mt-1 text-white/75">
                        {formatMoney(product.unitGrossAmountMinor)}
                      </dd>
                    </div>

                    <div>
                      <dt className="text-xs text-white/40">Totale</dt>
                      <dd className="mt-1 font-semibold text-orange-300">
                        {formatMoney(product.lineGrossAmountMinor)}
                      </dd>
                    </div>
                  </dl>
                </article>
              ))}
            </div>
          </section>

          <section className="min-w-0 rounded-xl border border-cyan-400/25 bg-[#172a31] p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold tracking-widest text-orange-300 uppercase">
                  Area operativa
                </p>
                <h2 className="mt-1 text-lg font-bold text-white">
                  Gestione ordine
                </h2>
              </div>
              <span className="rounded-full border border-cyan-300/30 bg-cyan-300/10 px-3 py-1 text-xs font-semibold text-cyan-100">
                {orderStatusLabel(order.status)}
              </span>
            </div>

            <div className="mt-5 grid gap-2 sm:grid-cols-3">
              <div className="rounded-lg border border-sky-400/20 bg-[#1d3047] p-3">
                <p className="text-xs text-sky-200/75">Ordine</p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {orderStatusLabel(order.status)}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-400/20 bg-[#16342c] p-3">
                <p className="text-xs text-emerald-200/75">Pagamento</p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {paymentStatusLabel(order.paymentStatus)}
                </p>
              </div>
              <div className="rounded-lg border border-orange-400/20 bg-[#3a2519] p-3">
                <p className="text-xs text-orange-200/75">Annullamento</p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {cancellationLabel(order.cancellationRequestStatus)}
                </p>
              </div>
            </div>

            <div className="mt-5 rounded-xl border border-white/10 bg-[#101c21] p-3 sm:p-5">
              {order.shippingMethod !== "store_pickup" &&
              order.status === "preparing" ? (
                <AdminOrderShippingForm
                  orderId={order.id}
                  disabled={
                    order.paymentStatus !== "paid" &&
                    order.paymentStatus !== "authorized"
                  }
                />
              ) : (
                <>
                  <AdminOrderStatusActions
                    orderId={order.id}
                    status={order.status}
                    paymentStatus={order.paymentStatus}
                    cancellationRequestStatus={order.cancellationRequestStatus}
                  />

                  {order.status === "received" &&
                    order.cancellationRequestStatus !== "pending" && (
                      <AdminReceivedOrderCancellation
                        orderId={order.id}
                        paymentMethod={order.paymentMethod}
                        paymentStatus={order.paymentStatus}
                      />
                    )}
                </>
              )}
            </div>

            {order.shippingMethod !== "store_pickup" &&
              (order.status === "shipped" || order.status === "delivered") && (
                <div className="mt-5 border-t border-white/10 pt-5">
                  <p className="text-xs font-semibold tracking-wide text-white/40 uppercase">
                    Spedizione
                  </p>

                  <dl className="mt-4 grid gap-3 text-sm">
                    {order.shippingCarrier && (
                      <div>
                        <dt className="text-xs text-white/40">Corriere</dt>
                        <dd className="mt-1">{order.shippingCarrier}</dd>
                      </div>
                    )}

                    {order.trackingCode && (
                      <div>
                        <dt className="text-xs text-white/40">
                          Codice tracking
                        </dt>
                        <dd className="mt-1 font-mono text-xs break-all">
                          {order.trackingCode}
                        </dd>
                      </div>
                    )}

                    {order.shippedAt && (
                      <div>
                        <dt className="text-xs text-white/40">Spedito il</dt>
                        <dd className="mt-1">{formatDate(order.shippedAt)}</dd>
                      </div>
                    )}

                    {order.deliveredAt && (
                      <div>
                        <dt className="text-xs text-white/40">Consegnato il</dt>
                        <dd className="mt-1">
                          {formatDate(order.deliveredAt)}
                        </dd>
                      </div>
                    )}

                    {order.trackingUrl && (
                      <div>
                        <a
                          href={order.trackingUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-10 items-center text-sm font-semibold text-orange-300 hover:text-orange-200"
                        >
                          Apri tracking →
                        </a>
                      </div>
                    )}
                  </dl>
                </div>
              )}
          </section>

          <section className="min-w-0 rounded-lg border border-white/10 bg-[#171717] p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold">Stato amministrativo</h2>

                <p className="mt-1 text-xs text-white/40">
                  Stato operativo, pagamento e gestione amministrativa
                  dell&apos;ordine.
                </p>
              </div>

              <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-semibold text-white/65">
                Aggiornato {formatDate(order.updatedAt)}
              </span>
            </div>

            <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-md border border-white/[0.07] bg-[#111111] p-4">
                <dt className="text-xs text-white/40">Ordine</dt>
                <dd className="mt-1 font-medium">
                  {orderStatusLabel(order.status)}
                </dd>
              </div>

              <div className="rounded-md border border-white/[0.07] bg-[#111111] p-4">
                <dt className="text-xs text-white/40">Pagamento</dt>
                <dd className="mt-1 font-medium">
                  {paymentStatusLabel(order.paymentStatus)}
                </dd>
              </div>

              <div className="rounded-md border border-white/[0.07] bg-[#111111] p-4">
                <dt className="text-xs text-white/40">
                  Richiesta annullamento
                </dt>
                <dd className="mt-1 font-medium">
                  {cancellationLabel(order.cancellationRequestStatus)}
                </dd>
              </div>

              {order.cancellationRequestedAt && (
                <div>
                  <dt className="text-xs text-white/40">Richiesta il</dt>
                  <dd className="mt-1">
                    {formatDate(order.cancellationRequestedAt)}
                  </dd>
                </div>
              )}

              {order.cancellationRequestResolvedAt && (
                <div>
                  <dt className="text-xs text-white/40">Risolta il</dt>
                  <dd className="mt-1">
                    {formatDate(order.cancellationRequestResolvedAt)}
                  </dd>
                </div>
              )}

              {order.cancelledAt && (
                <div>
                  <dt className="text-xs text-white/40">Annullato il</dt>
                  <dd className="mt-1">{formatDate(order.cancelledAt)}</dd>
                </div>
              )}

              {order.refundedAt && (
                <div>
                  <dt className="text-xs text-white/40">Rimborsato il</dt>
                  <dd className="mt-1">{formatDate(order.refundedAt)}</dd>
                </div>
              )}

              {order.refundAmountMinor !== null && (
                <div>
                  <dt className="text-xs text-white/40">Importo rimborsato</dt>
                  <dd className="mt-1">
                    {formatMoney(order.refundAmountMinor)}
                  </dd>
                </div>
              )}

              {order.refundProvider && (
                <div>
                  <dt className="text-xs text-white/40">Provider rimborso</dt>
                  <dd className="mt-1">{order.refundProvider}</dd>
                </div>
              )}

              {order.refundReference && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="text-xs text-white/40">
                    Riferimento rimborso
                  </dt>
                  <dd className="mt-1 font-mono text-xs break-all text-white/60">
                    {order.refundReference}
                  </dd>
                </div>
              )}

              {order.customerCancellationNote && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="text-xs text-white/40">
                    Comunicazione al cliente
                  </dt>
                  <dd className="mt-1 whitespace-pre-wrap text-white/70">
                    {order.customerCancellationNote}
                  </dd>
                </div>
              )}

              {order.cancellationResolutionNote && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="text-xs text-white/40">Nota amministrativa</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-white/70">
                    {order.cancellationResolutionNote}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {(order.paymentProviderReference ||
            order.stripePaymentIntentId ||
            order.stripeCheckoutSessionId) && (
            <section className="min-w-0 rounded-lg border border-white/10 bg-[#171717] p-4 sm:p-5">
              <h2 className="font-semibold">Riferimenti pagamento</h2>

              <dl className="mt-4 grid gap-4 text-sm md:grid-cols-2">
                {order.paymentProviderReference && (
                  <div>
                    <dt className="text-xs text-white/40">
                      Provider reference
                    </dt>
                    <dd className="mt-1 font-mono text-xs break-all text-white/60">
                      {order.paymentProviderReference}
                    </dd>
                  </div>
                )}

                {order.stripeCheckoutSessionId && (
                  <div>
                    <dt className="text-xs text-white/40">Stripe Session</dt>
                    <dd className="mt-1 font-mono text-xs break-all text-white/60">
                      {order.stripeCheckoutSessionId}
                    </dd>
                  </div>
                )}

                {order.stripePaymentIntentId && (
                  <div>
                    <dt className="text-xs text-white/40">Payment Intent</dt>
                    <dd className="mt-1 font-mono text-xs break-all text-white/60">
                      {order.stripePaymentIntentId}
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          )}
        </div>

        <div className="grid content-start gap-5">
          <section className="min-w-0 rounded-xl border border-orange-400/25 bg-[#241c18] p-4 sm:p-5">
            <p className="text-xs font-semibold tracking-widest text-orange-300 uppercase">
              Anagrafica
            </p>
            <h2 className="mt-1 text-lg font-bold text-white">Cliente</h2>

            <dl className="mt-4 grid gap-4 text-sm">
              <div>
                <dt className="text-xs text-white/40">Nome</dt>
                <dd className="mt-1 font-medium">
                  <span className="text-base font-semibold text-white">
                    {customerName || "Cliente"}
                  </span>
                </dd>
              </div>

              <div>
                <dt className="text-xs text-white/40">Email</dt>
                <dd className="mt-1 break-all text-white/70">
                  {order.customer.email}
                </dd>
              </div>

              {customerPhone && (
                <div>
                  <dt className="text-xs text-white/40">Telefono</dt>
                  <dd className="mt-1 text-white/80">{customerPhone}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-white/40">ID cliente</dt>
                <dd className="mt-1 font-mono text-xs break-all text-white/50">
                  {order.customer.id}
                </dd>
              </div>
            </dl>

            <Link
              href={`/admin/clienti/${order.customer.id}`}
              className="mt-4 inline-flex min-h-10 w-full items-center justify-center rounded-md border border-white/10 px-3 text-xs font-semibold text-white/65 transition hover:border-orange-400/30 hover:text-orange-300 sm:w-auto"
            >
              Apri cliente
            </Link>
          </section>

          <section className="min-w-0 rounded-xl border border-emerald-400/20 bg-[#192321] p-4 sm:p-5">
            <h2 className="text-lg font-bold text-white">
              Riepilogo economico
            </h2>

            <dl className="mt-4 grid gap-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-white/50">Imponibile</dt>
                <dd>{formatMoney(order.subtotalNetAmountMinor)}</dd>
              </div>

              <div className="flex justify-between gap-4">
                <dt className="text-white/50">IVA</dt>
                <dd>{formatMoney(order.vatAmountMinor)}</dd>
              </div>

              <div className="flex justify-between gap-4">
                <dt className="text-white/50">Spedizione</dt>
                <dd>{formatMoney(order.shippingGrossAmountMinor)}</dd>
              </div>

              <div className="mt-2 flex items-center justify-between gap-4 rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-4 text-lg font-bold text-emerald-100">
                <dt>Totale</dt>
                <dd>{formatMoney(order.totalGrossAmountMinor)}</dd>
              </div>
            </dl>
          </section>



          <AddressCard
            title="Indirizzo di spedizione"
            value={order.shippingAddress}
          />

          <AddressCard
            title="Indirizzo di fatturazione"
            value={order.billingAddress}
          />
        </div>
      </div>
    </div>
  );
}
