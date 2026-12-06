"use client";

import { Redirect } from "@/components/redirect";

// An old address: answering CoderHelm is on For you (its query, the run, is kept).
export default function AnswerMoved() {
  return <Redirect to="/foryou/answer" />;
}
