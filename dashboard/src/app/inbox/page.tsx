"use client";

import { Redirect } from "@/components/redirect";

// An old address: what needs you is on For you. Bookmarks land there.
export default function InboxMoved() {
  return <Redirect to="/foryou" />;
}
