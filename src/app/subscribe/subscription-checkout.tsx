"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  KeyRound,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  calculateOfferDiscount,
  calculatePlanDiscount,
  normalizePlanOffers,
  type PlanOffer,
} from "@/lib/discounts";

type Plan = {
  id: string;
  name: string;
  description: string;
  features: string[];
  allowOnlineBilling: boolean;
  allowCloudBackup: boolean;
  allowReportsExports: boolean;
  maxDevices: number;
  validationWindowDays: number;
  priceInPaise: number;
  interval: "WEEK" | "MONTH" | "QUARTER" | "YEAR";
  purchasable: boolean;
  newUserDiscountType?: "NONE" | "FLAT" | "PERCENTAGE";
  newUserDiscountValue?: number;
  offers?: PlanOffer[];
};
type Details = {
  companyName: string;
  contactPerson: string;
  email: string;
  phone: string;
  gstin: string;
  address: string;
};
type RazorpayResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};
type RazorpayFailure = {
  error?: {
    code?: string;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
    metadata?: { order_id?: string; payment_id?: string };
  };
};
type Checkout = {
  open(): void;
  on(
    event: "payment.failed",
    callback: (response: RazorpayFailure) => void,
  ): void;
};

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => Checkout;
  }
}

const emptyDetails: Details = {
  companyName: "",
  contactPerson: "",
  email: "",
  phone: "",
  gstin: "",
  address: "",
};

