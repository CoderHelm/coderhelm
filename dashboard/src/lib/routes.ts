// Every page's name, what it is and where it sits, in one place. The top bar
// builds its breadcrumb trail from this map, the back arrow on a phone goes to
// `parent`, the browser tab is named after `label` (or `tab`), and link
// previews (lib/link-preview.ts) take the name and `description`. A page that
// is not listed here fails `npm run lint`, so a new page cannot ship without a
// name.

export interface RouteInfo {
  /** The page's name in the trail. */
  label: string;
  /** The page one level up; omitted for a top-level page. */
  parent?: string;
  /**
   * One item's page (a run, a review, a plan). The page supplies the item's
   * name for the last crumb and shows it as its title; `label` is only shown
   * while the item loads.
   */
  detail?: boolean;
  /** A longer name for the browser tab when `label` alone is ambiguous. */
  tab?: string;
  /**
   * One line saying what the page is, for link previews (Teams, Slack, email)
   * and search. It is in the static HTML, which anyone with the link can read
   * before signing in, so it describes the page, never a team's data.
   */
  description: string;
}

export const ROUTES: Record<string, RouteInfo> = {
  "/": { label: "Runs", description: "Every run CoderHelm is working on or has finished: tickets and issues turned into pull requests, with their status." },
  "/foryou": { label: "For you", description: "Your own page: what needs you now, your sprint, what CoderHelm is doing for you and your pull requests waiting on others. Only you can see it." },
  "/foryou/answer": { label: "Answer", parent: "/foryou", detail: true, tab: "Answer CoderHelm", description: "Answer a question CoderHelm asked, on one screen, and a new run starts with your answer." },
  "/foryou/pr": { label: "Pull request", parent: "/foryou", detail: true, tab: "Approve or merge", description: "One pull request to approve or merge: what it does, its checks and CoderHelm's review first, then the diff." },
  "/machine": { label: "Your machine", description: "Run tickets given to CoderHelm in your own Claude Code, on your own machine: set it up, then see what runs there, its queue and its repos." },
  "/machine/settings": { label: "Machine settings", parent: "/machine", detail: true, description: "What your machine runs: your tickets, its repos, what happens when it's off, and the commands you allow." },
  "/machine/connect": { label: "Allow a machine", parent: "/machine", detail: true, description: "Allow a machine to run your tickets, after checking its code matches the one in your terminal." },
  "/local-runs/connect": { label: "Allow a machine", parent: "/machine", detail: true, description: "The link coderhelm setup opens: the same page as Allow a machine." },
  "/navigator": { label: "Navigator", description: "Your team's sprint or board with where every ticket is, the order the work should happen in, what CoderHelm suggests and what is stuck." },
  "/prs": { label: "Pull requests", description: "Every open pull request in your repos, people's and CoderHelm's: whose turn it is, what each one needs next and from whom, and its path to merge." },
  "/prs/overview": { label: "Overview", parent: "/prs", tab: "Pull requests overview", description: "Where your org's pull requests wait, for whom, and whether that is usual: a summary, open work by age, each repo's health, review and CoderHelm's part." },
  "/prs/overview/settings": { label: "Settings", parent: "/prs/overview", description: "Sensitive paths per repo, security deadlines, and the opt-in weekly digest and nudges." },
  "/automatic-tasks": { label: "Automatic tasks", parent: "/", description: "Work CoderHelm starts by itself: tasks on a schedule, on an event or by a signed call, and scheduled skill runs with their reports." },
  "/runs/waits": { label: "Open waits", parent: "/", tab: "Open waits", description: "Every finished run still waiting on a conflict, a review, a person or a question, oldest first: what it waits for, why, until when and what happens next." },
  "/runs/detail": { label: "Run", parent: "/", detail: true, description: "One run, step by step: from the ticket to the plan, the code, the tests and the pull request." },

  "/setup": { label: "Setup", description: "Recommended settings for every repo: what CoderHelm found in each one, what it recommends and why, and the runs that applied them." },
  "/setup/run": { label: "Run", parent: "/setup", detail: true, tab: "Setup run", description: "One Setup run: pick repos, see what CoderHelm found, review each recommendation next to the current value, then apply or undo." },

  "/reviewer": { label: "Reviewer", description: "Pull requests CoderHelm reviewed: findings, verdicts and what holds each merge." },
  "/reviewer/detail": { label: "Review", parent: "/reviewer", detail: true, description: "One review: its findings on the pull request, each with the code it points at." },
  "/reviewer/pr": { label: "Pull request", parent: "/reviewer", detail: true, description: "One pull request's reviews over time, and whether its merge check passes." },
  "/reviewer/session": { label: "Review session", parent: "/reviewer", detail: true, description: "One review session: what the reviewer read, what it found and the verdict it gave." },
  "/reviewer/stale": { label: "Stale PRs", tab: "Stale pull requests", description: "Pull requests nobody has worked on for a while: which are marked stale and when each closes, what was closed, what is exempt, and the settings." },
  "/reviewer/risk": { label: "Risk", tab: "Approval by risk", description: "How risky each pull request is and why, what your policy would have approved beside what people did, and each repository's setting." },
  "/reviewer/config": { label: "Settings", parent: "/reviewer", tab: "Reviewer settings", description: "How the reviewer works: which pull requests it reviews, what it checks and when it blocks a merge." },

  "/tests": { label: "Tests", description: "The test suites CoderHelm runs against your apps, and how each one did on its last run." },
  "/tests/run": { label: "Test run", parent: "/tests", detail: true, description: "One test run: each check, what passed, what failed and why." },
  "/tests/test": { label: "Test", parent: "/tests", detail: true, description: "One test: its steps, the app it checks and its recent runs." },
  "/logs": { label: "Logs", description: "Logs from the agent, the API and the services behind this install, searchable by time and level." },

  "/releases": { label: "Releases", description: "What's new in each CoderHelm version, and how to update this install." },
  "/app-map": { label: "App map", description: "How your app fits together across its repositories, in plain words: its parts, what calls what, and the outside services it uses." },
  "/graph": { label: "Code graph", description: "A map of your code: modules, files and how they call each other." },

  "/voyages": { label: "Voyages", description: "Bigger pieces of work CoderHelm runs from an idea, a spec or tickets: broken into milestones and items, put in order and kept on track." },
  "/voyages/new": { label: "New voyage", parent: "/voyages", description: "Start a voyage from an idea, a spec or tickets, review its breakdown and order, then create its tickets." },
  "/voyages/detail": { label: "Voyage", parent: "/voyages", detail: true, description: "One voyage: where it stands, what needs you, its items, order and forecast." },
  "/voyages/approve": { label: "Approve a plan", parent: "/voyages", tab: "Approve a plan", description: "Approve a voyage's plan, or ask for changes: its steps, files and tokens, and what one yes covers." },
  "/voyages/replan": { label: "Replan", parent: "/voyages", tab: "Replan a stuck item", description: "A stuck item of a voyage: what it holds up, what failed and the ways on." },
  "/plans": { label: "Plans", description: "Plans written with CoderHelm: specs and task lists to review before any code is written." },
  "/plans/detail": { label: "Plan", parent: "/plans", detail: true, description: "One plan: its spec, tasks and the runs that carry it out." },
  "/plans/new": { label: "New plan", parent: "/plans", description: "Write a new plan with CoderHelm: describe the change, then review the spec and tasks." },
  "/plans/templates": { label: "Templates", parent: "/plans", description: "Plan templates your team starts from, so similar changes are planned the same way." },

  "/data-sources": { label: "Data sources", description: "The data CoderHelm can read while it works: databases, logs, documents and team tools." },
  "/data-sources/activity": { label: "Activity", parent: "/data-sources", tab: "Data source activity", description: "What each data source was asked recently, by which run, and how it answered." },
  "/data-sources/connect": { label: "Connect", parent: "/data-sources", tab: "Connect a data source", description: "Connect a data source so CoderHelm can read it while it works." },
  "/data-sources/connect/aws": { label: "AWS account", parent: "/data-sources", tab: "Connect an AWS account", description: "Connect an AWS account with read access, so CoderHelm can read its logs and resources." },
  "/data-sources/connect/reader": { label: "Connect a source", parent: "/data-sources", tab: "Connect a source", description: "Connect a source for CoderHelm to read, step by step." },
  "/data-sources/tools": { label: "Team tools", parent: "/data-sources", description: "Tools your team built for CoderHelm to call: what each one does and who can use it." },
  "/data-sources/tools/new": { label: "New tool", parent: "/data-sources/tools", description: "Build a new team tool for CoderHelm to call." },
  "/data-sources/tools/tool": { label: "Tool", parent: "/data-sources/tools", detail: true, description: "One team tool: what it does, its settings and its recent calls." },

  "/analytics": { label: "Analytics", description: "How CoderHelm is doing for your team: runs, merged pull requests, time saved and token use." },
  "/learning": { label: "Learning", description: "What became of CoderHelm's pull requests, how people answered the reviewer's comments, and the lessons and changes in behavior that came from both." },
  "/infrastructure": { label: "Infrastructure", description: "The cloud resources CoderHelm can see, and what changed in them." },
  "/alerts": { label: "Alerts", description: "Alerts CoderHelm picked up from your monitoring, and what it did about each one." },
  "/alerts/detail": { label: "Alert", parent: "/alerts", detail: true, description: "One alert: when it fired, what CoderHelm found and the fix it proposed." },
  "/security": { label: "Security", description: "Advisories that touch your dependencies, whether your code reaches the vulnerable part, and the fix for each one." },
  "/security/detail": { label: "Finding", parent: "/security", detail: true, description: "One security finding: the advisory, why CoderHelm thinks the repo is affected, the fix and its deadline." },
  "/security/infrastructure": { label: "Infrastructure", parent: "/security", tab: "Infrastructure vulnerabilities", description: "What runs in your AWS accounts, checked against AWS's security bulletins: the fix PR, the step in AWS, or AWS-managed." },
  "/security/policy": { label: "Policy", parent: "/security", tab: "Security policy", description: "What CoderHelm does about advisories: which get a pull request and when, what is posted, the deadlines and labels." },
  "/health": { label: "System health", description: "Whether every part of this install is working: services, queues, integrations and checks." },
  "/memory": { label: "Memory", description: "What CoderHelm remembers about your team, code and conventions, and where it learned it." },

  "/chat": { label: "Chat", description: "Ask CoderHelm about your code, runs and documents, with answers that cite their sources." },
  "/knowledge": { label: "Knowledge", description: "The documents and sources Chat answers from, and how fresh each one is." },
  "/connect": { label: "AI tools", parent: "/knowledge", tab: "Connect your AI tools", description: "Use your team's knowledge from Claude, ChatGPT, Cursor, VS Code and other AI tools: the address, the setup for each tool and what each may read." },
  "/knowledge/bedrock": { label: "Use in Bedrock", parent: "/knowledge", description: "Let Amazon Bedrock search your team's knowledge live, or keep chosen knowledge bases copied into your AWS account." },
  "/s": { label: "Shared search", parent: "/knowledge", detail: true, description: "A search someone shared from the team's knowledge, run again as you." },
  "/knowledge/base": { label: "Knowledge base", parent: "/knowledge", detail: true, description: "One knowledge base: its sources, what it holds and when it was last read." },
  // Knowledge's old addresses, which redirect to it.
  "/brain/knowledge": { label: "Knowledge", description: "The documents and sources Chat answers from, and how fresh each one is." },
  "/brain/knowledge/base": { label: "Knowledge base", parent: "/knowledge", detail: true, description: "One knowledge base: its sources, what it holds and when it was last read." },

  "/skills": { label: "Skills", description: "Skills and agents CoderHelm uses: how-tos, checks and instructions it follows on each run." },
  "/skills/item": { label: "Skill", parent: "/skills", detail: true, description: "One skill: what it tells CoderHelm to do, when it applies and how often it is used." },
  "/skills/agent": { label: "Agent", parent: "/skills", detail: true, description: "One agent: its role, the skills it uses and what it may do." },
  // Automatic tasks' old address, which redirects to it.
  "/skills/schedules": { label: "Automatic tasks", parent: "/", description: "Work CoderHelm starts by itself: tasks on a schedule, on an event or by a signed call, and scheduled skill runs with their reports." },

  "/connections": { label: "Integrations", parent: "/settings", description: "MCP servers and other tools agents can reach: this page moved into Integrations." },

  "/plugins": { label: "Plugins", description: "Plugins that add tools and actions to CoderHelm, and which are turned on." },
  "/plugins/plugin": { label: "Plugin", parent: "/plugins", detail: true, description: "One plugin: what it adds, its settings and its recent use." },
  "/plugins/review": { label: "Review", parent: "/plugins", tab: "Drafts waiting for review", description: "Plugin drafts waiting for someone to review and approve them." },
  "/plugins/draft": { label: "Draft", parent: "/plugins/review", detail: true, description: "One plugin draft: what it would add and the changes waiting for approval." },
  "/plugins/runs": { label: "Plugin run", parent: "/plugins", detail: true, description: "One plugin run: what it was asked to do and what it returned." },
  "/audit": { label: "Audit log", description: "What happened on the team and who did it: plugin steps, local runs, agent decisions, setup runs and billing." },

  "/settings": { label: "Settings", description: "Settings for your team: members, repositories, integrations, models, security and more." },
  "/settings/notifications": { label: "Notifications", parent: "/settings", description: "Where and when CoderHelm tells you about your runs, each channel's last delivery, quiet hours, the daily digest, and which emails you get. Yours alone." },
  "/settings/pull-requests": { label: "Pull requests", parent: "/settings", description: "What CoderHelm does by itself on the pull requests you open: get each one ready to merge, or leave them to you." },
  "/settings/security": { label: "Security", parent: "/settings", description: "Your password and two step sign in: change them, and see how you sign in to this team." },
  "/settings/team": { label: "Members and roles", parent: "/settings", description: "Who is on the team, their roles and what each role may do." },
  "/settings/connected-apps": { label: "AI tools", parent: "/knowledge", description: "The AI tools you connected to CoderHelm, such as Claude, Cursor and VS Code: this page moved to AI tools." },
  "/link/chat": { label: "Link your chat account", description: "Link your Slack or Microsoft Teams account, so CoderHelm knows who is asking." },
  "/authorize": { label: "Connect an app", description: "An app asks to use CoderHelm as you. Check who is asking and what it may do." },
  "/settings/api-keys": { label: "API keys", parent: "/settings", description: "API keys for scripts and tools that call CoderHelm, with their scopes and limits." },
  "/settings/sign-in": { label: "Sign-in rules", parent: "/settings", description: "How people may sign in to this team: two-factor sign-in, single sign-on and who may join." },
  "/settings/sign-in/members": { label: "Members", parent: "/settings/sign-in", tab: "Sign-in members", description: "How each member signs in: their second factor, the single sign-on providers they have linked, and one-time links." },
  "/settings/sign-in/okta": { label: "Okta", parent: "/settings/sign-in", tab: "Okta sign-in", description: "Set up sign-in with your Okta: the app in Okta, a test sign-in, your email domains, and turning it on." },
  "/settings/sign-in/microsoft": { label: "Microsoft Entra", parent: "/settings/sign-in", tab: "Microsoft Entra sign-in", description: "Set up your own Microsoft Entra tenant for single sign-on: the tenant ID, a test sign-in, your email domains, and turning it on." },
  "/settings/support-access": { label: "Support access", parent: "/settings", description: "Whether support may look at your team's setup, and for how long." },
  "/settings/repos": { label: "Repositories", parent: "/settings", description: "The repositories CoderHelm works in, and the settings for each one." },
  "/settings/repos/codegen": { label: "Codegen environment", parent: "/settings/repos", description: "The environment CoderHelm builds and tests code in: tools, versions and setup commands." },
  "/settings/workflow": { label: "Pull requests and plans", parent: "/settings", description: "How CoderHelm names branches and commits, what it puts in a pull request, and where plan tasks go." },
  "/settings/agents": { label: "Agent approvals", parent: "/settings", description: "What CoderHelm's agents may do on their own, and what needs someone's approval." },
  "/settings/guardrails": { label: "Rules", parent: "/settings/instructions", description: "Rules CoderHelm must follow in every run, and what it must never do." },
  "/settings/voice": { label: "Voice", parent: "/settings/instructions", description: "How CoderHelm writes: tone and style for pull requests, comments and messages." },
  "/settings/instructions": { label: "Instructions", parent: "/settings", description: "Standing instructions CoderHelm follows on every run, with its rules and voice." },
  "/settings/local-runs": { label: "Local runs", parent: "/settings", description: "Whether people may run tickets on their own machines, for which repos and people, what happens when a machine is off, and every machine on the team." },
  "/settings/models": { label: "AI models", parent: "/settings", description: "The AI models CoderHelm uses for each kind of work." },
  "/alerts/routes": { label: "Alert routes", parent: "/alerts", tab: "Alert routes", description: "Where alerts go: which channels hear about each alarm, and how often they are reminded." },
  "/settings/budget": { label: "Token limits", parent: "/settings", description: "How many tokens your team may use, and what happens when the limit is reached." },
  "/settings/billing": { label: "Billing", parent: "/settings", description: "Your team's plan, this month's usage, the card, billing details and invoices." },
  "/settings/billing/card": { label: "Card", parent: "/settings/billing", tab: "Replace card", description: "Replace the card your team's plan is charged to, or pay an open invoice with a new card." },
  "/settings/billing/upgrade": { label: "Upgrade", parent: "/settings/billing", tab: "Upgrade to Team", description: "Move your team to the Team plan: the price, tax and total before you pay, and your card." },
  "/settings/setup": { label: "Install checks", parent: "/settings", description: "Checks that this install is set up right, with the fix for anything that is not." },
  "/settings/system": { label: "Version and updates", parent: "/settings", description: "This install's version, the updates available and how to install them." },
  "/settings/sign-in-apps": { label: "Sign-in apps", parent: "/settings", description: "The apps people sign in to connectors with, such as Notion and Google Drive, and which ones are set up." },
  "/settings/emails": { label: "Email", parent: "/settings", description: "The emails CoderHelm sends: sender name, address and which messages go out." },
  "/settings/deliveries": { label: "Deliveries", parent: "/settings/webhooks", tab: "Webhook deliveries", description: "Every webhook, email and alert message CoderHelm sent or received recently, and whether it was delivered." },
  "/settings/webhooks": { label: "Webhooks", parent: "/settings", description: "Outgoing webhooks: where CoderHelm sends run and review events, and every delivery." },
  "/settings/chat": { label: "Slack and Teams", parent: "/settings", description: "Give CoderHelm work from Slack or Microsoft Teams: connect them, choose the channels, and link your own account." },
  "/settings/integrations": { label: "Integrations", parent: "/settings", description: "The services CoderHelm works with, such as GitHub, Jira, AWS and MCP servers." },
  "/settings/integrations/aws": { label: "AWS", parent: "/settings/integrations", tab: "AWS integration", description: "Connect AWS so CoderHelm can read your logs, alarms and resources." },
  "/settings/integrations/aws/access": { label: "AWS access", parent: "/settings/integrations/aws", tab: "AWS access", description: "Choose what CoderHelm may read in an AWS account, read-only." },
  "/settings/integrations/github": { label: "GitHub", parent: "/settings/integrations", tab: "GitHub integration", description: "Connect GitHub so CoderHelm can read issues and open pull requests." },
  "/settings/integrations/jira": { label: "Jira", parent: "/settings/integrations", tab: "Jira integration", description: "Connect Jira so tickets can start runs and get updates." },
  "/settings/integrations/mcp-callback": { label: "Finish a sign-in", parent: "/settings/integrations", tab: "Finish a sign-in", description: "Finish signing CoderHelm in to an app, an MCP server or a knowledge source." },
  // Old addresses that redirect to their new place.
  "/course": { label: "Navigator", parent: "/navigator", description: "Navigator was called Course for a short while; this address goes to Navigator." },
  "/inbox": { label: "For you", parent: "/foryou", description: "What needs you now, on your own page: For you." },
  "/inbox/answer": { label: "Answer", parent: "/foryou", detail: true, description: "Answer a question CoderHelm asked, on For you." },
  "/inbox/pr": { label: "Pull request", parent: "/foryou", detail: true, description: "Approve or merge one pull request, on For you." },
  "/settings/aws": { label: "AWS", parent: "/settings/integrations", description: "Connect AWS so CoderHelm can read your logs, alarms and resources." },
  "/settings/github": { label: "GitHub", parent: "/settings/integrations", description: "Connect GitHub so CoderHelm can read issues and open pull requests." },
  "/settings/jira": { label: "Jira", parent: "/settings/integrations", description: "Connect Jira so tickets can start runs and get updates." },
  "/settings/alerts": { label: "Alert routes", parent: "/alerts", description: "Where alerts go: this page moved beside the alerts, under Logs." },
  "/settings/plugins": { label: "Integrations", parent: "/settings", description: "The services CoderHelm works with, such as GitHub, Jira, AWS and MCP servers." },
  "/brain": { label: "Chat", description: "Ask CoderHelm about your code, runs and documents, with answers that cite their sources." },

  "/support": { label: "Support", description: "Get help with CoderHelm: your requests and their answers." },
  "/support/ticket": { label: "Request", parent: "/support", detail: true, description: "One support request and its conversation." },
  "/support/move": { label: "Move your team", parent: "/support", description: "Move your team from hosted CoderHelm to your own install." },

  "/admin": { label: "Platform admin", description: "Platform administration across every team: usage, support and operations." },
  "/admin/tickets": { label: "Support queue", parent: "/admin", description: "Support requests from every team, waiting for an answer." },
  "/admin/self-host": { label: "Self-host", parent: "/admin", description: "Self-hosted installs: their versions, health and updates." },
  "/admin/billing/teams": { label: "Team billing", parent: "/admin", detail: true, description: "One team's billing for CoderHelm staff: its plan, invoices, events, relay installs, tax and the staff actions." },
  "/admin/billing/installs": { label: "Relay installs", parent: "/admin", description: "Every self-hosted install using CoderHelm's relay, its billing state and the team that pays for it." },
  "/relay/billing": { label: "Relay billing", tab: "Relay billing", description: "Choose the CoderHelm team that pays for a self-hosted install's relay, and pay for it." },
  "/admin/queue": { label: "Shared queue", parent: "/admin", tab: "Shared failed-message queue", description: "Messages that failed to process in the shared queue, waiting to be retried or dropped." },
};

