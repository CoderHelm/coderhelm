"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { FlagState } from "./use-plugins-flag";

// Whether the team's `local_runs` flag is on, from `/api/me` (read once per
// page load). A backend that doesn't send it, or a failed read, counts as
// off, so nothing of local runs shows on a team that hasn't got them.

let cached: Promise<boolean> | null = null;

function readFlag(): Promise<boolean> {
  if (!cached) {
    cached = api
      .me()
      .then((r) => !!r.flags?.local_runs)
      .catch(() => {
        cached = null;
        return false;
      });
  }
  return cached;
}

/** Forget the cached answer (after a platform admin switches the flag). */
export function resetLocalRunsFlag() {
  cached = null;
}

export function useLocalRunsFlag(): FlagState {
  const [state, setState] = useState<FlagState>("checking");
  useEffect(() => {
    let live = true;
    readFlag().then((on) => live && setState(on ? "on" : "off"));
    return () => {
      live = false;
    };
  }, []);
  return state;
}
