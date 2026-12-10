"use client";

import { useEffect } from "react";
import { installClientErrorReporting } from "@/lib/client-errors";

/** Starts reporting uncaught errors and unhandled rejections (renders nothing). */
export function ErrorReporting() {
  useEffect(() => installClientErrorReporting(), []);
  return null;
}
