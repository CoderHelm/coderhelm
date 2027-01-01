"use client";

import { Page } from "@/components/page";
import { Redirect } from "@/components/redirect";

/** Automatic tasks, with the scheduled skill runs, moved under Runs. */
export default function SkillSchedulesPage() {
  return (
    <Page>
      <Redirect to="/automatic-tasks" />
    </Page>
  );
}
