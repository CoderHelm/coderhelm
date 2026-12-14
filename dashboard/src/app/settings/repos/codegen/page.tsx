"use client";

// A repository's codegen environment on a page of its own, where a stopped
// run's link lands with the names it asked for. The same form opens in the
// repository's panel on Repositories.

import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { RoleGuard } from "@/components/role-guard";
import { CodegenEnvForm } from "@/components/codegen-env-form";
import { Page, PageHeader } from "@/components/page";
import { useToast } from "@/components/toast";

export default function CodegenEnvPageGuarded() {
  return (
    <RoleGuard need="repos">
      <Suspense fallback={null}>
        <CodegenEnvPage />
      </Suspense>
    </RoleGuard>
  );
}

function CodegenEnvPage() {
  const params = useSearchParams();
  const repo = params.get("repo") ?? "";
  // Names a stopped run asked for, pre-filled so the person only adds values.
  const asked = (params.get("need") ?? "").split(",").map((n) => n.trim()).filter(Boolean);
  const { toast } = useToast();

  if (!repo) {
    return (
      <Page>
        <PageHeader title="Codegen environment" />
        <p className="mt-6 text-sm text-fg-muted">
          Pick a repository on <Link href="/settings/repos" className="underline">Repositories</Link>.
        </p>
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        title="Codegen environment"
        lead={`Public values ${repo}'s code generators read when CoderHelm regenerates generated files (types from a CMS schema, a GraphQL client) in its sandbox.`}
      />
      <div className="mt-6 max-w-2xl">
        <CodegenEnvForm repo={repo} asked={asked} onSaved={() => toast("Saved. The next run uses these values.")} />
      </div>
    </Page>
  );
}
