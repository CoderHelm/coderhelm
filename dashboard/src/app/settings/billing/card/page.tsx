"use client";

/**
 * `/settings/billing/card`: the card form as a page, for the links in
 * billing emails ("Update card", spec 12.11 and 12.5) and anyone who opens
 * it directly. With an invoice waiting (past due, restricted) it pays it
 * with the new card. On Billing itself the same form opens as a dialog
 * (components/billing/card-dialog.tsx). Like every billing page it exists
 * only where billing does; anywhere else it is a page that isn't there.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import NotFound from "@/app/not-found";
import { OwnTitle } from "@/components/page";
import { CardForm } from "@/components/billing/card-dialog";
import { CardFieldSkeleton } from "@/components/billing/card-field";
import { Callout } from "@/components/callout";
import { EmptyState } from "@/components/empty-state";
import { Page, PageHeader, cardClass } from "@/components/page";
import { buttonClass } from "@/components/ui";
import { useCan } from "@/hooks/use-can";
import { billingApi, money, useBillingAccess, type BillingConfig, type BillingSummary } from "@/lib/billing";
import { CHECKOUT_COPY, fill } from "@/lib/billing-copy";

export default function CardPage() {
  const { ready, me } = useCan();
  const access = useBillingAccess(me, ready);
  if (access.kind === "loading") return <Loading />;
  if (access.kind === "hidden") return <Hidden />;
  return <ForTeam config={access.config} />;
}

function ForTeam({ config }: { config: BillingConfig }) {
  const router = useRouter();
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    billingApi.summary().then(setSummary, () => setFailed(true));
  }, []);
  if (failed) {
    return (
      <Page>
        <PageHeader title="Replace card" />
        <div className="mt-6 max-w-xl">
          <Callout variant="error" title="We couldn't load billing.">
            <p>{"Your plan isn't affected. Reload the page to try again."}</p>
          </Callout>
        </div>
      </Page>
    );
  }
  if (!summary) return <Loading />;
  if (summary.internal || !summary.can_manage) {
    const names = summary.managers.map((m) => m.name).join(" and ");
    return (
      <Page>
        <PageHeader title="Replace card" />
        <div className="mt-6 max-w-xl" data-testid="card-no-permission">
          <EmptyState title={summary.internal ? "This team is internal" : names ? fill(CHECKOUT_COPY.noPermission, { names }) : "Billing is managed by your team's owners and admins."}>
            {summary.internal ? "It isn't billed." : CHECKOUT_COPY.noPermissionHint}
          </EmptyState>
        </div>
      </Page>
    );
  }
  if (saved) {
    return (
      <Page>
        <PageHeader title="Card saved" />
        <div className="mt-6 max-w-xl" data-testid="card-saved">
          <EmptyState
            title={saved}
            action={
              <Link href="/settings/billing" className={buttonClass("primary", "md")}>
                Go to billing
              </Link>
            }
          >
            {summary.default_pm ? `Charged from now on: card ending ${summary.default_pm.last4}.` : null}
          </EmptyState>
        </div>
      </Page>
    );
  }
  const inv = summary.open_invoice;
  const pay = inv ? { invoiceId: inv.id, amount: inv.amount_due } : undefined;
  return (
    <Page>
      <PageHeader title={pay ? `Update card and pay ${money(pay.amount)}` : "Replace card"} lead={pay ? "The new card pays the open invoice now and is charged from then on." : "The new card is charged from now on; the old one is removed."} />
      <div className={`mt-6 max-w-xl ${cardClass} p-5`} data-testid="card-page">
        <CardForm
          config={config}
          summary={summary}
          pay={pay}
          onDone={setSummary}
          onClose={() => router.push("/settings/billing")}
          onSaved={setSaved}
          cancel={
            <Link href="/settings/billing" className={buttonClass("secondary", "md")}>
              Cancel
            </Link>
          }
        />
      </div>
    </Page>
  );
}

function Loading() {
  return (
    <Page>
      <div aria-busy="true" aria-label="Loading billing" className="mx-auto mt-16 max-w-xl">
        <div className={`${cardClass} p-5`}>
          <CardFieldSkeleton />
        </div>
      </div>
    </Page>
  );
}

/** Where billing doesn't exist: the app's own "Page not found", which carries its own heading. */
function Hidden() {
  return (
    <>
      <OwnTitle />
      <NotFound />
    </>
  );
}
