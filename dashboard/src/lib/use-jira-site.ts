"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { setLinkContext } from "@/lib/links";

let known: string | null | undefined;
let pending: Promise<string | null> | null = null;

/** The team's Jira site (from its Jira connection), once read; null when none is connected. Feeds `ticketUrl`. */
export function useJiraSite(): string | null {
  const [site, setSite] = useState<string | null>(known ?? null);
  useEffect(() => {
    if (known !== undefined) return;
    pending ??= api
      .getJiraConfig()
      .then((c) => c.site_url || null)
      .catch(() => null);
    let live = true;
    pending.then((s) => {
      known = s;
      setLinkContext({ jiraSite: s });
      if (live) setSite(s);
    });
    return () => {
      live = false;
    };
  }, []);
  return site;
}
