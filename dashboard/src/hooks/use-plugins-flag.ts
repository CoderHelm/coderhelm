"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { pluginsApi } from "@/lib/plugins";

// Whether the team's `plugins` flag is on. `/api/me` says so on every page
// (no extra request): the menu reads only that. A plugin page says "off"
// only when the server says off: when `/api/me` doesn't say on, it asks
// `GET /api/plugins/flag`, and a failed read is "error" with a retry, never
// "off". Each answer is read once per page load and shared.

export type FlagState = "checking" | "on" | "off" | "error";

export interface PluginsFlag {
  state: FlagState;
  /** The caller may switch plugins on here (a platform admin, or a self-hosted install's owner). */
  canToggle: boolean;
  /** A self-hosted install: its own admins switch plugins, not CoderHelm support. */
  selfHosted: boolean;
  /** Ask again (after a failed read). */
  retry: () => void;
  /** Switch plugins on or off for the team (`canToggle` only); every reader updates. */
  setOn: (on: boolean) => Promise<void>;
}

interface Read {
  on: boolean;
  canToggle: boolean;
  selfHosted: boolean;
}

let cached: Promise<Read> | null = null;
let fromMe: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

/** What `/api/me` says (the menu): no request beyond it, a failed read is not on. */
function readMe(): Promise<boolean> {
  if (!fromMe) {
    fromMe = api
      .me()
      .then((me) => !!me?.flags?.plugins)
      .catch(() => {
        fromMe = null;
        return false;
      });
  }
  return fromMe;
}

async function ask(): Promise<Read> {
  if (await readMe()) return { on: true, canToggle: false, selfHosted: false };
  // Not on, or `/api/me` didn't answer: the flag's own route decides, and
  // its failure is an error, not "off".
  const f = await pluginsApi.flag();
  if (f.enabled) {
    // `/api/me` missed it: the menu shows Plugins too.
    fromMe = Promise.resolve(true);
    queueMicrotask(changed);
  }
  return { on: !!f.enabled, canToggle: !!f.can_toggle, selfHosted: !!f.self_hosted };
}

function readFlag(): Promise<Read> {
  if (!cached) {
    cached = ask().catch((e) => {
      // A blip: ask again next time.
      cached = null;
      throw e;
    });
  }
  return cached;
}

function changed() {
  for (const l of listeners) l();
}

/** Forget the cached answer (after a platform admin switches the flag). */
export function resetPluginsFlag() {
  cached = null;
  fromMe = null;
  changed();
}

/** The flag with who may switch it, a retry, and the switch. */
export function usePluginsFlagDetail(): PluginsFlag {
  const [read, setRead] = useState<{ state: FlagState; r?: Read }>({ state: "checking" });
  const [round, setRound] = useState(0);
  useEffect(() => {
    const again = () => setRound((n) => n + 1);
    listeners.add(again);
    return () => {
      listeners.delete(again);
    };
  }, []);
  useEffect(() => {
    let live = true;
    readFlag().then(
      (r) => live && setRead({ state: r.on ? "on" : "off", r }),
      () => live && setRead({ state: "error" }),
    );
    return () => {
      live = false;
    };
  }, [round]);
  const retry = useCallback(() => {
    setRead({ state: "checking" });
    resetPluginsFlag();
  }, []);
  const setOn = useCallback(async (on: boolean) => {
    const r = await pluginsApi.setFlag(on);
    cached = Promise.resolve({ on: !!r.enabled, canToggle: true, selfHosted: read.r?.selfHosted ?? false });
    fromMe = Promise.resolve(!!r.enabled);
    changed();
  }, [read.r?.selfHosted]);
  return { state: read.state, canToggle: !!read.r?.canToggle, selfHosted: !!read.r?.selfHosted, retry, setOn };
}

/** On or off for the menu, from `/api/me` alone ("checking" until it answers). */
export function usePluginsFlag(): FlagState {
  const [state, setState] = useState<FlagState>("checking");
  const [round, setRound] = useState(0);
  useEffect(() => {
    const again = () => setRound((n) => n + 1);
    listeners.add(again);
    return () => {
      listeners.delete(again);
    };
  }, []);
  useEffect(() => {
    let live = true;
    readMe().then((on) => live && setState(on ? "on" : "off"));
    return () => {
      live = false;
    };
  }, [round]);
  return state;
}
