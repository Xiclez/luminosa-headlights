/**
 * Stripe Connect, SaaS pattern: each tenant onboards (or links) THEIR OWN Stripe account through
 * Stripe-hosted onboarding. We never see or store their API keys — only the connected account id.
 * Charges are DIRECT charges on the connected account (the business is merchant of record and pays
 * Stripe's fees), and the platform can optionally keep an application fee per payment.
 */
import Stripe from "stripe";
import { env } from "../config.ts";
import { HttpError } from "../lib/auth.ts";

let client: Stripe | null = null;
export function stripe() {
  if (!env.STRIPE_SECRET_KEY) throw new HttpError(503, "Stripe is not configured on this platform (STRIPE_SECRET_KEY)");
  return (client ??= new Stripe(env.STRIPE_SECRET_KEY));
}

export async function createConnectedAccount(t: { name: string; email?: string | null }) {
  const acct = await stripe().v2.core.accounts.create({
    display_name: t.name,
    contact_email: t.email ?? undefined,
    identity: { country: "us" },
    dashboard: "full",
    defaults: { responsibilities: { fees_collector: "stripe", losses_collector: "stripe" } },
    configuration: {
      merchant: { capabilities: { card_payments: { requested: true } } },
    },
    include: ["configuration.merchant", "requirements"],
  });
  return acct.id;
}

export async function onboardingLink(accountId: string, refreshUrl: string, returnUrl: string) {
  const link = await stripe().v2.core.accountLinks.create({
    account: accountId,
    use_case: {
      type: "account_onboarding",
      account_onboarding: { refresh_url: refreshUrl, return_url: returnUrl },
    },
  });
  return link.url;
}

/** active | onboarding | restricted — based on the v2 card_payments capability. */
export async function accountStatus(accountId: string) {
  const a = await stripe().v2.core.accounts.retrieve(accountId, { include: ["configuration.merchant", "requirements"] });
  const cap = a.configuration?.merchant?.capabilities?.card_payments?.status;
  const due = (a.requirements?.entries ?? []).filter((e) => e.minimum_deadline?.status === "currently_due" || e.minimum_deadline?.status === "past_due");
  const status = cap === "active" ? "active" : due.length ? "onboarding" : "restricted";
  return { status, capability: cap ?? "unrequested", requirementsDue: due.length };
}

/**
 * Deposit PaymentIntent, created directly on the connected account.
 * No payment_method_types: dynamic payment methods show cards, Apple Pay, Google Pay, Link and Cash App Pay
 * according to what the business enabled in its Stripe Dashboard.
 */
export async function createDepositIntent(opts: {
  accountId: string; amountCents: number; platformFeeBps: number; currency: string;
  bookingId: string; bookingCode: string; tenantId: string; email?: string | null; description: string;
}) {
  const fee = Math.round((opts.amountCents * opts.platformFeeBps) / 10_000);
  return stripe().paymentIntents.create(
    {
      amount: opts.amountCents,
      currency: opts.currency,
      description: opts.description,
      receipt_email: opts.email ?? undefined,
      application_fee_amount: fee > 0 ? fee : undefined,
      metadata: { booking_id: opts.bookingId, booking_code: opts.bookingCode, tenant_id: opts.tenantId },
    },
    { stripeAccount: opts.accountId, idempotencyKey: `deposit-${opts.bookingId}-${opts.amountCents}` },
  );
}

/** Real processor fee + net from the balance transaction (what the dashboard reports as "net"). */
export async function paymentEconomics(accountId: string, paymentIntentId: string) {
  const pi = await stripe().paymentIntents.retrieve(
    paymentIntentId,
    { expand: ["latest_charge.balance_transaction"] },
    { stripeAccount: accountId },
  );
  const charge = pi.latest_charge as Stripe.Charge | null;
  const bt = charge?.balance_transaction as Stripe.BalanceTransaction | null;
  const details = bt?.fee_details ?? [];
  const stripeFee = details.filter((d) => d.type !== "application_fee").reduce((s, d) => s + d.amount, 0);
  const appFee = details.filter((d) => d.type === "application_fee").reduce((s, d) => s + d.amount, 0);
  const pmType = charge?.payment_method_details?.type;
  const wallet = charge?.payment_method_details?.card?.wallet?.type; // apple_pay | google_pay | link ...
  return {
    amount: pi.amount_received,
    stripeFee,
    appFee,
    net: bt?.net ?? pi.amount_received - stripeFee - appFee,
    method: wallet ?? pmType ?? "card",
  };
}

/** Full refund of a deposit on the connected account; the charge.refunded webhook updates our books. */
export async function refundDeposit(accountId: string, paymentIntentId: string) {
  return stripe().refunds.create({ payment_intent: paymentIntentId }, { stripeAccount: accountId, idempotencyKey: `refund-${paymentIntentId}` });
}
