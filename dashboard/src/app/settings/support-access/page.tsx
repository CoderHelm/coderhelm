"use client";

import { RoleGuard } from "@/components/role-guard";
import { Page, PageHeader } from "@/components/page";
import { SupportAccessSettings } from "@/components/support-access";

export default function SupportAccessPageGuarded() {
  return (
    <RoleGuard need="support">
      <Page>
        <PageHeader
          title="Support access"
          lead="Let CoderHelm support see your workspace while they help you. It is off unless you turn it on, and it ends on its own."
        />
        <div className="max-w-3xl">
          <SupportAccessSettings />
        </div>
      </Page>
    </RoleGuard>
  );
}
