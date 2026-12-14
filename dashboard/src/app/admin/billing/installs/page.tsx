"use client";

/**
 * `/admin/billing/installs` (spec 16.15): every self-hosted install that uses
 * CoderHelm's relay, with its billing state, the team that pays, its release,
 * and the filter "Too old for relay billing" (installs below the first release
 * that understands relay billing are served whatever their state, so their
 * billing emails ask them to update). Staff can set an install to
 * grandfathered, a free month, or stopped, with a reason.
 */

import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { ApiError } from "@/lib/api";
import { billingDate } from "@/lib/billing";
import { RELAY_LOOK, relayLook, staffApi, takePending, type PendingAction, type StaffInstallRow } from "@/lib/billing-staff";
import { ActionDialog, type ActionSpec } from "@/components/billing-staff/action-dialog";
import { Chip, List, ListEmpty, ListError, ListRow, ListSkeleton, ListToolbar, useListParams } from "@/components/list";
import { Page, PageHeader } from "@/components/page";
import { useToast } from "@/components/toast";

const PATH = "/admin/billing/installs";

type SetTo = "grandfathered" | "free_month" | "stopped";

const SET_WORDS: Record<SetTo, { title: string; body: string; confirm: string; danger?: boolean }> = {
  grandfathered: {
    title: "Make this install grandfathered?",
    body: "The relay is free for it from now on: no banner, no billing card except the thank-you line.",
    confirm: "Grandfather",
  },
  free_month: {
    title: "Give this install a free month?",
    body: "The relay is free for 30 days from today. After that, its admins are asked to set up billing.",
    confirm: "Start a free month",
  },
  stopped: {
    title: "Stop the relay for this install?",
    body: "CoderHelm stops forwarding GitHub events, minting tokens, relaying Jira and sending email for it. Everything else on the install keeps working, and its admins see how to switch each part to their own.",
    confirm: "Stop the relay",
    danger: true,
  },
};

export default function StaffInstallsPage() {
  return (
    <Suspense fallback={<Page><ListSkeleton rows={4} /></Page>}>
      <Installs />
    </Suspense>
  );
}

