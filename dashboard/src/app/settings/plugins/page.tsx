import { Redirect } from "@/components/redirect";

/** MCP servers are in Integrations. */
export default function Moved() {
  return <Redirect to="/settings/integrations/" hash="#mcp-servers" />;
}
