"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCan } from "@/hooks/use-can";
import { ANY_CHANGE, builtInRoleFor } from "@/lib/capabilities";
import { shortLabel, teamApi } from "@/lib/team";
import { whoCan } from "@/lib/roles";
import { Callout } from "./callout";
import { buttonClass, linkButton } from "./ui";
import { Page } from "./page";

/**
 * Renders its children only for someone whose role includes `need` (a
 * capability key, or `ANY_CHANGE`). Anyone else sees why the page is closed
 * to them: the permission it needs by name, who holds it, and who can give
 * it to them, instead of being sent away without a word.
 */
export function RoleGuard({ need, children }: { need: string; children: ReactNode }) {
  const { ready, failed, can } = useCan();
  const inSettings = (usePathname() ?? "").startsWith("/settings");
  const denied = ready && !failed && !can(need);
  const label = usePermissionLabel(denied && need !== ANY_CHANGE ? need : null);

  if (!ready) return null;
  if (!failed && can(need)) return <>{children}</>;

  return (
    <Page>
      <div className="max-w-xl" data-testid={failed ? "role-check-failed" : "role-denied"}>
      <Callout
        variant={failed ? "error" : "info"}
        title={failed ? "Could not check your access" : "This page needs a different role"}
      >
        {failed ? (
          <p>We couldn&rsquo;t read your role just now, so this page isn&rsquo;t shown yet.</p>
        ) : (
          <p>
            {`Only ${whoCan(builtInRoleFor(need))} can open this page.`}
            {need === ANY_CHANGE ? (
              " A custom role that includes it can too. Ask them if you need a change here."
            ) : (
              <>
                {" It needs the "}
                <strong className="font-semibold text-fg" data-testid="needed-permission">
                  {label}
                </strong>
                {" permission. An owner or admin can give it to you with a custom role in "}
                <Link href="/settings/team" className={linkButton}>
                  Settings, Members and roles
                </Link>
                .
              </>
            )}
          </p>
        )}
        <p className="flex flex-wrap items-center gap-3 pt-1">
          {failed && (
            <button type="button" onClick={() => window.location.reload()} className={buttonClass("secondary", "sm")}>
              Try again
            </button>
          )}
          <Link href={inSettings ? "/settings" : "/"} className={linkButton}>
            {inSettings ? "Back to Settings" : "Back to Runs"}
          </Link>
        </p>
      </Callout>
      </div>
    </Page>
  );
}

/**
 * A capability's name as the role editor shows it, read from the gateway's
 * table only when a page is closed to someone; its key until then.
 */
function usePermissionLabel(key: string | null): string {
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    if (!key) return;
    let live = true;
    teamApi
      .permissions()
      .then((p) => {
        const c = p.capabilities.find((x) => x.key === key);
        if (live && c) setLabel(shortLabel(c));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [key]);
  return label ?? key ?? "";
}
