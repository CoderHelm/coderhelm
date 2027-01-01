"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useCan } from "@/hooks/use-can";
import { CHAT_NAME, chatAppsApi, chatOutcome, chatPlatform } from "@/lib/chat-apps";
import { Page, PageHeader } from "@/components/page";
import { Callout } from "@/components/callout";
import { Skeleton } from "@/components/skeleton";
import { fullWidthOnPhone, primaryButton } from "@/components/ui";

// Where CoderHelm's private note in Slack or Teams sends someone it doesn't
// know yet. The account is proven by signing in there, never by a name or an
// address, and the link carries nothing: whoever opens it links themselves.

export default function LinkChatPage() {
  return (
    <Suspense fallback={<Skeleton className="h-40 w-full rounded-lg" />}>
      <LinkChat />
    </Suspense>
  );
}

function LinkChat() {
  const params = useSearchParams();
  const platform = chatPlatform(params.get("app"));
  const name = CHAT_NAME[platform];
  const outcome = chatOutcome(params.get("chat"), platform);
  const { me } = useCan();
  const [leaving, setLeaving] = useState(false);
  // Coming back with the browser's Back button shows the button again.
  useEffect(() => {
    const again = () => setLeaving(false);
    window.addEventListener("pageshow", again);
    return () => window.removeEventListener("pageshow", again);
  }, []);

  if (outcome?.ok) {
    return (
      <Page narrow testId="link-chat">
        <PageHeader title={outcome.title} lead={outcome.body} />
      </Page>
    );
  }
  return (
    <Page narrow testId="link-chat">
      <PageHeader
        title={`Link your ${name} account`}
        lead={
          <>
            CoderHelm then knows who is asking when you mention it. What you start there is yours, with the permissions you have here.
            {me?.email && (
              <>
                {" "}
                You are signed in as <strong className="font-medium text-fg [overflow-wrap:anywhere]">{me.email}</strong>.
              </>
            )}
          </>
        }
      />
      <div className="mt-6 space-y-4">
        {outcome && (
          <Callout variant="warning" title={outcome.title} testId="link-chat-outcome">
            <p>{outcome.body}</p>
          </Callout>
        )}
        <a href={chatAppsApi.linkUrl(platform)} onClick={() => setLeaving(true)} aria-busy={leaving} className={`${primaryButton} ${fullWidthOnPhone}`} data-testid="link-chat-go">
          {leaving ? `Opening ${name}…` : `Sign in to ${name}`}
        </a>
      </div>
    </Page>
  );
}
