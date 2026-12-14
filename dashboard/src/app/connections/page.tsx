import { Redirect } from "@/components/redirect";

/**
 * Connected accounts was Integrations with only its MCP servers and other
 * tools showing: one list now, in Integrations.
 */
export default function Moved() {
  return <Redirect to="/settings/integrations/" hash="#mcp-servers" />;
}