function Installs() {
  const { toast } = useToast();
  const [rows, setRows] = useState<StaffInstallRow[] | null>(null);
  const [minVersion, setMinVersion] = useState<string | undefined>();
  const [state, setState] = useState<"loading" | "ready" | "denied" | "missing" | "error">("loading");
  const [error, setError] = useState("");
  const [params, setParams] = useListParams({ q: "", show: "all" });
  const [spec, setSpec] = useState<ActionSpec | null>(null);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState("");
  const [pending, setPending] = useState<PendingAction | null>(null);

  const load = useCallback(() => {
    setError("");
    staffApi
      .installs()
      .then((r) => {
        setRows(r.installs);
        setMinVersion(r.min_version);
        setState("ready");
      })
      .catch((e: unknown) => {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) setState("denied");
        else if (e instanceof ApiError && (e.status === 404 || e.status === 405)) setState("missing");
        else {
          setError(e instanceof Error ? e.message : "The request failed.");
          setState("error");
        }
      });
  }, []);
  useEffect(load, [load]);

  const specOf = useCallback(
    (row: StaffInstallRow, to: SetTo): ActionSpec => ({
      action: "install",
      title: SET_WORDS[to].title,
      body: () => (
        <p>
          <span className="font-medium text-fg">{row.address || row.cloudfront || row.install_id}</span>. {SET_WORDS[to].body}
        </p>
      ),
      confirm: () => SET_WORDS[to].confirm,
      danger: SET_WORDS[to].danger,
      run: (_f, reason, key) => staffApi.install(row.install_id, { state: to, reason }, key),
      done: () => `${row.address || row.cloudfront || row.install_id}: ${RELAY_LOOK[to].label.toLowerCase()}.`,
    }),
    [],
  );

  const start = (row: StaffInstallRow, to: SetTo) => {
    setPending(null);
    setTarget(`${row.install_id}|${to}`);
    setSpec(specOf(row, to));
    setOpen(true);
  };

  // Back from signing in again: the change that asked for it opens again.
  useEffect(() => {
    if (!rows) return;
    const p = takePending(PATH);
    if (!p || p.action !== "install") return;
    const [id, to] = p.target.split("|");
    const row = rows.find((r) => r.install_id === id);
    if (!row || !(to in SET_WORDS)) return;
    setPending(p);
    setTarget(p.target);
    setSpec(specOf(row, to as SetTo));
    setOpen(true);
  }, [rows, specOf]);

  const words = params.q.toLowerCase().split(/\s+/).filter(Boolean);
  const searched = useMemo(
    () =>
      (rows ?? []).filter((r) => {
        const hay = `${r.address} ${r.cloudfront ?? ""} ${r.install_id} ${r.billing_team_name ?? ""} ${r.billing_team ?? ""} ${r.version ?? ""}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      }),
    [rows, words],
  );
  const count = (f: (r: StaffInstallRow) => boolean) => searched.filter(f).length;
  const show = ["all", "old", "stopped", "free_month", "paying"].includes(params.show) ? params.show : "all";
  const match = (r: StaffInstallRow) =>
    show === "all" ||
    (show === "old" && r.too_old) ||
    (show === "stopped" && (r.state === "stopped" || r.state === "grace")) ||
    (show === "free_month" && r.state === "free_month") ||
    (show === "paying" && (r.state === "paid" || r.state === "included" || r.state === "past_due"));
  const shown = searched.filter(match);
  const filtered = !!params.q || show !== "all";
  const clear = () => setParams({ q: "", show: "all" });

  if (state === "denied") {
    return (
      <Page>
        <PageHeader detail crumb={false} title="Access denied" lead="This page is only for CoderHelm platform administrators." />
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        title="Relay installs"
        lead={`Self-hosted installs that use CoderHelm's relay, and who pays for each.${minVersion ? ` Relay billing reaches installs on ${minVersion} or later; older ones are served whatever their state.` : ""}`}
      />
      <div className="mt-6 space-y-4">
        {state === "error" ? (
          <ListError title="Couldn't load the relay installs" onRetry={load}>
            {error}
          </ListError>
        ) : state === "missing" ? (
          <ListError title="This gateway can't list relay installs yet">
            {"It doesn't have the staff read for relay installs. Each team's own billing page still lists the installs it pays for."}
          </ListError>
        ) : rows === null ? (
          <ListSkeleton rows={4} label="Loading relay installs" />
        ) : (
          <>
            <ListToolbar
              search={{ value: params.q, onChange: (v) => setParams({ q: v }, { replace: true }), placeholder: "Search address, team, id or version", label: "Search relay installs" }}
              status={{
                label: "Show installs",
                value: show,
                onChange: (v) => setParams({ show: v }),
                options: [
                  { value: "all", label: "All", count: searched.length },
                  { value: "paying", label: "Paid or included", count: count((r) => r.state === "paid" || r.state === "included" || r.state === "past_due"), tone: "success" },
                  { value: "free_month", label: "Free month", count: count((r) => r.state === "free_month"), tone: "neutral" },
                  { value: "stopped", label: "Stopped or grace", count: count((r) => r.state === "stopped" || r.state === "grace"), tone: "danger" },
                  { value: "old", label: "Too old for relay billing", count: count((r) => r.too_old), tone: "waiting" },
                ],
              }}
              summary={`Showing ${shown.length} of ${rows.length}`}
              onClear={filtered ? clear : undefined}
            />
            {shown.length === 0 ? (
              <ListEmpty title={rows.length === 0 ? "No install uses the relay yet" : "No installs match"} onClear={filtered ? clear : undefined} />
            ) : (
              <List label="Relay installs">
                {shown.map((r) => {
                  const look = relayLook(r.state);
                  return (
                    <ListRow
                      key={r.install_id}
                      testId="staff-install"
                      data={{ install: r.install_id, state: r.state }}
                      status={{ tone: look.tone }}
                      title={r.address || r.cloudfront || r.install_id}
                      titleText={r.address || r.cloudfront || r.install_id}
                      meta={[
                        r.billing_team ? (
                          <Link key="t" href={`/admin/billing/teams?id=${encodeURIComponent(r.billing_team)}`} className="underline underline-offset-4 hover:text-fg">
                            {r.billing_team_name || r.billing_team}
                          </Link>
                        ) : (
                          "No billing team"
                        ),
                        r.version ? `Release ${r.version}` : "Release unknown",
                        r.state === "free_month" && r.free_until ? `Free until ${billingDate(r.free_until)}` : r.since ? `Since ${billingDate(r.since)}` : null,
                        r.address && r.cloudfront ? r.cloudfront : null,
                      ]}
                      chips={
                        <>
                          {r.too_old && <Chip tone="waiting">Too old for relay billing</Chip>}
                          <Chip tone={look.tone}>{look.label}</Chip>
                        </>
                      }
                      menu={[
                        { label: "Grandfather", onSelect: () => start(r, "grandfathered"), disabled: r.state === "grandfathered" },
                        { label: "Give a free month", onSelect: () => start(r, "free_month") },
                        { label: "Stop the relay", onSelect: () => start(r, "stopped"), disabled: r.state === "stopped", danger: true, divider: true },
                      ]}
                      menuLabel={`Change the relay for ${r.address || r.cloudfront || r.install_id}`}
                    />
                  );
                })}
              </List>
            )}
          </>
        )}
      </div>
      <ActionDialog
        spec={spec}
        open={open}
        onOpenChange={setOpen}
        path={PATH}
        target={target}
        initial={pending}
        onDone={(m) => {
          toast(m, "success");
          load();
        }}
      />
    </Page>
  );
}
