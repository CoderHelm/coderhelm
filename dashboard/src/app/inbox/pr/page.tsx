"use client";

import { Redirect } from "@/components/redirect";

// An old address: approving or merging a pull request is on For you (its query is kept).
export default function PrMoved() {
  return <Redirect to="/foryou/pr" />;
}
