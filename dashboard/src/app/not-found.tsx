import { Page } from "@/components/page";
import { OldAddress } from "@/components/old-address";
import { NotFoundView } from "@/components/not-found-view";

// Every address no page answers. The build copies this page to
// out/errors/404.html (scripts/not-found-page.mjs), which CloudFront serves
// with a 404 status (infra/lib/app-stack.ts). Signed in, it shows inside the
// app's shell; signed out, the shell shows the stand-alone version instead
// of the sign-in screen (components/client-shell.tsx).
export default function NotFound() {
  return (
    <Page>
      <OldAddress />
      <NotFoundView />
    </Page>
  );
}
