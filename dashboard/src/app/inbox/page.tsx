"use client";

import { Redirect } from "@/components/redirect";

// The Inbox is part of For you now: what needs you, grouped by whose turn
// it is. Old links and bookmarks land there.
export default function InboxPage() {
  return <Redirect to="/foryou" />;
}
