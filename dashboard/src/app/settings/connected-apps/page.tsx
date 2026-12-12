import { Redirect } from "@/components/redirect";

/**
 * Connected AI apps listed the same connections as AI tools, which also has
 * each tool's setup: one page now, AI tools.
 */
export default function Moved() {
  return <Redirect to="/connect/" hash="#connect-mine" />;
}