function formatMoney(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

async function loadRazorpay() {
  if (window.Razorpay) return true;
  return new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(true), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function SubscriptionCheckout({
  plans,
  plansUnavailable,
  initialPlanId,
  initialDetails,
  hasActiveWebSession = false,
}: {
  plans: Plan[];
  plansUnavailable: boolean;
  initialPlanId?: string;
  initialDetails?: Partial<Details>;
  hasActiveWebSession?: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState<"DETAILS" | "PLAN" | "SUCCESS">("DETAILS");
  const [details, setDetails] = useState<Details>({ ...emptyDetails, ...initialDetails });
  const [selectedPlanId, setSelectedPlanId] = useState(initialPlanId ?? "");
  const [isFirstTimeCustomer, setIsFirstTimeCustomer] = useState<boolean | null>(null);
  const [hasUsedFreeTrial, setHasUsedFreeTrial] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [licenseKey, setLicenseKey] = useState("");
  const [licenseExpiresAt, setLicenseExpiresAt] = useState("");
  const [freeActivation, setFreeActivation] = useState(false);
  const [copied, setCopied] = useState(false);
  const [finishConfirmOpen, setFinishConfirmOpen] = useState(false);
  const [chosenOfferId, setChosenOfferId] = useState<string | null>(null);

  const isFreeTrialPlan = (plan: { priceInPaise: number; name: string }) =>
    plan.priceInPaise === 0 ||
    plan.name.toLowerCase().includes("trial") ||
    plan.name.toLowerCase().includes("free");

  const selectedPlan = useMemo(
    () => plans.find((plan) => plan.id === selectedPlanId),
    [plans, selectedPlanId],
  );

  const availableOffers = useMemo(() => {
    if (!selectedPlan) return [];
    const all = normalizePlanOffers(
      selectedPlan.offers,
      selectedPlan.newUserDiscountType,
      selectedPlan.newUserDiscountValue,
    );
    return all.filter((offer) => {
      if (offer.isFirstTimeOnly) {
        return isFirstTimeCustomer === true;
      }
      return true;
    });
  }, [selectedPlan, isFirstTimeCustomer]);

  const selectedOffer = useMemo(() => {
    if (chosenOfferId === "none") return null;
    if (chosenOfferId) {
      const match = availableOffers.find((o) => o.id === chosenOfferId);
      if (match) return match;
    }
    return availableOffers[0] ?? null;
  }, [availableOffers, chosenOfferId]);

  const selectedOfferDiscount = useMemo(
    () => calculateOfferDiscount(selectedPlan?.priceInPaise ?? 0, selectedOffer),
    [selectedPlan, selectedOffer],
  );

  const effectivePayableAmount = selectedOfferDiscount.hasDiscount
    ? selectedOfferDiscount.discountedPriceInPaise
    : (selectedPlan?.priceInPaise ?? 0);

  async function handleDetailsSubmit(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    setBusy(true);
    try {
      const res = await fetch("/api/subscriptions/eligibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: details.phone }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        if (typeof data.isFirstTimeCustomer === "boolean") {
          setIsFirstTimeCustomer(data.isFirstTimeCustomer);
        } else {
          setIsFirstTimeCustomer(null);
        }
        if (typeof data.hasUsedFreeTrial === "boolean") {
          setHasUsedFreeTrial(data.hasUsedFreeTrial);
          // If selected plan was a free trial and user already used it, clear selection
          if (data.hasUsedFreeTrial && selectedPlan && isFreeTrialPlan(selectedPlan)) {
            setSelectedPlanId("");
          }
        } else {
          setHasUsedFreeTrial(null);
        }
      } else {
        setIsFirstTimeCustomer(null);
        setHasUsedFreeTrial(null);
      }
      setStep("PLAN");
    } catch (err) {
      console.error("Eligibility check failed:", err);
      setStep("PLAN");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!licenseKey) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [licenseKey]);

  useEffect(() => {
    if (!finishConfirmOpen) return;

    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFinishConfirmOpen(false);
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [finishConfirmOpen]);

  function update(field: keyof Details, value: string) {
    setDetails((current) => ({
      ...current,
      [field]: field === "gstin" ? value.toUpperCase() : value,
    }));
  }

  async function recordFailure(payload: Record<string, unknown>) {
    await fetch("/api/subscriptions/failure", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => null);
  }

  async function pay() {
    if (!selectedPlan?.purchasable) return;
    if (isFreeTrialPlan(selectedPlan) && hasUsedFreeTrial) {
      setMessage("You have already used your Free Trail Plan, Please choose other plan");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      if (selectedPlan.priceInPaise > 0 && (!(await loadRazorpay()) || !window.Razorpay)) {
        throw new Error(
          "Unable to load Razorpay. Check your internet connection and try again.",
        );
      }
      const orderResponse = await fetch("/api/subscriptions/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...details,
          planId: selectedPlan.id,
          offerId: selectedOffer?.id,
        }),
      });
      const order = (await orderResponse.json()) as Record<string, unknown>;
      if (!orderResponse.ok)
        throw new Error(String(order.message ?? "Unable to start payment."));
      if (order.requiresPayment === false) {
        if (typeof order.licenseKey !== "string" || !order.licenseKey) {
          throw new Error("Unable to generate the activation key.");
        }
        setLicenseKey(order.licenseKey);
        setLicenseExpiresAt(typeof order.expiresAt === "string" ? order.expiresAt : "");
        setFreeActivation(true);
        setStep("SUCCESS");
        setBusy(false);
        return;
      }
      if (!window.Razorpay && (!(await loadRazorpay()) || !window.Razorpay))
        throw new Error(
          "Unable to load Razorpay. Check your internet connection and try again.",
        );
      let paymentCompleted = false;
      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: "AV Smartbilling",
        description: `${order.planName} activation plan`,
        order_id: order.razorpayOrderId,
        prefill: order.prefill,
        notes: { subscription_order_id: order.subscriptionOrderId },
        theme: { color: "#057c73" },
        modal: {
          confirm_close: true,
          ondismiss: () => {
            if (!paymentCompleted)
              void recordFailure({
                subscriptionOrderId: order.subscriptionOrderId,
                razorpayOrderId: order.razorpayOrderId,
                cancelled: true,
              });
            setBusy(false);
          },
        },
        handler: async (response: RazorpayResponse) => {
          paymentCompleted = true;
          setMessage("Payment received. Creating your activation key…");
          try {
            const verification = await fetch("/api/subscriptions/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                subscriptionOrderId: order.subscriptionOrderId,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              }),
            });
            const result = (await verification.json()) as {
              message?: string;
              licenseId?: string;
              licenseKey?: string;
              expiresAt?: string;
            };
            if (!verification.ok || !result.licenseKey) {
              setMessage(
                result.message ??
                  "Payment needs manual verification. Please contact support and do not pay again.",
              );
              setBusy(false);
              return;
            }
            if (hasActiveWebSession && result.licenseId) {
              await fetch("/api/auth/refresh-web-session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ licenseId: result.licenseId }),
              }).catch(() => null);
            }
            setLicenseKey(result.licenseKey);
            setLicenseExpiresAt(result.expiresAt ?? "");
            setFreeActivation(false);
            setStep("SUCCESS");
            setMessage("");
          } catch {
            setMessage(
              "Payment was received, but verification was interrupted. Please contact support and do not pay again.",
            );
          } finally {
            setBusy(false);
          }
        },
      });
      checkout.on("payment.failed", (response) => {
        paymentCompleted = true;
        const error = response.error ?? {};
        void recordFailure({
          subscriptionOrderId: order.subscriptionOrderId,
          razorpayOrderId: error.metadata?.order_id ?? order.razorpayOrderId,
          razorpayPaymentId: error.metadata?.payment_id,
          error,
          cancelled: false,
        });
        setMessage(
          error.description ?? "Payment failed. You can try again safely.",
        );
        setBusy(false);
      });
      checkout.open();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to start payment.",
      );
      setBusy(false);
    }
  }

  async function copyKey() {
    try {
      await navigator.clipboard.writeText(licenseKey);
      setCopied(true);
    } catch {
      setMessage(
        "Copy was blocked by the browser. Select the key and copy it manually.",
      );
    }
  }

  function finish() {
    setFinishConfirmOpen(true);
  }

  function confirmFinish() {
    setFinishConfirmOpen(false);
    setLicenseKey("");
    setLicenseExpiresAt("");
    router.push("/products");
  }

  if (step === "SUCCESS")
    return (
      <>
      <section className="mx-auto max-w-2xl border border-emerald-300 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-start gap-4">
          <span className="grid size-12 shrink-0 place-items-center bg-emerald-50 text-emerald-700">
            <CheckCircle2 size={26} />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[.16em] text-emerald-700">
              {freeActivation ? "Free plan activated" : "Payment successful"}
            </p>
            <h2 className="mt-1 text-3xl">Your activation key is ready</h2>
          </div>
        </div>
        <div className="mt-5 border border-amber-300 bg-amber-50 p-4">
          <p className="text-sm font-bold text-amber-900">
            One-time view — copy this key now.
          </p>
          <p className="mt-1 text-xs leading-5 text-amber-800">
            After you close or leave this page, the full key cannot be shown
            again.
          </p>
          <code className="mt-4 block select-all break-all text-center font-mono text-2xl font-black tracking-[.08em] text-[#26272a] sm:text-3xl">
            {licenseKey}
          </code>
          {licenseExpiresAt ? (
            <p className="mt-3 text-center text-sm font-semibold text-amber-950">
              License valid until {new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "long", year: "numeric" }).format(new Date(licenseExpiresAt))}
            </p>
          ) : null}
          <button
            type="button"
            onClick={copyKey}
            className="mt-4 flex h-11 w-full items-center justify-center gap-2 bg-[#057c73] text-xs font-bold uppercase tracking-[.1em] text-white"
          >
            <Copy size={17} />
            {copied ? "Copied to clipboard" : "Copy activation key"}
          </button>
        </div>
        {message ? (
          <p className="mt-4 bg-amber-50 p-3 text-sm text-amber-900">
            {message}
          </p>
        ) : null}
        <button
          type="button"
          onClick={finish}
          className="mt-4 h-11 w-full border border-[#057c73] text-xs font-bold uppercase tracking-[.1em] text-[#035f58]"
        >
          I saved the key — continue
        </button>
      </section>

      {finishConfirmOpen ? (
        <div
          className="fixed inset-0 z-[100] grid place-items-center bg-[#171b36]/65 p-4 backdrop-blur-[2px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setFinishConfirmOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="save-key-confirmation-title"
            aria-describedby="save-key-confirmation-description"
            className="w-full max-w-md overflow-hidden border border-[#dfe3e1] bg-white text-[#26272a] shadow-2xl"
          >
            <div className="border-b border-[#dfe3e1] bg-[#f4fbfa] px-5 py-4 sm:px-6">
              <div className="flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#d9efec] text-[#057c73]">
                  <ShieldCheck size={23} />
                </span>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.15em] text-[#057c73]">
                    Final confirmation
                  </p>
                  <h2 id="save-key-confirmation-title" className="mt-1 text-xl font-bold sm:text-2xl">
                    Have you safely saved the key?
                  </h2>
                </div>
              </div>
            </div>

            <div className="px-5 py-5 sm:px-6">
              <p id="save-key-confirmation-description" className="text-sm leading-6 text-[#5f6663]">
                This activation key is shown only once. After you continue, the full key will be cleared from this page and cannot be viewed again.
              </p>
              <div className="mt-4 border border-amber-300 bg-amber-50 p-3 text-xs font-semibold leading-5 text-amber-900">
                Make sure you copied it to a secure place before continuing.
              </div>

              <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  autoFocus
                  onClick={() => setFinishConfirmOpen(false)}
                  className="h-11 border border-[#cfd5d2] px-5 text-xs font-bold uppercase tracking-[.08em] text-[#475467] transition hover:bg-[#f4f5f4]"
                >
                  Not yet — go back
                </button>
                <button
                  type="button"
                  onClick={confirmFinish}
                  className="h-11 bg-[#057c73] px-5 text-xs font-bold uppercase tracking-[.08em] text-white transition hover:bg-[#046c64]"
                >
                  Yes, I saved it
                </button>
              </div>
            </div>
          </section>
        </div>
      ) : null}
      </>
    );

  return (
    <section className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div className="border border-[#dfe3e1] bg-white p-4 sm:p-5">
        <div className="mb-5 flex items-center gap-3 text-xs font-bold uppercase tracking-[.1em]">
          <span
            className={`grid size-7 place-items-center rounded-full ${step === "DETAILS" ? "bg-[#057c73] text-white" : "bg-emerald-50 text-emerald-700"}`}
          >
            {step === "DETAILS" ? "1" : <Check size={15} />}
          </span>
          <span>Shop details</span>
          <span className="h-px flex-1 bg-[#dfe3e1]" />
          <span
            className={`grid size-7 place-items-center rounded-full ${step === "PLAN" ? "bg-[#057c73] text-white" : "bg-[#edf0ef] text-[#6d716f]"}`}
          >
            2
          </span>
          <span>Choose plan</span>
        </div>
        {step === "DETAILS" ? (
          <form
            onSubmit={handleDetailsSubmit}
            className="grid gap-4 sm:grid-cols-2"
          >
            <Field
              label="Shop / business name"
              value={details.companyName}
              onChange={(value) => update("companyName", value)}
              minLength={2}
              required
            />
            <Field
              label="Contact person"
              value={details.contactPerson}
              onChange={(value) => update("contactPerson", value)}
              minLength={2}
              required
            />
            <Field
              label="Mobile number"
              value={details.phone}
              onChange={(value) =>
                update("phone", value.replace(/\D/g, "").slice(0, 10))
              }
              pattern="[6-9][0-9]{9}"
              inputMode="numeric"
              required
            />
            <Field
              label="Email address"
              value={details.email}
              onChange={(value) => update("email", value)}
              type="email"
              required
            />
            <Field
              label="GSTIN (optional)"
              value={details.gstin}
              onChange={(value) => update("gstin", value.slice(0, 15))}
              pattern="[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]"
            />
            <label className="sm:col-span-2">
              <span className="mb-2 block text-xs font-semibold text-[#475467]">
                Business address
              </span>
              <textarea
                value={details.address}
                onChange={(event) => update("address", event.target.value)}
                required
                minLength={5}
                maxLength={500}
                rows={3}
                className="focus-ring w-full border border-[#dfe3e1] bg-white px-3 py-2.5 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="flex h-12 items-center justify-center gap-2 bg-[#057c73] px-6 text-xs font-bold uppercase tracking-[.1em] text-white disabled:opacity-50 sm:col-span-2"
            >
              {busy ? <LoaderCircle className="animate-spin" size={17} /> : null}
              {busy ? "Checking mobile number…" : "Proceed to choose plan"}
            </button>
          </form>
        ) : (
          <div>
            {isFirstTimeCustomer === true ? (
              <div className="mb-4 flex items-center gap-2.5 rounded-lg border border-emerald-300 bg-emerald-50/90 p-3 text-xs text-emerald-950">
                <Sparkles size={17} className="shrink-0 text-emerald-600" />
                <div>
                  <strong className="font-bold">Welcome offer unlocked!</strong> For new mobile number <strong>{details.phone}</strong>, special first-time discounts are automatically applied below.
                </div>
              </div>
            ) : isFirstTimeCustomer === false ? (
              <div className="mb-4 flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <div>
                  <strong className="font-semibold">Welcome back!</strong> Mobile number <strong>{details.phone}</strong> is already registered. Standard pricing applies.
                </div>
              </div>
            ) : null}

            {hasUsedFreeTrial ? (
              <div className="mb-4 flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <AlertCircle size={17} className="shrink-0 text-amber-600" />
                <div>
                  <strong className="font-semibold">Free Trial already used:</strong> Mobile number <strong>{details.phone}</strong> has already used the Free Trail Plan. Please choose one of our other plans.
                </div>
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              {plans.map((plan) => {
                const isFreeTrial = isFreeTrialPlan(plan);
                const isTrialAlreadyUsed = isFreeTrial && hasUsedFreeTrial === true;
                const planDiscount = calculatePlanDiscount(
                  plan.priceInPaise,
                  plan.newUserDiscountType,
                  plan.newUserDiscountValue,
                );
                const isDiscountEligible = isFirstTimeCustomer === true && planDiscount.hasDiscount;
                const displayPrice = isDiscountEligible
                  ? planDiscount.discountedPriceInPaise
                  : plan.priceInPaise;

                return (
                  <button
                    type="button"
                    key={plan.id}
                    onClick={() => {
                      if (isTrialAlreadyUsed) {
                        setMessage("You have already used your Free Trail Plan, Please choose other plan");
                        return;
                      }
                      if (plan.purchasable) {
                        setSelectedPlanId(plan.id);
                      }
                    }}
                    disabled={!plan.purchasable || isTrialAlreadyUsed}
                    className={`relative border p-4 text-left transition disabled:cursor-not-allowed disabled:bg-[#f4f5f4] disabled:opacity-75 ${selectedPlanId === plan.id ? "border-[#057c73] bg-[#e6f2f0] ring-1 ring-[#057c73]" : "border-[#dfe3e1] hover:border-[#8a908d]"}`}
                  >
                    <span className="block text-xl font-bold">{plan.name}</span>
                    {isTrialAlreadyUsed ? (
                      <span className="mt-1 inline-block rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800">
                        Already Used
                      </span>
                    ) : !plan.purchasable ? (
                      <span className="mt-1 inline-block bg-[#e6f2f0] px-2 py-1 text-[9px] font-bold uppercase tracking-[.1em] text-[#057c73]">
                        Coming soon
                      </span>
                    ) : null}
                    <span className="mt-1 block text-xs leading-5 text-[#6d716f]">
                      {plan.description}
                    </span>
                    {isDiscountEligible ? (
                      <div className="mt-3">
                        <div className="flex items-baseline gap-2">
                          <strong className="block text-xl font-bold text-emerald-800">
                            {formatMoney(displayPrice)}{" "}
                            <small className="text-xs font-normal text-[#6d716f]">
                              / {plan.interval.toLowerCase()}
                            </small>
                          </strong>
                          <span className="text-xs text-[#8a908d] line-through">
                            {formatMoney(plan.priceInPaise)}
                          </span>
                        </div>
                        <span className="mt-1 inline-block rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                          🎉 {planDiscount.discountLabel}
                        </span>
                      </div>
                    ) : (
                      <div className="mt-3">
                        <strong className="block text-xl">
                          {formatMoney(plan.priceInPaise)}{" "}
                          <small className="text-xs font-normal text-[#6d716f]">
                            / {plan.interval.toLowerCase()}
                          </small>
                        </strong>
                        {planDiscount.hasDiscount && isFirstTimeCustomer === null ? (
                          <span className="mt-1 inline-block rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                            First-time offer: {planDiscount.discountLabel}
                          </span>
                        ) : null}
                      </div>
                    )}
                    <span className="mt-2 block text-xs text-[#475467]">
                      {plan.maxDevices} device{plan.maxDevices === 1 ? "" : "s"} ·{" "}
                      {plan.validationWindowDays}-day offline validation
                    </span>
                    <span className="mt-1 block text-xs font-medium text-[#475467]">
                      {plan.allowOnlineBilling ? "Offline + Online billing" : "Offline billing only"} · {plan.allowCloudBackup ? "Cloud backup" : "No cloud backup"} · {plan.allowReportsExports ? "Reports & exports" : "No reports or exports"}
                    </span>
                    {plan.features.length ? (
                      <ul className="mt-3 space-y-1.5 border-t border-[#dfe3e1] pt-3 text-xs text-[#475467]">
                        {plan.features.map((feature) => (
                          <li key={feature} className="flex gap-1.5">
                            <Check size={13} className="mt-0.5 shrink-0 text-[#057c73]" />
                            {feature}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {selectedPlanId === plan.id ? (
                      <CheckCircle2
                        className="absolute right-4 top-4 text-[#057c73]"
                        size={20}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>

            {selectedPlan && availableOffers.length > 0 ? (
              <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles size={16} className="text-emerald-700 shrink-0" />
                  <h3 className="text-sm font-bold text-emerald-950">
                    Offers Available for {selectedPlan.name} (Choose 1 offer)
                  </h3>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {availableOffers.map((offer) => {
                    const calc = calculateOfferDiscount(selectedPlan.priceInPaise, offer);
                    const isSelected = selectedOffer?.id === offer.id;
                    return (
                      <button
                        type="button"
                        key={offer.id}
                        onClick={() => setChosenOfferId(offer.id)}
                        className={`flex items-start justify-between rounded-lg border p-3 text-left transition ${
                          isSelected
                            ? "border-emerald-600 bg-white shadow-sm ring-2 ring-emerald-600/30"
                            : "border-emerald-200/80 bg-white/70 hover:bg-white"
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-900">{offer.name}</span>
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-emerald-800">
                              {calc.discountLabel}
                            </span>
                          </div>
                          {offer.isFirstTimeOnly ? (
                            <span className="block text-[10px] font-medium text-emerald-700">
                              ★ Exclusive for First-Time Shop Owners
                            </span>
                          ) : null}
                          <span className="block text-xs font-bold text-emerald-900">
                            Pay {formatMoney(calc.discountedPriceInPaise)}{" "}
                            <span className="text-[10px] font-normal text-slate-500 line-through">
                              {formatMoney(selectedPlan.priceInPaise)}
                            </span>
                          </span>
                        </div>
                        <div
                          className={`mt-0.5 h-4 w-4 rounded-full border flex items-center justify-center ${
                            isSelected
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-slate-300"
                          }`}
                        >
                          {isSelected ? <Check size={11} strokeWidth={3} /> : null}
                        </div>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setChosenOfferId("none")}
                    className={`flex items-center justify-between rounded-lg border p-3 text-left transition ${
                      selectedOffer === null
                        ? "border-slate-600 bg-white shadow-sm ring-2 ring-slate-600/20"
                        : "border-slate-200 bg-white/70 hover:bg-white"
                    }`}
                  >
                    <div>
                      <span className="text-xs font-semibold text-slate-800">No Offer</span>
                      <span className="block text-[11px] text-slate-500">
                        Pay standard {formatMoney(selectedPlan.priceInPaise)}
                      </span>
                    </div>
                    <div
                      className={`h-4 w-4 rounded-full border flex items-center justify-center ${
                        selectedOffer === null
                          ? "border-slate-700 bg-slate-700 text-white"
                          : "border-slate-300"
                      }`}
                    >
                      {selectedOffer === null ? <Check size={11} strokeWidth={3} /> : null}
                    </div>
                  </button>
                </div>
              </div>
            ) : null}
            {plansUnavailable ? (
              <p className="mt-4 bg-rose-50 p-3 text-sm text-rose-700">
                Plans are temporarily unavailable. Please try again later.
              </p>
            ) : !plans.some((plan) => plan.purchasable) ? (
              <p className="mt-4 bg-amber-50 p-3 text-sm text-amber-800">
                The displayed plans are coming soon and are not available for purchase yet.
              </p>
            ) : null}
            {message ? (
              <p className="mt-4 bg-amber-50 p-3 text-sm leading-6 text-amber-900">
                {message}
              </p>
            ) : null}
            <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
              <button
                type="button"
                onClick={() => setStep("DETAILS")}
                disabled={busy}
                className="h-12 border border-[#dfe3e1] px-6 text-xs font-bold uppercase tracking-[.1em]"
              >
                Back
              </button>
              <button
                type="button"
                onClick={pay}
                disabled={busy || !selectedPlan?.purchasable}
                className="flex h-12 items-center justify-center gap-2 bg-[#057c73] px-7 text-xs font-bold uppercase tracking-[.1em] text-white disabled:opacity-50"
              >
                {busy ? (
                  <LoaderCircle className="animate-spin" size={17} />
                ) : effectivePayableAmount === 0 ? (
                  <KeyRound size={17} />
                ) : (
                  <CreditCard size={17} />
                )}
                {busy
                  ? "Please wait…"
                  : effectivePayableAmount === 0
                    ? "Generate activation key"
                    : `Pay ${formatMoney(effectivePayableAmount)}`}
              </button>
            </div>
          </div>
        )}
      </div>
      <aside className="h-fit border border-[#dfe3e1] bg-white p-4">
        <ShieldCheck size={24} className="text-[#057c73]" />
        <h2 className="mt-3 text-xl">Secure activation</h2>
        <ul className="mt-3 space-y-2 text-xs leading-5 text-[#6d716f]">
          {effectivePayableAmount === 0 ? (
            <li className="flex gap-2">
              <Check size={15} className="mt-0.5 shrink-0 text-[#057c73]" />
              Free plans do not open Razorpay or require payment.
            </li>
          ) : (
            <>
              <li className="flex gap-2">
                <Check size={15} className="mt-0.5 shrink-0 text-[#057c73]" />
                Razorpay securely handles payment details.
              </li>
              <li className="flex gap-2">
                <Check size={15} className="mt-0.5 shrink-0 text-[#057c73]" />
                The server verifies the order, amount, and captured payment.
              </li>
            </>
          )}
          <li className="flex gap-2">
            <Check size={15} className="mt-0.5 shrink-0 text-[#057c73]" />
            Your license is generated securely and the full key is shown only once.
          </li>
        </ul>
        {selectedPlan ? (
          <div className="mt-4 border-t border-[#dfe3e1] pt-3">
            <span className="text-xs text-[#6d716f]">Selected plan</span>
            <strong className="mt-1 block">{selectedPlan.name}</strong>
            {selectedOfferDiscount.hasDiscount ? (
              <div className="mt-2 space-y-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs">
                <div className="flex justify-between text-[#6d716f]">
                  <span>Regular price:</span>
                  <span className="line-through">{formatMoney(selectedPlan.priceInPaise)}</span>
                </div>
                <div className="flex justify-between font-semibold text-emerald-800">
                  <span>Applied offer ({selectedOffer?.name}):</span>
                  <span>-{formatMoney(selectedOfferDiscount.discountAmountInPaise)} ({selectedOfferDiscount.discountLabel})</span>
                </div>
                <div className="flex justify-between border-t border-emerald-200/80 pt-1.5 font-bold text-emerald-950">
                  <span>Payable amount:</span>
                  <span className="text-base text-emerald-800">{formatMoney(effectivePayableAmount)}</span>
                </div>
              </div>
            ) : (
              <span className="mt-1 block text-lg font-bold">
                {formatMoney(selectedPlan.priceInPaise)}
              </span>
            )}
          </div>
        ) : null}
      </aside>
    </section>
  );
}

function Field({
  label,
  value,
  onChange,
  ...props
}: { label: string; value: string; onChange: (value: string) => void } & Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange"
>) {
  return (
    <label>
      <span className="mb-2 block text-xs font-semibold text-[#475467]">
        {label}
      </span>
      <input
        {...props}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="focus-ring h-11 w-full border border-[#dfe3e1] bg-white px-3 text-sm"
      />
    </label>
  );
}