/**
 * Where the team's knowledge lives (the sources Chat answers from). Every link
 * to it goes through this one constant, so the page can move without a hunt.
 */
export const KNOWLEDGE_HREF = "/knowledge/";

export interface Crumb {
  label: string;
  /** Absent on the current page. */
  href?: string;
}

/** "/settings/team/" → "/settings/team"; "" → "/". */
export function normalizePath(pathname: string | null | undefined): string {
  return (pathname || "/").replace(/\/+$/, "") || "/";
}

/** The page's entry; null for an address no page answers (the 404 page). */
export function routeFor(pathname: string | null | undefined): { path: string; info: RouteInfo } | null {
  const path = normalizePath(pathname);
  return ROUTES[path] ? { path, info: ROUTES[path] } : null;
}

/**
 * The trail from the top-level page down to this one. `item` is the name the
 * page gives itself (a run's title): it replaces the label of a detail route,
 * and is added after any other page (Support › New request).
 */
export function trailFor(pathname: string | null | undefined, item?: string | null): Crumb[] {
  const found = routeFor(pathname);
  if (!found) return item ? [{ label: item }] : [];
  const chain: { path: string; info: RouteInfo }[] = [];
  const seen = new Set<string>();
  for (let at: string | undefined = found.path; at && ROUTES[at] && !seen.has(at); at = ROUTES[at].parent) {
    seen.add(at);
    chain.unshift({ path: at, info: ROUTES[at] });
  }
  const crumbs: Crumb[] = chain.map((c) => ({ label: c.info.label, href: c.path }));
  const last = crumbs[crumbs.length - 1];
  if (item && found.info.detail) last.label = item;
  else if (item) crumbs.push({ label: item });
  delete crumbs[crumbs.length - 1].href;
  return crumbs;
}

/** Where "back" goes when there is no in-app history: one level up. */
export function parentHref(pathname: string | null | undefined, item?: string | null): string | null {
  const found = routeFor(pathname);
  if (!found) return null;
  // A page with an extra crumb (Support › New request) goes back to itself.
  if (item && !found.info.detail) return found.path;
  return found.info.parent ?? null;
}

/** The browser tab's name for this page. */
export function tabTitle(pathname: string | null | undefined, item?: string | null): string {
  if (item) return item;
  const found = routeFor(pathname);
  return found ? found.info.tab ?? found.info.label : "";
}
