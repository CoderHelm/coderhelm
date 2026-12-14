"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { can } from "@/lib/capabilities";
import { runtimeConfig } from "@/lib/runtime-config";
import { Menu, type MenuAction } from "./menu";
import { SETTINGS_ITEMS, SETTINGS_TABS } from "./settings-items";
import { focusRing } from "./ui";
import { analyticsAllowed, openCookieChoice } from "@/components/google-analytics";

/** Who is signed in, as /api/me says. */
export interface AccountPerson {
  email: string;
  github_login: string | null;
  avatar_url: string;
  /** The name their sign-in gave (Google, Microsoft, Okta or GitHub), when it gave one. */
  name?: string | null;
  capabilities?: string[];
  role?: string;
}

/** The name to show: theirs, else the part of the email before the @, else the GitHub login. */
export function displayName(p: AccountPerson): string {
  return p.name?.trim() || p.email.split("@")[0] || p.github_login || "You";
}

/** One or two letters for the avatar, from the name shown (never from the email's domain). */
export function initials(name: string): string {
  const words = name.split(/[\s._-]+/).filter((w) => /\p{L}|\p{N}/u.test(w));
  if (!words.length) return "?";
  const first = Array.from(words[0])[0];
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : "";
  return (first + last).toUpperCase();
}

/** The small line under the name: the GitHub login when one is linked, else the email. */
export function secondLine(p: AccountPerson): string {
  return p.github_login ? `@${p.github_login}` : p.email;
}

function Avatar({ person, name, size }: { person: AccountPerson; name: string; size: string }) {
  const [broken, setBroken] = useState(false);
  if (person.avatar_url && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={person.avatar_url} alt="" onError={() => setBroken(true)} className={`${size} shrink-0 rounded-full object-cover`} />
    );
  }
  return (
    <span aria-hidden="true" className={`${size} shrink-0 rounded-full bg-control text-fg-secondary text-xs font-medium flex items-center justify-center`}>
      {initials(name)}
    </span>
  );
}

/**
 * The person at the foot of the sidebar: their picture, name and one quiet
 * line, as one button. It opens the account menu above it: the full email,
 * their own settings pages, the install's version, and Sign out.
 */
export function AccountMenu({ person, onSignOut }: { person: AccountPerson; onSignOut: () => void }) {
  const router = useRouter();
  const name = displayName(person);
  const sub = secondLine(person);
  const version = runtimeConfig().version;
  const [local, domain] = splitEmail(person.email);

  // Your own pages, by the names they have as tabs of Your account, then the
  // AI tools you connected (they act as you; the page is under Knowledge).
  const own = SETTINGS_TABS.account.filter((t) => {
    const item = SETTINGS_ITEMS.find((i) => i.href === t.href);
    return !item || can(person, item.view);
  });
  const items: MenuAction[] = [
    ...own.map((t) => ({ label: t.label, onSelect: () => router.push(t.href) })),
    { label: "Your AI tools", onSelect: () => router.push("/connect") },
    { label: "All settings", onSelect: () => router.push("/settings") },
    // Hosted only: a self-hosted install loads no analytics, so there is no choice to make.
    ...(analyticsAllowed() ? [{ label: "Cookie settings", onSelect: openCookieChoice }] : []),
    { label: "Sign out", onSelect: onSignOut, divider: true },
  ];

  return (
    <Menu
      label="Account"
      side="top"
      align="start"
      width="w-64"
      items={items}
      header={
        <div className="border-b border-line px-3 pt-2 pb-2 mb-1" data-testid="account-menu-header">
          <p className="truncate text-sm font-medium text-fg">{name}</p>
          {person.email && (
            // The whole address, selectable; a long one breaks after the @ first.
            <p className="mt-0.5 select-text text-xs text-fg-secondary [overflow-wrap:anywhere]" data-testid="account-email">
              {local}
              {domain && (
                <>
                  <wbr />@{domain}
                </>
              )}
            </p>
          )}
          {person.github_login && <p className="truncate text-xs text-fg-muted">GitHub @{person.github_login}</p>}
        </div>
      }
      footer={
        version ? (
          <p className="mt-1 border-t border-line px-3 pt-2 pb-1 text-xs text-fg-muted" data-testid="install-version">
            CoderHelm {version}
          </p>
        ) : null
      }
      trigger={
        <button
          type="button"
          data-testid="account-button"
          title={person.email || name}
          className={`flex w-full min-w-0 items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-hover data-[state=open]:bg-hover max-md:min-h-[3.375rem] max-md:px-3 cursor-pointer ${focusRing}`}
        >
          <Avatar person={person} name={name} size="w-7 h-7" />
          <span className="min-w-0 flex-1">
            <span className="sr-only">Account: </span>
            <span className="block truncate text-sm font-medium text-fg" data-testid="account-name">{name}</span>
            <span className="block truncate text-xs text-fg-muted" data-testid="account-sub">{sub}</span>
          </span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-fg-subtle shrink-0" aria-hidden="true">
            <polyline points="7 15 12 20 17 15" />
            <polyline points="7 9 12 4 17 9" />
          </svg>
        </button>
      }
    />
  );
}

function splitEmail(email: string): [string, string] {
  const at = email.lastIndexOf("@");
  return at > 0 ? [email.slice(0, at), email.slice(at + 1)] : [email, ""];
}
