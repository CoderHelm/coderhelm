import type { Page } from "./types";
import terms from "./legal/terms";
import privacy from "./legal/privacy";
import acceptableUse from "./legal/acceptable-use";
import contact from "./legal/contact";
import { PRICING_LIVE } from "./flags";

// Every product statement on this site describes behavior that is live in the
// platform today. The PR that introduced this file lists the code reference
// behind each one. Keep it that way: if a feature is not shipped, it is not here.

export const SITE = {
  name: "CoderHelm",
  alternateNames: ["Coderhelm", "Coder Helm"],
  url: "https://coderhelm.com",
  appUrl: "https://app.coderhelm.com",
  docsUrl: "https://docs.coderhelm.com",
  changelogUrl: "https://docs.coderhelm.com/changelog/",
  installUrl: "https://docs.coderhelm.com/self-host/install/",
  email: "support@coderhelm.com",
  // "Talk to us about moving": the site has no contact form, so moving from
  // the hosted service to a self-hosted install starts as an email to support
  // with the topic in the subject. A person answers; there is no automatic
  // migration tool.
  moveUrl: "mailto:support@coderhelm.com?subject=Moving%20to%20self-hosted%20CoderHelm",
  tagline: "CoderHelm helps engineering teams on GitHub and Jira ship together. Your team decides what merges.",
  // The one sentence that defines the product, used word for word in the home
  // page, the meta description, JSON-LD and llms.txt.
  entity:
    "CoderHelm makes engineering teams on GitHub and Jira faster together. It gives everyone on the team, and each person's Claude, the same memories, team rules, knowledge and map of the code, through its dashboard, Chat and one MCP server for the team. People give it work: an issue or ticket becomes a pull request, coded in CoderHelm's cloud or by a teammate's own Claude Code on their own machine; it reviews the team's pull requests, fixes its own failing CI and turns production alerts and vulnerable packages into fixes. People choose the work, approve it and own the merge. Teams run it hosted or in their own AWS account.",
  llmsDetails: [
    "Status: the hosted service is in open beta. Anyone can sign up at https://app.coderhelm.com; a team's admins choose who may join that team.",
    "Self-hosting: runs in your own AWS account as one CloudFormation stack, installed from the browser at https://docs.coderhelm.com/self-host/install/ or from a terminal. Releases are published at https://github.com/CoderHelm/coderhelm-platform/releases. One press of Update installs the newest release, or it installs itself in a maintenance window, on the Stable channel or the nightly Beta channel. Updates never wait for an AWS admin: extra permissions a release can use are a separate, optional step. Admins are emailed only when they need to act or something went wrong, plus an optional weekly digest. A hybrid install makes one choice for the whole install: CoderHelm's apps (easiest, the default) or fully private. With CoderHelm's apps, Jira, Notion, Confluence, Google Drive, Figma and every app CoderHelm adds later work with no setup; a tool with its own app set up always uses it, and GitHub has its own choice. License: FSL-1.1-ALv2 (each release becomes Apache 2.0 two years after it ships).",
    "Models: Claude. Hosted teams use their own Anthropic API key; self-hosted installs use Amazon Bedrock in their own account or each team's Anthropic API key. Admins can set monthly token limits: one for new tokens, one for cache reads and one for cache writes. A single run is capped too: 4 million tokens across all its rounds and resumes, then it waits for a person and only Retry restarts it; a daily cap per run; a stop when a round finds the same problems twice; no automatic rounds on a pull request untouched for 14 days; and an email to admins when a day's use is several times the usual. Each feature with automatic work also has a daily limit in dollars, set by an admin or four times its usual day and never under $25, and the whole team can have one on all automatic work together: at the limit it pauses until midnight UTC, admins are emailed, and an admin can resume it, change the limit or turn the feature off. Admins see each month's spend by feature and model, and the runs and pull requests that spent most, as an estimate from Anthropic's published prices.",
    "Navigator: CoderHelm as a project manager. It reads the team's Jira sprint, pull requests and deploys and shows where every ticket is, the order of work (start after another ticket merges, is on staging or is in production; deploy after another; run alongside), what is stuck and why, and suggestions with the files they rest on. It is also in Chat and in the MCP tools navigator_overview, navigator_item, navigator_stuck, navigator_suggestions, navigator_add_rule, navigator_remove_rule, navigator_accept_suggestion and navigator_dismiss_suggestion. A ticket shows its details (description, acceptance criteria, comments, links, pull requests and runs), and how CoderHelm would do it is made only when someone asks: in the ticket, or with the MCP tools ticket_details and ticket_approach.",
    "Pull requests: every open pull request in the installed repositories, people's, bots' and CoderHelm's. The overview says in plain words what can be merged right now, what is stuck and on whom, and what has been forgotten, with the pull requests themselves and what to do about each group. Every pull request has one plain status, the same on every page, and \"Ready to merge\" always says who approved it. Insights say what changed in how pull requests move, why, and what would help, each with the pull requests behind it: a repo whose wait for a first review grew, big pull requests that take far longer, CoderHelm's pull requests nobody reviewed. The merge rate, merge speed and open count sit under Trends.",
    "Rewards and earned budget: CoderHelm scores its own work only by what people, CI and time did (merged and still in place after 14 days, reverts, CI, replies), never by its own claims. Each agent has ways of working and models that compete on how much of their work the team keeps for the tokens they use, the better ones earn up to twice the base budget and the clearly worse ones are retired. A run is told its budget and what it has left, and may stop and ask at no penalty. A separate model in a clean context checks a random tenth of credited results, and budgets return to base if credit and outcomes drift apart. Risky tickets may get two cheaper attempts, picked between by CI and people. The Learning page opens on plain answers: the share of CoderHelm's work that landed well against the period before, per agent and per week, what it learned with the pull requests that taught it, what each agent is trying (ways of working and models, the model named, kept and tokens against the standard way, and when a verdict is likely) and whether that worked, and what it costs. The Strategies board under its details shows every strategy, its budget and why it moved.",
    "Chat: answers questions about the team's repositories and knowledge. It reads the code itself (overview, files, code search, code graph) and cites real file paths and lines. It looks up Jira tickets, pull requests and runs, and \"what needs my answer?\" lists everything waiting on you.",
    "App map: a plain-English map of how a team's app fits together across all its repositories, made with the open-source Floorplan project (MIT): its parts, the screens and what is behind each one, web requests matched to the endpoints that answer them across repositories, and the outside services each part uses. CoderHelm adds its recent runs and its open findings to the map, answers questions about it in numbered steps, and keeps it current with every push, describing only new or changed files again.",
    "Knowledge sources: Notion, Confluence, Google Drive, Sanity, GitHub, websites and uploaded files, kept in sync. Import the knowledge base you already have: an S3 bucket, a Bedrock knowledge base's documents, or a Notion or Confluence export. Or connect it in place, searched live with nothing copied: an Amazon Bedrock knowledge base in your AWS account, or any search tool your team runs through its MCP server.",
    "API: a public REST API with team API keys, described at https://docs.coderhelm.com/openapi.json. Outbound webhooks tell your systems what CoderHelm did, signed the Standard Webhooks way and retried for about a day.",
    "Logs: reads the CloudWatch log groups you choose through a read only role every six hours, lists what it finds, and can open a fix pull request for new findings on its own.",
    "Works with: GitHub (GitHub App), Jira (Forge app), Microsoft Teams, Slack, AWS (CloudWatch alarms through SNS, CloudWatch Logs, PostgreSQL, Redshift), GraphQL APIs, Playwright, JUnit and Cucumber reports, and 18 MCP servers.",
    "Starts a run when: a GitHub issue is assigned to CoderHelm, gets the `coderhelm` label, or gets a `/coderhelm` or `@coderhelm` comment; a Jira ticket is assigned to CoderHelm or gets the `coderhelm` label.",
    "Code review: reviews every pull request on the repositories where an admin turns it on, or only the ones labelled `ch-review`.",
    "Setup: the first item in the dashboard's left menu. Do it for me reads each repository and turns on a recommended value for every setting, labelled detected, inferred or default with its evidence. It keeps settings someone already chose, starts anything that closes or merges as a preview, and any change or a whole run can be undone. New recommendations from a release never turn themselves on.",
    "Infrastructure vulnerabilities: off until an admin switches it on for a connected AWS account. Once a day, and again when the page is opened more than five minutes after the last read, it reads, read only, the AMIs, kernels, EKS node groups, databases, caches and OpenSearch domains running there, and matches them by version against AWS's security bulletins and the Amazon Linux and Bottlerocket advisories, with no model. Findings follow live AWS: they close as fixed when the fix is running and as removed when the resource is gone. Each fix is a pull request in the code that defines the resource, a database update CoderHelm applies in AWS only after an admin approves it, a runbook step in AWS for a person to run, or AWS-managed and never counted as open.",
    "Runtime vulnerabilities: CoderHelm reads which Java version a team runs (from Dockerfile images, version files, build settings, CI setup and Lambda declarations) and matches it against Java's own advisories, so a JDK bug becomes a finding with a fix, not only bugs in libraries.",
    "Previews: when a change shows in the browser, CoderHelm finds the pull request's preview wherever the host publishes it, proves each acceptance criterion with an end to end test that fails on staging and passes on the preview, and adds screenshots of the changed pages at desktop and phone width to the pull request.",
    "Sign in: email and password, Google, GitHub or Microsoft. A team can also sign in with its own Okta, set up by an admin in Settings; on CoderHelm's cloud each email domain is proved with a DNS record first. Admins can require two factor sign in.",
    "Stale pull requests: off by default. Once a team turns it on, CoderHelm marks a pull request stale after 7 days with no activity from a person and closes it 7 days later if nothing happened, with a comment that says how to reopen. Its own comments and other bots never count as activity; exempt labels, drafts, chosen authors and pull requests CoderHelm is working on are never touched; it starts in Preview only and keeps the branch.",
    "Learning: it scores its own work from what happens next, counting only what people, CI, merges that stay, reverts and incidents did: a pull request merged and still in place after 14 days, closed or reverted; CI passing on the first try; review comments acted on or dismissed; ratings. Credit CoderHelm could give itself, such as its own coding agent fixing what its own reviewer asked on its own pull request, scores zero. Every agent (coding, review, planning, chat, follow-up work, alert and log fixes, security fixes) can work in more than one way; the ways compete on how much of their work was kept for the tokens they used, a way that delivers earns up to twice its base budget and one that does not earns half, and a way clearly worse than the best is retired. Each agent is told its budget truthfully and may stop and ask a person at no cost. A random tenth of credited results is checked again by a separate Claude model in a clean context; if credit and outcomes drift apart, budgets hold at their base and admins are emailed. Lessons, memories, examples and every change are listed with their evidence, and admins can delete, retire or turn off any of them.",
    "Run on your machine: a ticket given to CoderHelm, or labelled `coderhelm`, can be coded by its assignee's own Claude Code on their own Mac or Linux machine (Windows through WSL2), on their own Claude plan. Set up with `curl -fsSL https://coderhelm.com/install | sh`, a browser check of four digits, one Claude sign in and one screen that lists the clones of the team's repositories found on the machine, ticked, with every choice at its default (`coderhelm add`, `coderhelm repos` and `coderhelm settings` change them later); it is on from the start for the person who sets it up. CoderHelm still plans the ticket, checks the work again in a clean copy and opens the pull request. The run works in its own copy of the repository (a new git worktree of the person's clone at the base branch, with the gitignored local files they choose copied in and never uploaded, their shell's toolchain and their setup command) and can't push, and keys, live databases and log connections never reach the machine. If the machine is asleep, off, busy or not ready, its owner chooses: wait for it (the default, with the reason shown), CoderHelm's cloud after 10 minutes, or the cloud right away. A run gets the plan with its reasons, the team's rules, lessons and memories and what the change reaches, and can ask CoderHelm for more; it reproduces a failed CI check the way the job runs it, can start the repo's own services through the runner when allowed, reviews each change on the machine before it uploads, and can use the parts of the person's own Claude setup they turn on. People follow runs through desktop, phone or email notifications, `coderhelm runs`, `coderhelm logs <ticket>` and `coderhelm watch`. Docs: https://docs.coderhelm.com/run-on-your-machine/",
    "Claude Code plugin: `/plugin marketplace add CoderHelm/coderhelm`, then `/plugin install coderhelm@coderhelm`. CoderHelm's MCP server, skills for your next step, a ticket's plan, reviews and handoffs, two read-only helpers and `/coderhelm:runner install`.",
    "Team rules and memories: a rule said once in Chat, from an app through MCP, or in a review comment on CoderHelm's pull request (proposed, then kept with one click) is read by every agent, only for the changes it is about. Memories are learned from tickets and review feedback; runs on people's machines can only suggest one, kept when it holds up.",
    "Not: a replacement for engineers, and not a code editor. People choose what it works on, approve its work and merge it. It works through issues, tickets and pull requests; its Claude Code plugin brings that work into Claude Code.",
    ...(PRICING_LIVE
      ? [
          "Pricing (https://coderhelm.com/pricing/): CoderHelm charges one price per team, not per person. Free: every feature, 2 repositories, 25 runs and 100 pull request reviews a month. Team: $99 a month, or $948 a year ($79 a month), plus tax where it applies: unlimited repositories, runs and reviews, and priority support. You bring your own model key on every plan (an Anthropic API key, or Amazon Bedrock when self-hosted), so your model usage is billed by your provider, not marked up by us. Self-hosted is free: no limits and no license key; an install that uses CoderHelm's hosted address, GitHub App, Jira app or email (the relay) pays $19 a month per install, with the first month free and included for teams on Team.",
        ]
      : [
          "Pricing (https://coderhelm.com/pricing/): paid plans are coming soon; everything is free while we finish them. The planned prices: CoderHelm charges one price per team, not per person. Free: every feature, 2 repositories, 25 runs and 100 pull request reviews a month. Team: $99 a month, or $948 a year ($79 a month), plus tax where it applies: unlimited repositories, runs and reviews, and priority support. You bring your own model key on every plan (an Anthropic API key, or Amazon Bedrock when self-hosted), so your model usage is billed by your provider, not marked up by us. Self-hosted is always free: no limits and no license key.",
        ]),
  ],
  featureList: [
    "One shared layer for the team: memories, team rules, knowledge and an app map that every person and every Claude reads",
    "One MCP server and Claude Code plugin for the whole team",
    "Where work runs, for each kind of work: CoderHelm's cloud, the assignee's own machine, or a teammate's machine its owner offered",
    "Tickets coded by your own Claude Code on your own machine, on your own Claude plan",
    "GitHub issue to pull request",
    "Jira ticket to pull request",
    "AI code review on any GitHub pull request",
    "Every open pull request across repositories in plain words: what can be merged, what is stuck and on whom, and what changed and why",
    "Navigator: your sprint in order, what is stuck and why, whether each ticket is ready for work, order rules, suggestions, a forecast, and the sprint given to CoderHelm in one go",
    "Voyages: work too big for one run, from an idea, a spec or a Jira epic synced both ways, in milestones and items given to people who accept or decline",
    "Rewards: budget that follows what actually happened, with a strategy board",
    "Stale pull request cleanup that warns before it closes and never counts bot noise",
    "Code reviews that show every step they took and a file by file overview",
    "Fixes failing CI on its own pull requests",
    "Answers review comments and pushes fixes",
    "Learns from pull request outcomes, CI results and review feedback",
    "Ways of working and models compete on what the team keeps for the tokens used: the better ones earn more budget and the worse ones are retired",
    "Reads its best and worst past work in a repository before it writes",
    "Lessons and memories your admins can read, edit and delete",
    "CloudWatch alarm to pull request through SNS",
    "Flaky test detection and quarantine",
    "Read only lookups in GraphQL APIs, CloudWatch Logs, PostgreSQL and Redshift",
    "Team skills and agent briefs read from a repository",
    "AI plans that turn a description into ordered issues",
    "Chat that reads your repositories and cites file paths and lines",
    "Knowledge from Notion, Confluence, Google Drive, Sanity, GitHub, websites and files",
    "Import your knowledge base from S3, a Bedrock knowledge base or a Notion or Confluence export, or connect Bedrock or any MCP search tool in place",
    "Ask a knowledge base on its own page, with passages only search and usage",
    "Repository setup that recommends every setting with its reason, keeps yours and can undo any change",
    "Infrastructure vulnerability checks for AMIs, kernels, EKS nodes, databases and caches on AWS",
    "Vulnerabilities in the Java runtime a team runs, not only in its libraries",
    "Web changes proven on the pull request's preview with end to end tests and screenshots",
    "Sign in with Google, GitHub, Microsoft or your team's Okta",
    "Agent permissions: allow, ask or deny, with approvals",
    "Daily spend limits for each feature, limits on a single run and monthly token limits",
    "Spend by feature and model with the prices behind it, and the runs and pull requests that spent most",
    "Custom roles",
    "Public REST API with team API keys",
    "Signed outbound webhooks, retried for about a day",
    "CloudWatch Logs analysis that opens fix pull requests",
    "Self-hosting in your own AWS account",
  ],
  sameAs: ["https://github.com/CoderHelm"],
  ctaNote: "CoderHelm is in open beta. Sign up and bring your own Anthropic API key.",
  updated: "2026-12-18",
  updatedLabel: "December 18, 2026",
  year: 2026,
} as const;

// The home page tells one ticket's day at an invented company, Fernway: a
// rule taught last week, the plan, the run on a teammate's laptop, a steer
// from an editor, the review, the merge and an alarm that night. Each section
// is a heading, at most two short sentences and one link; its picture is drawn
// in src/components/home/*, keyed by the section's id. The words live here, so
// the Markdown twin, llms.txt and the page say the same thing.
const home: Page = {
  slug: "",
  path: "/",
  navLabel: "Home",
  title: "CoderHelm: your engineering team, faster together",
  description:
    "CoderHelm takes the Jira and GitHub tickets your engineers hand it to reviewed pull requests, the way your team already works. Your engineers decide what merges.",
  h1: "Your engineering team, faster together.",
  lede: "Your engineers stay in charge. CoderHelm takes the tickets they hand it to reviewed pull requests, the way your team already works.",
  sections: [
    {
      id: "rule",
      heading: "Priya teaches it once. Everyone's runs follow it.",
      blocks: [
        { type: "p", text: "Every run follows it in both repositories, and each teammate's Claude can read it." },
        { type: "actions", items: [{ label: "How team rules work", href: `${SITE.docsUrl}/concepts/agents/` }] },
        { type: "moment", id: "homeRule", caption: "Priya's rule from Chat: anything that touches payments or refunds ships behind a feature flag." },
      ],
    },
    {
      id: "plan",
      heading: "At 9:14 Priya gets a plan that already follows her rule",
      blocks: [
        { type: "p", text: "It names each file it will change and why. Step two puts refunds behind a flag, as she asked." },
        { type: "actions", items: [{ label: "From ticket to pull request", href: "/pull-requests/" }] },
        { type: "moment", id: "homePlan", caption: "The plan for FWY-318 at 9:14: four steps, the second putting refunds behind a feature flag." },
      ],
    },
    {
      id: "machine",
      heading: "Dana keeps working while her Mac takes the ticket",
      blocks: [
        { type: "p", text: "Claude Code runs on her Mac, on her own plan, in its own copy of the repository. Keys and live databases never reach the laptop." },
        { type: "actions", items: [{ label: "How runs on your machine work", href: "/run-on-your-machine/" }] },
        { type: "moment", id: "homeMachine", caption: "Dana's MacBook runs FWY-318 on her Claude plan while she works on something else." },
      ],
    },
    {
      id: "steer",
      heading: "At 10:05 Sam steers it in one line from his editor",
      blocks: [
        { type: "p", text: "No meeting and no dashboard. The run picks up his note on its next step." },
        { type: "actions", items: [{ label: "Connect your editor", href: `${SITE.docsUrl}/mcp/` }] },
        { type: "moment", id: "homeSteer", caption: "Sam asks the run, in one line from his editor, to show partial refunds too." },
      ],
    },
    {
      id: "review",
      heading: "At 11:40 the review catches a bug before Sam has to",
      blocks: [
        { type: "p", text: "It reads the change and the code that depends on it, so Sam reviews a change that already works. It blocks a merge only for a problem it can show." },
        { type: "actions", items: [{ label: "How code review works", href: "/reviewer/" }] },
        { type: "moment", id: "homeReview", caption: "A finding that blocks the merge: the refund email, outside the pull request, skips the flag." },
      ],
    },
    {
      id: "merge",
      heading: "By lunch Dana approves it, and CoderHelm merges it",
      blocks: [
        { type: "p", text: "The failing check is fixed and Sam's comment answered, so Dana reads it and approves. With auto merge and deploy checks on, CoderHelm merges and watches the deploy." },
        { type: "actions", items: [{ label: "See every open pull request", href: "/open-pull-requests/" }] },
        { type: "moment", id: "homeMerge", caption: "Pull request #412: a check fixed, Sam's comment answered, Dana's approval, then CoderHelm merges." },
      ],
    },
    {
      id: "night",
      heading: "Refunds fail at 2:14 at night. Leo wakes up to a fix.",
      blocks: [
        { type: "p", text: "While Leo sleeps, CoderHelm finds the likely cause and opens a fix with its reasons. He approves it over breakfast." },
        { type: "actions", items: [{ label: "How alerts work", href: "/alerts/" }] },
        { type: "moment", id: "homeNight", caption: "Leo's night: the alarm at 2:14, the likely cause at 2:19, a fix at 2:41, approved at 7:30." },
      ],
    },
    {
      id: "more",
      heading: "The rest of the team's week",
      blocks: [
        {
          type: "cards",
          items: [
            { title: "Sprint planning", text: "Your sprint in order, and why each stuck ticket stopped.", href: "/navigator/" },
            { title: "Security fixes", text: "A vulnerable package becomes a pull request that fixes it.", href: "/security-fixes/" },
            { title: "Large projects", text: "Work too big for one run, split into milestones you review before anything runs.", href: "/voyages/" },
            { title: "Chat", text: "Questions about your code, answered with the files and lines.", href: "/chat/" },
          ],
        },
      ],
    },
    {
      id: "self-host",
      heading: "Run all of it in your own AWS account",
      blocks: [
        { type: "p", text: "Your code, runs and logs stay in your AWS account, and with Amazon Bedrock your model calls do too." },
        { type: "actions", items: [{ label: "Read the install guide", href: SITE.installUrl }] },
      ],
    },
    {
      id: "start",
      heading: "Try it on your next ticket",
      blocks: [
        { type: "p", text: "Made for engineering teams on GitHub and Jira. Your engineers choose the work and decide what merges." },
        { type: "actions", items: [{ label: "Get started", href: SITE.appUrl }, { label: "See pricing", href: "/pricing/" }] },
      ],
    },
  ],
};

const setup: Page = {
  slug: "setup",
  path: "/setup/",
  navLabel: "Recommended settings",
  title: "Set up every repository in one click, with the reason for each setting",
  description:
    "CoderHelm's Setup reads each repository, recommends a value for every setting with the evidence behind it, keeps the settings you already chose, starts anything that closes or merges as a preview, and can undo any change.",
  h1: "Repository setup",
  lede:
    "CoderHelm reads each repository the way a new teammate would: its tests, workflows, labels, branch protection, agent notes and recent pull requests. Then it turns on the settings that fit how the repository already works, says why for each one, and leaves the ones you chose alone.",
  heroFrame: { id: "setup", caption: "A Setup run: what it turned on for a repository with the evidence for each, and a preview waiting to be switched on." },
  sections: [
    {
      id: "how",
      heading: "How it works",
      blocks: [
        {
          type: "steps",
          items: [
            { title: "Pick the repositories", text: "Open Setup, at the foot of the left menu beside Settings, and pick the repositories. The token estimate shows before anything starts, and a run that doesn't fit what is left of your monthly limits can't start." },
            { title: "It reads each one", text: "Every setting gets a recommendation with where it came from and the evidence beside it, with a link to the file when there is one. Reading changes nothing." },
            { title: "It turns them on", text: "Do it for me applies the recommendations at once. Or choose Review each setting to see every value first and pick Use, Keep or Edit for each." },
          ],
        },
      ],
    },
    {
      id: "reasons",
      heading: "Where each recommendation comes from",
      blocks: [
        {
          type: "table",
          head: ["Label", "Meaning", "For example"],
          rows: [
            ["Detected", "Read straight from the repository or GitHub", "The test runner in `package.json`, the workflows that run end to end tests, the labels a workflow reacts to, branch protection and its required checks, `CODEOWNERS`, `AGENTS.md`"],
            ["Inferred", "A judgment from those facts and the last 50 merged pull requests", "The review focus, whether to require tests, coder instructions, which CI labels to add, when a pull request counts as stale"],
            ["Default", "Nothing in the repository says otherwise", "CoderHelm's own default"],
          ],
        },
        { type: "p", text: "It sets up the reviewer, stale pull requests, tests, security fixes and workflow settings. It changes CoderHelm's own settings only and opens no pull requests in your repositories." },
      ],
    },
    {
      id: "safe",
      heading: "Changes you approve",
      blocks: [
        {
          type: "cards",
          items: [
            { title: "Keeps your settings", text: "Keep what someone chose is on by default: a setting someone already chose stays as it is. Switching it off reads Replace mine with recommended, and the page warns you before you start." },
            { title: "Previews for anything that closes or merges", text: "Closing stale pull requests starts in Preview only, and auto merge stays off until you pick it yourself. Each shows what it would have done over the last 14 days. Switch on makes it real in one click." },
            { title: "Undo one setting or a whole run", text: "On the results, Undo next to a change puts that one setting back, and Undo this run puts back everything the run changed. A setting someone changed again since is left as it is and listed." },
            { title: "Custom stays custom", text: "A setting changed by hand after Setup applied it is marked Custom, and later runs leave it alone unless you choose to replace it." },
            { title: "Retry what failed", text: "A repository that fails shows its reason on its row, and one button runs again for the failed repositories only." },
            { title: "Every change on the record", text: "Each run, each change and each undo is written to the audit log." },
          ],
        },
        { type: "shot", shot: "setupResults", caption: "The results of a Do it for me run: two previews to switch on, with what each would have done, then each change with its evidence and Undo. Example data." },
      ],
    },
    {
      id: "new",
      heading: "New recommendations",
      blocks: [
        {
          type: "p",
          text: "When a CoderHelm release adds a recommendation, Setup lists it under New recommendations and the left menu shows a badge, which also counts repositories not set up yet. Nothing new turns itself on: review it on every repository or dismiss it for the whole team.",
        },
        {
          type: "list",
          items: [
            "A newly connected repository starts as Not set up",
            "Set up new repos on their own, off by default, applies the choices from your last reviewed run to new repositories and lists what it changed",
            "The reviewer, stale pull request, tests, security, workflow, instructions and alerts settings pages mark a value Recommended or Custom, and most link back with Review in Setup",
          ],
        },
        { type: "actions", items: [{ label: "How Setup works in the docs", href: "https://docs.coderhelm.com/getting-started/setup/" }] },
      ],
    },
    {
      id: "setup-faq",
      heading: "FAQ",
      blocks: [
        {
          type: "faq",
          items: [
            { q: "Will it overwrite settings we already chose?", a: "No, not unless you ask it to. Keep what someone chose is on by default, and when you switch it off the page lists each value it would replace and asks before it applies." },
            { q: "Can it turn on auto merge on its own?", a: "No. Auto merge is only recommended where branch protection requires checks, and no choice turns it on for you, not even Use recommended everywhere. It stays off until you pick it." },
            { q: "Who can run it?", a: "Admins, and anyone whose [custom role](https://docs.coderhelm.com/concepts/roles/) may run Setup. Each change also needs the permission its own settings page needs; a setting you can't change is marked with the permission it needs and stays as it is." },
            { q: "Does it cost tokens?", a: "Reading uses tokens from your team's monthly budget. The estimate shows before it starts, and next to what it has used while it reads." },
          ],
        },
      ],
    },
  ],
  related: ["reviewer", "stale-pull-requests", "tests"],
};

const pullRequests: Page = {
  slug: "pull-requests",
  path: "/pull-requests/",
  navLabel: "Tickets to pull requests",
  title: "GitHub issue and Jira ticket to pull request",
  description:
    "Give CoderHelm a GitHub issue or Jira ticket. It plans the change, writes and tests it, and opens a pull request.",
  h1: "Tickets to pull requests",
  lede:
    "Give a GitHub issue or Jira ticket to CoderHelm. It plans the change, tests it and opens a pull request your team reviews.",
  heroFrame: { id: "run", caption: "A run in the CoderHelm dashboard: each stage from triage to the opened pull request, with the files it changed." },
  sections: [
    {
      id: "triggers",
      heading: "Start a run from the tools you already use",
      blocks: [
        {
          type: "table",
          head: ["Where", "How to start a run"],
          rows: [
            ["GitHub issue", "Assign it to CoderHelm, add the `coderhelm` label, or comment `/coderhelm` or `@coderhelm`."],
            ["Jira ticket", "Assign it to CoderHelm or add the `coderhelm` label. Your admin can change the label."],
            ["CoderHelm dashboard", "Describe the work in a plan and approve it; each task becomes an issue and a run."],
            ["Monitoring alert", "Route a CloudWatch alarm to CoderHelm and a matching rule starts a run. See [alerts](/alerts/)."],
          ],
        },
      ],
    },
    {
      id: "stages",
      heading: "What happens during a run",
      blocks: [
        {
          type: "steps",
          items: [
            { title: "Triage and plan", text: "It reads the ticket, the repository's conventions and your AGENTS.md, then writes a plan with the files it will touch." },
            { title: "Implement and test", text: "It writes the change on a `coderhelm/` branch and runs your real build, lint and tests in a sandbox that holds no credentials." },
            { title: "Review and open", text: "It reviews its own work, runs a security check, resolves conflicts with the base branch and opens the pull request." },
            { title: "Prove it on the preview", text: "When the change shows in the browser, it finds the pull request's preview wherever your host publishes it, runs an end to end test for each acceptance criterion (it must fail on staging and pass on the preview), and adds screenshots of the changed pages at desktop and phone width. See [previews](https://docs.coderhelm.com/concepts/previews/)." },
          ],
        },
        { type: "p", text: "Pull requests open as drafts while the work is in progress, and are marked ready for review when CoderHelm is done." },
      ],
    },
    {
      id: "plans",
      heading: "Plans: describe the work, get ordered tickets",
      blocks: [
        {
          type: "p",
          text: "In the dashboard, describe what you want to build. CoderHelm streams a plan as it reasons, searching your code and the MCP servers you connected for the details. Approve it and each task becomes a GitHub issue and a run, in order. Each task's state follows its runs and pull requests, the plan lists what needs you, and it is done only when every task merged.",
        },
      ],
    },
    {
      id: "pr-faq",
      heading: "FAQ",
      blocks: [
        {
          type: "faq",
          items: [
            { q: "Can CoderHelm read screenshots attached to a ticket?", a: "Yes, images attached to the ticket are read along with its text." },
            { q: "Will the pull request follow our conventions?", a: "It reads AGENTS.md, CLAUDE.md and the instruction files other coding tools keep in the repository, plus the guardrails, custom instructions and team voice your admins set." },
            { q: "What if CI fails on the pull request?", a: "It reads the failing check's logs, fixes the cause and pushes again. It stops when the same failure happens twice, so it never loops on a problem it cannot fix. See [maintenance](/maintenance/)." },
          ],
        },
      ],
    },
  ],
  related: ["maintenance", "reviewer", "skills"],
};

const reviewer: Page = {
  slug: "reviewer",
  path: "/reviewer/",
  navLabel: "Code review",
  title: "AI code review for GitHub pull requests",
  description:
    "CoderHelm reviews your team's GitHub pull requests with the whole repository in mind. It blocks a merge only for a problem it can show.",
  h1: "Code review",
  lede:
    "CoderHelm reviews every pull request on the repos you choose. It reads the whole change and reviews again on every push.",
  heroFrame: { id: "review", caption: "A CoderHelm review on GitHub: a risk level with the reason, a line comment with a suggested fix, and earlier comments resolved after they were fixed." },
  sections: [
    {
      id: "what",
      heading: "What a review includes",
      blocks: [
        {
          type: "list",
          items: [
            "Context beyond the diff: the callers of what changed from a code graph, callers in your team's other repositories from the App map, and the contracts other repositories use",
            "The whole pull request judged as one change, every file and commit, with the callers it searched for, the git history and blame it read and the checks on the pull request",
            "A second, stricter pass that drops findings it can't back up",
            "Comments on the exact lines, with GitHub suggestions you can apply",
            "A risk level of low, medium or high; migrations, auth, secrets and payments always rate high",
            "Changes are requested only for a bug with an input that breaks it, a security problem, a failing check the change caused or a risk of data loss, with where it is and the evidence; everything else is a note on the approval",
            "Each rule, built in or stated by your team, speaks only to a change in its scope: the review decides that first, and a rule never blocks a change it isn't about",
            "CI read the way GitHub shows it: check runs and commit statuses, so CI outside GitHub Actions counts",
            "GitHub Code Quality findings already open on the changed files are never reported twice, and a change that fixes them says so",
            "One review of a pull request at a time: pushes within ten minutes fold into one review of the newest commit, and a commit it already reviewed gets no new review unless someone asks",
            "After a request for changes, a push is reviewed on what changed and the open findings; every approval rests on a full review of the whole pull request, and its own comments are resolved once they are fixed",
            "One thread per issue across reviews, and a person's reply settles a finding",
            "A reply under a finding is answered briefly in the thread; the verdict changes only when the reply settles the finding",
            "Answers in the thread: `@coderhelm` with a question, `@coderhelm re-review`, or the Re-request review button",
            "A CoderHelm review check on the commit from the moment a review is scheduled, naming what holds the merge and linking to a page that follows the review step by step",
            "Draft pull requests are skipped until they are marked ready",
          ],
        },
      ],
    },
    {
      id: "options",
      heading: "Options a repository can turn on",
      blocks: [
        {
          type: "cards",
          items: [
            { title: "Auto merge, only when safe", text: "Off by default. Merges only the exact commit it reviewed, after a person approves and every check is green." },
            { title: "Runs the right CI", text: "Adds the labels your CI listens for, such as which end to end suites to run or a staging deploy, based on what the pull request changes. It uses the labels your repository already describes." },
            { title: "Holds the line on tests", text: "Sends back pull requests that change behavior without new or updated tests, and says what to test and where." },
            { title: "Release tags", text: "Tags a release after merges, grouping merges that land close together (within 15 minutes by default)." },
            { title: "Deploy check", text: "With auto merge and the deploy check on, it follows the deploy of the merge and of the release tag, reports only failures that are new, and when its own merged change breaks the deploy it opens a revert pull request for your team to approve. It never rolls back a shared branch by itself." },
            { title: "Learns from your team", text: "Rate a review and add a note. Later reviews on that repository follow the feedback, on top of AGENTS.md and your review instructions." },
            { title: "Closes stale pull requests", text: "Off by default. After 7 days with no activity from a person it adds a stale label and warns; 7 days later, if nothing happened, it closes the pull request and says how to reopen. Its own comments and bots never count, and it starts in Preview only, which lists what it would mark and close.", href: "/stale-pull-requests/" },
          ],
        },
      ],
    },
    {
      id: "review-faq",
      heading: "FAQ",
      blocks: [
        {
          type: "faq",
          items: [
            { q: "Does it review pull requests written by people?", a: "Yes. Any pull request with the review label is reviewed, whoever wrote it." },
            { q: "Can it merge on its own?", a: "Only if you turn on auto merge for the repository, and even then only the exact commit it reviewed, after a person approves and every check passes." },
            { q: "Where do I see past reviews?", a: "The Reviewer page in the dashboard lists every review with its ratings, and lets you review a pull request on demand." },
            { q: "Will it close a pull request someone still needs?", a: "Only after a warning and a grace period with no activity from a person, and never one with an exempt label like `keep-open` or `security`, a draft, or one CoderHelm is still working on. Comment `@coderhelm keep open`, push or remove the stale label to keep it. Closing keeps the branch, and reopening picks it back up. See [stale pull requests](/stale-pull-requests/)." },
          ],
        },
      ],
    },
  ],
  related: ["stale-pull-requests", "maintenance", "tests"],
};

const stalePrs: Page = {
  slug: "stale-pull-requests",
  path: "/stale-pull-requests/",
  navLabel: "Stale pull requests",
  title: "Close stale pull requests without losing work",
  description:
    "CoderHelm marks a pull request stale after 7 days with no activity from a person, warns on it, and closes it 7 days later if nothing happened. Bot comments never count, it starts in Preview only and the branch is kept.",
  h1: "Stale pull requests",
  lede:
    "Old pull requests pile up and hide the ones that matter. CoderHelm finds the ones no person has touched in weeks, warns on them, and closes them only if nothing happens, with a comment that says how to reopen.",
  heroFrame: { id: "stale", caption: "A quiet pull request: the stale label and the warning, a bot comment that does not count as activity, and the close a week later with the branch kept." },
  sections: [
    {
      id: "how",
      heading: "How it decides",
      blocks: [
        {
          type: "steps",
          items: [
            { title: "Quiet for 7 days", text: "A pull request with no activity from a person for 7 days gets the `stale` label and a warning comment that says how to keep it open." },
            { title: "Grace period of 7 days", text: "Any activity in that time takes the label off on its own, and so does a person removing the label." },
            { title: "Closed, with a way back", text: "If nothing happened, it closes the pull request with a comment that says how to reopen. The commits and the conversation stay, and the branch is kept." },
          ],
        },
        { type: "p", text: "It looks at the open pull requests of each repository the reviewer is on for, about once an hour. Both numbers, the label and both comments are settings." },
      ],
    },
    {
      id: "activity",
      heading: "Bot comments are not activity",
      blocks: [
        {
          type: "p",
          text: "Activity is read from the pull request's timeline, not from its last updated time, which every bot comment and label moves. So its own warning never counts as activity, and neither do other bots.",
        },
        {
          type: "table",
          head: ["Counts as activity", "Never counts"],
          rows: [
            ["A commit, including CoderHelm's own", "CoderHelm's warning, its label and its other comments"],
            ["A force push", "Comments and commits from other bots"],
            ["A person's comment, review or review comment", "CI runs"],
            ["A person changing a label, requesting a review, changing the draft state or reopening", "Pushes to the base branch"],
          ],
        },
      ],
    },
    {
      id: "never",
      heading: "Pull requests it leaves alone",
      blocks: [
        {
          type: "list",
          items: [
            "Pull requests with an exempt label: `keep-open`, `pinned`, `security` and `do-not-close` by default, and you choose the list",
            "Drafts, unless you turn that off",
            "Pull requests by authors you list, people or bots",
            "A pull request a CoderHelm run is working on, one it will check again on its own, or one auto merge is waiting to merge",
            "Any pull request someone kept open, from the dashboard or with `@coderhelm keep open`",
            "With **Only CoderHelm's own** chosen, every pull request CoderHelm didn't open",
          ],
        },
      ],
    },
    {
      id: "safe",
      heading: "Defaults",
      blocks: [
        {
          type: "cards",
          items: [
            { title: "Off by default", text: "Nothing happens until an admin turns it on." },
            { title: "Starts in Preview only", text: "The mode is Off, Preview only or On. In Preview only the dashboard lists what would be marked and closed, and when, under Would mark or close, and nothing changes on GitHub until you pick On. Check now works the list out again at any time." },
            { title: "Keep open, anywhere", text: "Comment `@coderhelm keep open`, push a commit, comment or remove the label. The author or anyone with write access can keep a pull request open." },
            { title: "The branch is kept", text: "Closing keeps the branch unless you choose to delete it, and even then never a fork's branch, the default branch or a branch another pull request is based on." },
            { title: "Closes are capped", text: "At most 10 closes per repository each hour by default, writes one at a time, and it waits out GitHub's rate limit." },
            { title: "Every action listed", text: "Each pull request marked, closed, un-staled or kept open is listed in the dashboard with the reason." },
          ],
        },
      ],
    },
    {
      id: "settings",
      heading: "Your team's settings, or one repository's",
      blocks: [
        {
          type: "p",
          text: "Set it once for every repository, and give any repository its own settings. Both comments are yours to edit: leave one empty for the default, and the days and the label are filled in for you. See the [docs](https://docs.coderhelm.com/getting-started/stale-pull-requests/) for every setting.",
        },
        {
          type: "faq",
          items: [
            { q: "Will it close a pull request someone still needs?", a: "Only after a warning and 7 more days with no activity from a person, and never one that is exempt. A comment, a push or `@coderhelm keep open` keeps it." },
            { q: "What happens when someone reopens it?", a: "It is treated like any other open pull request: reopening counts as activity, so the stale label comes off and it won't be marked again until it has gone the full quiet period (7 days by default) without activity." },
            { q: "Does it need new GitHub permissions?", a: "No. It uses the permissions the CoderHelm GitHub App already has, and needs the permission to change contents only if you turn on deleting branches." },
          ],
        },
      ],
    },
  ],
  related: ["reviewer", "maintenance", "pull-requests"],
};

const maintenance: Page = {
  slug: "maintenance",
  path: "/maintenance/",
  navLabel: "CI and comment fixes",
  title: "AI that fixes failing CI and answers review comments",
  description:
    "CoderHelm stays on the code after the pull request: it answers review comments, fixes failing CI on its pull requests, resolves merge conflicts, checks deploys after merge and writes release notes.",
  h1: "Maintenance",
  lede:
    "Opening a pull request is where most AI tools stop. CoderHelm keeps working on it until it is merged, and keeps watching the code after that.",
  heroFrame: { id: "maintain", caption: "The timeline of one CoderHelm pull request: a check it fixed, a review comment it answered, the merge and the deploy check after it." },
  sections: [
    {
      id: "before-merge",
      heading: "Until the pull request is merged",
      blocks: [
        {
          type: "cards",
          items: [
            { title: "Answers review comments", text: "Request changes or ask a question on its pull request. It replies, pushes the fix and says what changed." },
            { title: "Fixes failing CI", text: "When a check fails on its pull request, it reads the logs, fixes the cause and pushes again. It stops when the same failure repeats twice, and caps automatic pushes at eight, or sixteen while each push still changes what fails. When only [quarantined tests](/tests/) failed, it treats the run as passing instead." },
            { title: "Keeps the branch current", text: "Resolves merge conflicts with the base branch before it works on feedback, so a pull request does not go stale while it waits." },
            { title: "Tells your failures from its own", text: "When an end to end test fails for a reason the pull request did not cause, it runs it once more and says so, with the evidence." },
            { title: "One pull request for the work", text: "When its own open pull request already covers a ticket, the run continues in it and says what it carried over. A person's pull request is never touched." },
            { title: "Never a silent draft", text: "A finished run's pull request is marked ready, or stays a draft with each reason and what to do, shown on the run page." },
            { title: "Waits out GitHub's limits", text: "When GitHub's hourly limit is reached, runs and reviews wait for the reset and continue, and the run page says when." },
          ],
        },
      ],
    },
    {
      id: "after-merge",
      heading: "After the merge",
      blocks: [
        {
          type: "cards",
          items: [
            { title: "Checks the deploy", text: "With auto merge and the deploy check on, it follows the deploy of the merge and of the release tag, reports only failures that are new compared with before the merge, and when its own merged change breaks the deploy it opens a revert pull request for your team to approve. It never rolls back a shared branch by itself." },
            { title: "Turns alerts into fixes", text: "Production alarms routed to CoderHelm become analyzed pull requests in the right repository.", href: "/alerts/" },
            { title: "Fixes what's reachable", text: "Advisories your code actually reaches get a fix pull request and a deadline. The rest wait for a weekly batch instead of flooding you with pull requests.", href: "/security-fixes/" },
            { title: "Keeps tests healthy", text: "Flaky tests stop blocking builds, broken ones are never hidden, and fix pull requests come with proof.", href: "/tests/" },
            { title: "Writes release notes", text: "Tags releases after merges and writes notes your team can read, published to the GitHub release. It can also add them to a Confluence page or send them to your own automation." },
          ],
        },
      ],
    },
    {
      id: "maint-faq",
      heading: "FAQ",
      blocks: [
        {
          type: "faq",
          items: [
            { q: "Does CoderHelm fix CI on pull requests it did not write?", a: "It fixes failures on its own pull requests. On your team's pull requests the reviewer explains failures, and for end to end tests it says whether a failure is known flaky, a bad run or likely caused by the change." },
            { q: "Can it loop forever on a failing check?", a: "No. It stops when the same failure happens twice and caps automatic pushes, then reports what it found." },
          ],
        },
      ],
    },
  ],
  related: ["alerts", "tests", "reviewer"],
};

const alerts: Page = {
  slug: "alerts",
  path: "/alerts/",
  navLabel: "Alerts it fixes",
  title: "CloudWatch alarm to pull request",
  description:
    "CoderHelm turns CloudWatch alarms into fix pull requests in the right repository. A person approves each one.",
  h1: "Alerts to pull requests",
  lede:
    "A production alarm becomes a pull request with its likely cause and a fix. Your team reviews it like any other.",
  heroFrame: { id: "alert", caption: "An alarm routed to a repository, the pull request CoderHelm opened for it, and the recovery paired with the original alert." },
  sections: [
    {
      id: "how",
      heading: "How alert routing works",
      blocks: [
        {
          type: "steps",
          items: [
            { title: "Send alerts to SNS", text: "CloudWatch alarm notifications, AWS Chatbot messages, EventBridge events or plain messages, on a topic in an AWS account your team connected." },
            { title: "Add rules", text: "Each rule names the alarms or alert text it takes, the repository to fix them in and how to act." },
            { title: "Review the fix", text: "The pull request goes through normal review. A pull request CoderHelm wrote never merges without a person's approval." },
          ],
        },
      ],
    },
    {
      id: "pairing",
      heading: "Alerts and recoveries, paired",
      blocks: [
        {
          type: "p",
          text: "When an alarm returns to OK, CoderHelm matches the recovery to the alert that raised it and posts a linked resolved card in Microsoft Teams or Slack, so the channel shows what is still open. Alerts no rule takes are only posted to your Teams or Slack channel.",
        },
      ],
    },
    {
      id: "limits",
      heading: "Noise control",
      blocks: [
        {
          type: "list",
          items: [
            "Every message must carry a valid SNS signature, from a topic in an AWS account your team connected",
            "Alert text is treated as data, never as instructions",
            "Repeats of the same alert are collapsed into one",
            "An alarm that keeps firing or flaps can post once until it really clears, or once a day, per route or per alarm",
            "Each rule has a daily run cap, and alert runs stop for the day at your team's alert token budget",
          ],
        },
      ],
    },
    {
      id: "logs",
      heading: "Log findings, every six hours",
      blocks: [
        {
          type: "p",
          text: "Connect AWS with a CloudFormation stack that creates a read only role, and CoderHelm scans the CloudWatch log groups you choose every six hours. Each finding has a severity, a summary and a suggested action, and becomes a plan with one click.",
        },
        {
          type: "p",
          text: "A finding that goes quiet resolves on its own after a quiet period that follows how often it happened, and the page says when. When checks of an AWS account fail, the page says so. A self hosted install reads the logs in its own AWS account with its own roles, so there is no stack to launch.",
        },
      ],
    },
  ],
  related: ["maintenance", "data-sources", "security"],
};

const securityFixes: Page = {
  slug: "security-fixes",
  path: "/security-fixes/",
  navLabel: "Security fixes",
  title: "Security fixes for what your code reaches",
  description:
    "CoderHelm checks each advisory that touches your dependencies against your code, opens one fix pull request per repository with CI green, gives each finding a deadline and posts the urgent ones to your alerts channel.",
  h1: "Security fixes",
  lede:
    "An alert for every package that is present, and a pull request for every alert, is noise. CoderHelm reads your code to see whether it calls the vulnerable part, shows you the lines, and spends its pull requests and your attention where they matter.",
  heroFrame: { id: "secfix", caption: "A finding marked reachable, with the lines that call the vulnerable code, its deadline and the fix pull request." },
  sections: [
    {
      id: "how",
      heading: "From an advisory to a merged fix",
      blocks: [
        {
          type: "steps",
          items: [
            { title: "Match", text: "Each repository's dependency list is kept up to date, so a new advisory is a lookup. The same flaw listed under its CVE, GHSA and ecosystem IDs counts once." },
            { title: "Check", text: "Development only packages drop to the lowest tier at once. For the rest, CoderHelm searches the code for the package and the functions the advisory names, reads what it finds, and writes a verdict with the files and lines." },
            { title: "Fix", text: "One pull request per repository, not per package: new fixes join the open one. Lockfiles are regenerated by your own package manager. When a major version is needed, it can fix the breaking changes in the same pull request. When Dependabot or Renovate already opened one, it adopts it instead of opening a duplicate." },
            { title: "Tell", text: "Urgent findings post a card to the same channel as your production alerts, updated when the pull request opens, passes CI and merges, and again as the deadline nears." },
          ],
        },
      ],
    },
    {
      id: "verdicts",
      heading: "Four verdicts, each with its evidence",
      blocks: [
        {
          type: "table",
          head: ["Verdict", "Meaning"],
          rows: [
            ["Reachable", "Your code calls the vulnerable part of the package."],
            ["Present, not reachable", "The package is loaded, but nothing calls the vulnerable part."],
            ["Not loaded", "Development or test only."],
            ["Unknown", "The evidence is missing. Ranked one tier below reachable until the check settles; only the exploited list or a high chance of exploitation raises it."],
          ],
        },
        { type: "p", text: "A verdict never closes an alert on its own. Not reachable lowers the tier; only a person dismisses a finding, with a reason that is kept, and that also dismisses the Dependabot alert when the GitHub App may change alerts." },
      ],
    },
    {
      id: "tiers",
      heading: "Tiers and deadlines your team sets",
      blocks: [
        {
          type: "table",
          head: ["Tier", "When", "What happens", "Due"],
          rows: [
            ["P0", "On CISA's exploited list and loaded at runtime, critical and reachable, or a malicious package", "Pull request at once, card posted", "3 days, or the exploited list's date"],
            ["P1", "High and reachable, or likely to be exploited soon", "Pull request within the hour, card posted", "7 days"],
            ["P2", "Medium and reachable, or not reachable but critical, on the exploited list or likely to be exploited", "Pull requests once a day, grouped", "30 days"],
            ["P3", "Development only, not loaded, or low", "One grouped pull request a week", "90 days"],
          ],
        },
        { type: "p", text: "Every part is a setting: when each tier gets a pull request, which tiers post, the days, the labels, and an ignore list where every entry needs a reason and an end date. Turned on, it opens fix pull requests (the recommended choice) within daily limits on fix runs, tokens and cards, so it never runs away with your budget. Or preview first, which opens nothing, and open fix pull requests by hand. The Security page shows each advisory source, when it was last read and what it found." },
      ],
    },
    {
      id: "sources",
      heading: "Where the advisories come from",
      blocks: [
        {
          type: "list",
          items: [
            "OSV.dev, asked about each package and version you use",
            "Dependabot alerts, as they happen, when they are on",
            "GitHub's advisories, for repositories where Dependabot alerts are off",
            "CISA's list of exploited vulnerabilities and FIRST's EPSS scores, for how urgent each one is",
            "Java's own advisories, for the Java version you run, read from Dockerfile images, version files, build settings, CI setup and Lambda declarations, so a bug in the JDK itself becomes a finding: a pull request to the fixed version when one is out, otherwise a rebuild or the advisory's mitigation",
          ],
        },
        { type: "p", text: "A [self hosted](/self-host/) install stores every dependency list in its own AWS account and sends OSV only package names and versions. See the [docs](https://docs.coderhelm.com/getting-started/security-fixes/) for what is sent where." },
      ],
    },
    {
      id: "infrastructure",
      heading: "What you run on AWS, and who has to fix it",
      blocks: [
        { type: "p", text: "Switch on Infrastructure vulnerabilities for a connected AWS account, and CoderHelm reads, read-only and once a day, which AMIs, node groups, databases and caches run there. It matches them by version against AWS's security bulletins and the Amazon Linux and Bottlerocket advisories, with no model and no tokens. It never reads Lambda function settings or user data." },
        {
          type: "table",
          head: ["Fix", "What you get"],
          rows: [
            ["Pull request", "In the Terraform that defines the resource: the AMI, a node group's release version, a Lambda runtime or a Dockerfile base image."],
            ["Apply in AWS", "A pending RDS or Aurora update with no code equivalent. An admin approves it, in the next maintenance window or now, and CoderHelm applies it, the copy outside production first."],
            ["Step in AWS", "The exact CLI command, the console path and AWS's apply-by date, for the other RDS, ElastiCache and OpenSearch updates. CoderHelm never runs it."],
            ["AWS-managed", "Fargate, Lambda, the EKS control plane: AWS patches them, the bulletin says so, and they never count as open."],
          ],
        },
        { type: "p", text: "One row per fix, however many advisories it clears, and it closes only when the next read of the account shows the fix running. See [infrastructure vulnerabilities](/infrastructure-vulnerabilities/), and the [docs](https://docs.coderhelm.com/getting-started/infrastructure-vulnerabilities/) for the permissions and a worked example." },
      ],
    },
  ],
  related: ["infrastructure-vulnerabilities", "alerts", "maintenance"],
};

const infraVulns: Page = {
  slug: "infrastructure-vulnerabilities",
  path: "/infrastructure-vulnerabilities/",
  navLabel: "AWS vulnerabilities",
  title: "Vulnerabilities in what you run on AWS, and who has to fix them",
  description:
    "CoderHelm checks the AMIs, kernels, container base images, EKS nodes, databases and caches in your AWS accounts against AWS's security bulletins, opens the fix pull request or shows the exact AWS step, and marks what AWS patches for you.",
  h1: "AWS vulnerabilities",
  lede:
    "A security bulletin lists every service it touches. CoderHelm reads what actually runs in your AWS accounts, says for each resource whether you have to act, and hands you the fix: a pull request in the code that defines it, or the exact step to run in AWS.",
  heroFrame: { id: "infra", caption: "One AWS bulletin across a team's account: a fix pull request for the instances, one for the node group, a runbook for the database, and what AWS patches on its own." },
  sections: [
    {
      id: "how",
      heading: "From a bulletin to a fix that is running",
      blocks: [
        {
          type: "steps",
          items: [
            { title: "Read the bulletins", text: "Once a day, AWS's security bulletins, the Amazon Linux and Bottlerocket advisories, Lambda runtime end dates and AWS's latest images. Nothing about your accounts is sent to read them." },
            { title: "Read your account", text: "Once a day, through the same read only role CoderHelm already uses: describe and list calls only. It matches by version, with no model, so it costs no tokens." },
            { title: "Follow live AWS", text: "A finding closes as fixed only when a read of the account shows the fix running, such as the new AMI on every instance, and as removed when the resource is gone. A merged pull request that never rolled out stays open. Opening the page reads AWS again when the last read is more than five minutes old." },
          ],
        },
      ],
    },
    {
      id: "what",
      heading: "What it checks",
      blocks: [
        {
          type: "table",
          head: ["Resource", "What it reads"],
          rows: [
            ["EC2 instances and Auto Scaling groups", "The AMI and its release, the installed kernel for instances managed by Systems Manager, and whether the internet can reach them"],
            ["Container images", "The base image in a Dockerfile `FROM`, and ECR's own scan results for the images your services run"],
            ["EKS node groups", "Each node group's release version and AMI type, and whether the cluster uses Auto Mode"],
            ["Databases and caches", "RDS and Aurora engine versions and the OS updates AWS has waiting, ElastiCache service updates and OpenSearch software updates"],
            ["Lambda functions", "Runtimes, read from your Terraform: a deprecated runtime gets no more patches"],
          ],
        },
        { type: "p", text: "It never reads Lambda function settings, which hold environment variables, or user data. It changes nothing in your account, except a database update an admin approved, and only when the role allows it." },
      ],
    },
    {
      id: "fixes",
      heading: "Four kinds of fix, one row each",
      blocks: [
        {
          type: "table",
          head: ["Fix", "When", "What you get"],
          rows: [
            ["Fix PR", "The change is in the code that defines the resource", "A pull request that points the AMI at AWS's latest image, sets a node group's release version, changes a Lambda runtime or bumps a Dockerfile base image, with the rollout step when one is needed"],
            ["Apply in AWS", "A pending RDS or Aurora update with no code equivalent", "An admin approves it, in the next maintenance window or now, and CoderHelm applies it through AWS's own pending maintenance action, the copy outside production first. It needs the `ApplyMaintenance` option on the role"],
            ["Runbook", "The change happens in AWS", "The exact AWS CLI command, the path in the AWS console and AWS's apply by date. CoderHelm never runs it"],
            ["AWS-managed", "AWS patches it itself", "The bulletin's reason, collapsed at the bottom. Never counted as open"],
          ],
        },
        { type: "p", text: "One row is one fix: one AMI, one node group, one database, however many advisories it clears. Urgency uses the same tiers as [security fixes](/security-fixes/), with whether the internet can reach the resource in place of whether your code reaches the vulnerable part." },
        { type: "shot", shot: "infra", caption: "Security, Infrastructure: what needs action now, then one row per fix with its tier, the kind of fix and the resource. Example data." },
      ],
    },
    {
      id: "where",
      heading: "Where it shows",
      blocks: [
        {
          type: "cards",
          items: [
            { title: "Off until you switch it on", text: "An admin switches it on for each connected AWS account, in Settings, Integrations, AWS. When the role lacks the reads, one link adds exactly those permissions." },
            { title: "Security, Infrastructure", text: "Every open finding with its tier, fix and evidence, filtered by tier or by fix, Check accounts now for admins, and each source with when it was last read." },
            { title: "Insights, Infrastructure", text: "Running in AWS, beside the review of your infrastructure code: every resource with its versions, where it is defined and its open findings. Fixed findings and time to fix show in Analytics." },
          ],
        },
      ],
    },
    {
      id: "infra-faq",
      heading: "FAQ",
      blocks: [
        {
          type: "faq",
          items: [
            { q: "Does it change anything in my AWS account?", a: "Only a database update an admin approved, and only when the role has the `ApplyMaintenance` option on. Everything else it reads with describe and list calls only: fixes in code arrive as pull requests a person reviews, and other steps in AWS are shown for a person to run." },
            { q: "Does it cost tokens?", a: "No. Matching is by version, with no model. Only the fix pull requests it opens use tokens, within the same daily limits as dependency fixes." },
            { q: "Can it use Amazon Inspector or AWS Health?", a: "Both are optional, switched on in the Security policy. When Inspector is on and CoderHelm may read its findings, they take the place of its own matching for what Inspector covers. AWS Health names your affected resources for some bulletins. See the [docs](https://docs.coderhelm.com/getting-started/infrastructure-vulnerabilities/) for the permissions and a worked example." },
          ],
        },
      ],
    },
  ],
  related: ["security-fixes", "alerts", "self-host"],
};

const tests: Page = {
  slug: "tests",
  path: "/tests/",
  navLabel: "Flaky tests",
  title: "Flaky test detection and quarantine",
  description:
    "CoderHelm reads the end to end results your CI produces, tells flaky tests from broken ones, keeps flaky tests from failing builds and opens fix pull requests that must pass twenty runs in a row.",
  h1: "Flaky tests",
  lede:
    "CoderHelm reads every end to end run your CI already produces, tells a flaky test from a broken one, and acts on it.",
  heroFrame: { id: "tests", caption: "The Tests page: each test's history run by run, flaky and broken tests told apart, and the quarantine list." },
  sections: [
    {
      id: "detect",
      heading: "Flaky, broken or a bad run",
      blocks: [
        {
          type: "cards",
          items: [
            { title: "Told apart", text: "A test that passed and failed on the same commit is flaky. One that fails almost every time is broken. A run where many tests fail together is a bad run, not many flaky tests." },
            { title: "\"Is this failure mine?\"", text: "Each failing test on a pull request gets one line in the review: known flaky with its history, a bad run, or likely caused by the files this pull request changed." },
            { title: "Quarantine, never for broken tests", text: "When your team turns it on, flaky tests keep running and being recorded but stop failing the build. A broken test is never quarantined. Owners get a ticket after two days by default; each team picks between 1 and 30." },
            { title: "Quarantined failures don't block", text: "When the only failing tests in a run are quarantined ones, CoderHelm treats the run as passing: it does not start a CI fix, armed auto merge goes ahead, and a note on the pull request names the tests." },
            { title: "Fix pull requests with proof", text: "CoderHelm reproduces the flake, fixes it, and marks the pull request ready only after twenty green runs in a row." },
            { title: "Tests you are missing", text: "Uncovered changes and bug fixes without tests become suggested tests, each proposed only after it passes ten repeat runs." },
            { title: "Every run on one page", text: "Runs, each test's history, failures grouped by cause, the slowest tests and the quarantine list." },
            { title: "Fits your CI", text: "Quarantined tests still run in your CI. The Tests page shows the workflow step that keeps them from failing the build itself." },
          ],
        },
      ],
    },
    {
      id: "formats",
      heading: "Reports it reads",
      blocks: [
        {
          type: "p",
          text: "Playwright (JSON or HTML), JUnit XML and Cucumber JSON. Results that never reach GitHub, such as a device farm, can be uploaded with a GitHub Actions token, so there is no secret to store.",
        },
      ],
    },
  ],
  related: ["maintenance", "reviewer", "pull-requests"],
};

const dataSources: Page = {
  slug: "data-sources",
  path: "/data-sources/",
  navLabel: "Data sources",
  title: "Read only data sources for CoderHelm agents",
  description:
    "CoderHelm checks your GraphQL API, CloudWatch Logs, PostgreSQL and Redshift while it plans, writes and reviews, with every lookup read only, enforced in code and recorded.",
  h1: "Data sources",
  lede:
    "Connect your API, logs and databases. While CoderHelm plans, writes code and reviews, it checks what the running system really has: whether a field exists, what a setting is, what the service logged.",
  heroFrame: { id: "lookup", caption: "A bug ticket investigated with a database lookup and a log search, both read only and recorded, before any code is planned." },
  sections: [
    {
      id: "sources",
      heading: "What it can look up",
      blocks: [
        {
          type: "list",
          items: [
            "Your GraphQL API, your CloudWatch Logs, your PostgreSQL databases and your Redshift warehouse",
            "Bug tickets come with evidence: the record, the error and the code that raised it",
            "Reviews confirm a field or table really exists before flagging it",
            "Setup takes minutes: paste one script into AWS CloudShell",
            "Your own tools: named lookups your engineers write once, run only after a second admin approves each exact version",
          ],
        },
      ],
    },
    {
      id: "locks",
      heading: "Read only, enforced in code at every step",
      blocks: [
        { type: "p", text: "Not a promise in a prompt. Each lock below stops a write on its own." },
        {
          type: "cards",
          items: [
            { title: "One read at a time", text: "Each lookup is checked before it is sent: one SELECT, one GraphQL query or one log search. Anything that could change data is refused." },
            { title: "Rolled back, every time", text: "Database lookups run in a read only transaction that is always rolled back." },
            { title: "A user that can only read", text: "CoderHelm signs in as a database user that cannot change any table, checked when you connect and again before use." },
            { title: "A role tied to your team", text: "Access goes through a role in your AWS account that only works with your team's external ID. Delete the role and access ends." },
            { title: "Hidden stays hidden", text: "Fields you hide are refused wherever they appear. Secrets, email addresses and card numbers are scrubbed from results, and only the log groups you choose can be searched." },
            { title: "Every lookup on the record", text: "Each lookup is logged with who asked, what they asked and for which pull request. Follow it live, and switch any source off." },
          ],
        },
      ],
    },
  ],
  related: ["security", "alerts", "skills"],
};

const skills: Page = {
  slug: "skills",
  path: "/skills/",
  navLabel: "Skills",
  title: "Team skills, agent briefs and MCP servers",
  description:
    "CoderHelm works your way: it reads your AGENTS.md, the skills and agent briefs your team keeps in a repository, the MCP servers you connect and what it learned on past runs.",
  h1: "Skills, rules and MCP servers",
  lede:
    "Keep your team's skills and agent briefs in a repository and CoderHelm reads the ones that fit the work. Connect the MCP servers you use and it pulls context from them while it plans and builds.",
  heroFrame: { id: "skills", caption: "A connected skills repository: each skill and agent brief, its switch, and how often the agents read it." },
  sections: [
    {
      id: "skills-repo",
      heading: "Skills kept in a repository",
      blocks: [
        {
          type: "list",
          items: [
            "Skills from `skills/<name>/SKILL.md` or `.claude/skills/<name>/SKILL.md`, with the text files next to them",
            "Agent briefs from `agents/<name>.md` and command steps from `commands/<name>.md`",
            "Read from the default branch only, so only merged, reviewed text is used, and synced after every merge",
            "Text only: nothing from a skills repository is ever run, and every guard stays in place",
            "Each item has a switch, and you can see how often each agent read it",
          ],
        },
      ],
    },
    {
      id: "rules",
      heading: "Your rules",
      blocks: [
        {
          type: "p",
          text: "CoderHelm reads AGENTS.md, CLAUDE.md and the instruction files other coding tools keep in each repository. Admins add guardrails, custom instructions and a team voice for pull request descriptions.",
        },
      ],
    },
    {
      id: "mcp",
      heading: "MCP servers",
      blocks: [
        {
          type: "p",
          text: "Connect any of 18 MCP servers and CoderHelm can use them while it plans and implements: Figma, Sentry, Linear, Notion, Vercel, Stripe, PostHog, GitLab, Neon, Turso, Snyk, LaunchDarkly, MongoDB Atlas, Grafana, Redis, Upstash, Sanity and Atlassian for Jira and Confluence. Credentials are stored encrypted with AWS KMS.",
        },
        {
          type: "p",
          text: "Figma signs in with one click through CoderHelm's Figma app, on the hosted service and on hybrid installs, or with your team's own Figma app or a key. Agents read your Figma files (components, design tokens and layout) while they plan and build, so the UI they build can match the design. Access is read only: nothing in Figma is changed.",
        },
      ],
    },
    {
      id: "memory",
      heading: "Memory you can see",
      blocks: [
        {
          type: "p",
          text: "CoderHelm remembers what it learns on each repository, kept per team and per repository. Each agent has a profile showing what it knows and where it learned it, and you can pin, edit, forget or teach it something new.",
        },
      ],
    },
    {
      id: "earned-budget",
      heading: "Budget that follows results",
      blocks: [
        {
          type: "p",
          text: "Every agent can do its work in more than one way, and CoderHelm gives more budget to the ways whose work your team keeps more of for the tokens they use, counting only what people, CI and time did. Read how it works on the [Rewards page](/rewards/).",
        },
      ],
    },
  ],
  related: ["pull-requests", "data-sources", "reviewer"],
};

const security: Page = {
  slug: "security",
  path: "/security/",
  navLabel: "Security",
  title: "Security and data handling",
  description:
    "How CoderHelm handles your code and data: your own model key, changes on its own branch, builds in a sandbox with no credentials, read only data access, KMS encryption, team roles, and what passes through CoderHelm when you self-host.",
  h1: "Security and data handling",
  lede:
    "Every guard on this page is enforced by the platform itself, so it holds whatever the model writes.",
  heroNote:
    "This page is about how CoderHelm protects your code and data. Looking for how CoderHelm fixes vulnerable dependencies in your code? See [Security fixes](/security-fixes/).",
  sections: [
    {
      id: "code",
      heading: "Your code",
      blocks: [
        {
          type: "list",
          items: [
            "CoderHelm reads your repositories through its GitHub App, only the ones you install it on, and only with the permissions you grant",
            "Your build, lint and tests run in a separate sandbox that holds no credentials; the copy of the source it uses is deleted within one day",
            "CoderHelm keeps no copies of your repositories. It keeps what you need to see its work: each run's log (with likely secrets masked), its pull requests and reviews, Chat, memories, and a code graph and app map of names, paths and references, not whole files",
            "Every change goes on a `coderhelm/` branch and arrives as a pull request. A person approves each pull request CoderHelm wrote; with auto merge on, CoderHelm then merges the exact commit it reviewed once every check passes",
            "Your content is never used to train AI models",
          ],
        },
      ],
    },
    {
      id: "models",
      heading: "Your model provider",
      blocks: [
        {
          type: "p",
          text: "Model calls go to your own provider under your own account: an Anthropic API key on CoderHelm cloud; when you self-host, each team's Anthropic API key or Amazon Bedrock in your AWS account. CoderHelm doesn't pay for or resell model use. A hosted team's key is sealed with AWS KMS under its own team's encryption context, so it opens only for that team, and only its last four characters are ever shown.",
        },
      ],
    },
    {
      id: "access",
      heading: "Access and secrets",
      blocks: [
        {
          type: "cards",
          items: [
            { title: "Encrypted with AWS KMS", text: "Databases and stored files are encrypted at rest with KMS keys, and traffic with TLS 1.2 or newer. Tokens, keys and connection details are sealed with KMS too; data source secrets carry your team in the encryption context, so they cannot be opened for another team." },
            { title: "Signed webhooks", text: "GitHub webhooks are checked with HMAC and SNS messages by signature before anything runs." },
            { title: "Team scoped", text: "Every request is scoped to your team. Roles (owner, admin, billing, member, viewer, reader) and custom roles decide who can see and change what." },
            { title: "Sign in your way", text: "Email and password, Google, GitHub or Microsoft. A team can add its own Okta: an admin sets it up in Settings, and on CoderHelm's cloud each email domain is proved with a DNS record first. Okta signs in only the person who linked that Okta account, never anyone matched by email." },
            { title: "Two-factor sign-in", text: "Each person has one second factor, asked for after a password, Google, GitHub, Microsoft or Okta alike. A team's admins can require it: people without one see only a setup screen until they set it up." },
            { title: "Read only data sources", text: "Database, API and log lookups are read only, enforced at several independent points.", href: "/data-sources/" },
            { title: "Audit log", text: "Admins see who did what: plugin runs, approvals, role and setting changes. Support staff can look at your team only while an admin grants it, for 24 hours, 72 hours or 7 days, read only, and every read is logged." },
          ],
        },
      ],
    },
    {
      id: "self-hosted",
      heading: "Self-hosted and the relay",
      blocks: [
        {
          type: "list",
          items: [
            "Self-hosted, CoderHelm runs in your AWS account and your data stays there. CoderHelm the company has no role in your account and no way to sign in to your install",
            "Fully private, no GitHub, Jira or app traffic goes through CoderHelm",
            "With the relay (a coderhelm.com address, CoderHelm's GitHub App, Jira app, other apps or email through CoderHelm), only what each part needs passes through, checked and signed; events are held only while a forward is retried, at most 24 hours. [What CoderHelm sees](https://docs.coderhelm.com/self-host/hybrid/#trust-model) lists every part",
            "A coderhelm.com address sends no traffic through CoderHelm: visitors go straight to your CloudFront. CoderHelm stores only the name, your CloudFront address and the two DNS record values, and the certificate stays in your AWS account",
          ],
        },
      ],
    },
    {
      id: "build",
      heading: "How CoderHelm is built and run",
      blocks: [
        {
          type: "list",
          items: [
            "CoderHelm cloud runs in AWS in the United States (us-east-1); the website, docs and dashboard sit behind AWS WAF",
            "CoderHelm's AWS account keeps an audit trail of every API call that can't be changed or deleted for a year, with threat detection",
            "Both repositories are public, with CodeQL code scanning, Dependabot security updates and GitHub secret scanning",
            "Every release is signed, and a self-hosted install checks the signature before it updates",
          ],
        },
      ],
    },
    {
      id: "data",
      heading: "Your data, in writing",
      blocks: [
        {
          type: "p",
          text: "The [privacy policy](/privacy/) lists what is stored, every sub-processor, how long each kind of data is kept, the cookies our sites use and how to delete a team. A Data Processing Agreement is available on request.",
        },
        { type: "p", text: "Report a vulnerability to [support@coderhelm.com](mailto:support@coderhelm.com?subject=Security%20report) with \"Security report\" in the subject. How to report one is in the [Acceptable Use Policy](/acceptable-use/#reporting)." },
      ],
    },
  ],
  related: ["security-fixes", "data-sources", "self-host"],
};

const knowledge: Page = {
  slug: "knowledge",
  path: "/knowledge/",
  navLabel: "Knowledge bases",
  title: "Knowledge bases your agents and Chat can search and cite",
  description:
    "Keep pages from Notion, Confluence, Google Drive, Sanity, GitHub, websites and files in sync, import the knowledge base you already have, or connect Amazon Bedrock or any MCP search tool in place. Ask a base on its own page and see which searches used it.",
  h1: "Knowledge",
  lede:
    "A knowledge base holds your specs, runbooks and policies. CoderHelm keeps it in sync with the apps your team writes in, Chat answers from it with a citation on every claim, and the coder follows your runbook instead of guessing.",
  heroFrame: { id: "knowledge", caption: "A knowledge base fed by Notion, Confluence and an S3 import: its status, tiles, a cited answer from this base only, and how each source stands." },
  sections: [
    {
      id: "how",
      heading: "How it works",
      blocks: [
        {
          type: "steps",
          items: [
            { title: "Bring it in", text: "Pick the app, sign in and tick what to bring in. Ticking a page, space or folder includes everything inside it, and what is added there later. Pages start arriving at once." },
            { title: "It stays current", text: "Only what changed is fetched and indexed again, down to the passage. Pages that are deleted, moved out or no longer shared are removed. CoderHelm only ever reads from your apps." },
            { title: "Agents and Chat use it", text: "Attach a base to the whole team or to some agents: the planner, coder, reviewer and plan chat get a tool to search it. Chat reads it for anyone who may, and cites each page with a link to where it lives." },
          ],
        },
      ],
    },
    {
      id: "sources",
      heading: "Where your knowledge comes from",
      blocks: [
        {
          type: "table",
          head: ["Source", "What it brings in", "Changes arrive"],
          rows: [
            ["Notion", "Pages and databases", "Within moments with Notion webhooks, otherwise every hour"],
            ["Confluence", "Spaces or page trees", "Every hour"],
            ["Google Drive", "Folders or files: Docs, Sheets, Slides, PDF, Word, Excel and more", "Every hour"],
            ["Sanity", "Published documents. Sign in with Sanity, or use an API token", "Every 15 minutes signed in, the moment they publish with a token"],
            ["GitHub", "Markdown and text files on the default branch", "On every push"],
            ["Websites", "Public pages or a sitemap", "Every hour"],
            ["Files", "PDF, Word, Markdown, text, CSV, Excel and HTML uploads", "When you upload them"],
          ],
        },
      ],
    },
    {
      id: "bring",
      heading: "Bring the knowledge base you already have",
      blocks: [
        {
          type: "cards",
          items: [
            { title: "Import from Amazon S3", text: "Pick an account, a bucket and folders. When the read only role can't read it yet, one link updates the role for just that bucket. Each sync reads only what changed." },
            { title: "Import a Bedrock knowledge base", text: "Paste its ARN and tick its S3 data sources. CoderHelm reads the documents behind it and indexes them itself. Nothing in Bedrock changes." },
            { title: "Import an export", text: "Upload a `.zip` of a Notion export, a Confluence HTML export or a docs folder. Upload a newer export later and only what changed is read again." },
            { title: "Connect Bedrock in place", text: "Paste a Bedrock knowledge base's ARN and it is searched live in your AWS account, through your own role. No documents, passages or vectors are copied." },
            { title: "Connect any MCP search tool", text: "Pick a search tool your team runs through its MCP server. One test search runs before anything is saved, and each person can search with their own sign in." },
            { title: "Use your knowledge in Bedrock", text: "Let Bedrock agents search your CoderHelm knowledge live through an AgentCore Gateway, or copy it into a Bedrock knowledge base. A self hosted install sets up a new one with one stack." },
          ],
        },
      ],
    },
    {
      id: "base",
      heading: "Health and answer quality",
      blocks: [
        {
          type: "p",
          text: "Each base has one status, Up to date, Syncing or Needs attention, then four tiles: pages searchable, passages, freshness and searches this week. A problems banner shows only when something is wrong, with each fix, and pages already brought in stay searchable.",
        },
        {
          type: "list",
          items: [
            "Connections: how each source connects (the team's sign in, a person's own, a saved token, the GitHub App, your AWS role, public pages or an export), whose it is, whether its token still works, and what happens if that person leaves",
            "Content: every page as a tree by source and folder, filtered by state, by when it was updated and by source, each linking to the original",
            "Left out, never hidden: pages that couldn't be read or were skipped (no text, a file type that isn't read, too large) say why, and can be picked and read again",
            "Sync history: every sync for 90 days, what started it, how long it took and what it added, updated, removed or skipped",
          ],
        },
      ],
    },
    {
      id: "ask",
      heading: "Asking a knowledge base",
      blocks: [
        {
          type: "cards",
          items: [
            { title: "A cited answer from this base only", text: "Ask a question and get an answer from this base's pages, through Chat. The thread is saved in your Chat history, and Continue in Chat picks it up." },
            { title: "Passages only, at no AI cost", text: "See what a search finds instead of an answer: the ranked passages, a score against the best match, whether the last answer cited each, and a link to the original." },
            { title: "Suggested questions", text: "Questions written from the base's own page titles, one click each, so you can check it answers well before your team relies on it." },
          ],
        },
        { type: "shot", shot: "kbBase", caption: "A knowledge base page: one status, four tiles, a problems banner and Ask this knowledge base with Passages only on. Example data." },
      ],
    },
    {
      id: "usage",
      heading: "Searches that used it",
      blocks: [
        {
          type: "p",
          text: "Usage counts the searches this week from Chat, agent runs, MCP and API keys and the page itself, lists the most cited pages and the runs and chats that used it, and shows the questions it had no good answer for, so you know which page to add. Pages no search found in 90 days are candidates to leave out.",
        },
        { type: "shot", shot: "kbUsage", caption: "Usage: searches by where they came from, the most cited pages, where it was used and the questions it couldn't answer. Example data." },
      ],
    },
    {
      id: "limits",
      heading: "Cost and limits",
      blocks: [
        {
          type: "list",
          items: [
            "A source keeps up to 50,000 items by default, and admins choose anything from 1,000 to 100,000 under Sync limits, with what a full first sync costs",
            "One knowledge base holds up to 100,000 synced items across its sources; connected in place, a search tool or Bedrock base has no size limit here",
            "A first sync of more than 2,000 items shows its estimate and waits for an admin to press Start sync",
            "Indexing counts against your team's monthly token limit, and big syncs carry on by themselves until they are done",
            "Nothing is cut silently: a source that covers more than it keeps says so with the real numbers, and admins can raise the limit",
          ],
        },
      ],
    },
    {
      id: "kb-faq",
      heading: "FAQ",
      blocks: [
        {
          type: "faq",
          items: [
            { q: "Who can read what is in a knowledge base?", a: "Each base has a read role (everyone, members or admins), and can be narrowed to some people or roles. Everyone who can read the base can read every page in it, even pages they can't open in the app, and the dialog says so when you add a source." },
            { q: "Does CoderHelm change anything in Notion, Confluence or Drive?", a: "No. It only reads: nothing is changed, created or deleted in the app." },
            { q: "How does the coder use it?", a: "Agents attached to a base get a tool to search it while they plan, write and review, for whoever started the run, so a plan can follow your runbook instead of guessing. A base limited to some people is only searched in runs one of them started." },
            { q: "Can we keep our knowledge in our own AWS account?", a: "Yes. Connect a Bedrock knowledge base in place and nothing is copied, or [self-host](/self-host/) all of CoderHelm. See the [docs](https://docs.coderhelm.com/concepts/knowledge-sources/) for every source." },
          ],
        },
      ],
    },
  ],
  related: ["chat", "skills", "data-sources"],
};

const chat: Page = {
  slug: "chat",
  path: "/chat/",
  navLabel: "Chat",
  title: "Chat that reads your code and cites it",
  description:
    "Ask CoderHelm about your team's repositories and knowledge. Chat opens the code itself, searches it, follows the code graph and cites every claim with the real file path and lines.",
  h1: "Chat",
  lede:
    "Chat answers questions about your team's work from your own sources: your repositories, your knowledge, connected apps, memories, data sources and skills. It does the reading itself and shows exactly where each answer came from.",
  sections: [
    {
      id: "research",
      heading: "How it reads your code",
      blocks: [
        {
          type: "p",
          text: "Chat looks a repository over (its README, its folders, manifests such as `package.json` and agent notes such as `AGENTS.md`), searches the code, reads files by line range and checks the code graph, over as many steps as the question needs. Every read is pinned to one commit. It never asks you to open or paste a file it can read; an answer that does is sent back before you see it.",
        },
        { type: "shot", shot: "chat", caption: "One quiet line says what Chat read; open it to see each step. The answer cites files by number. Example data." },
      ],
    },
    {
      id: "asking",
      heading: "Asking",
      blocks: [
        {
          type: "cards",
          items: [
            { title: "It picks what to read", text: "Every question can use everything you can see. Name a repository in the question and Chat reads that one." },
            { title: "Tickets and what needs you", text: "Chat looks up your Jira tickets, pull requests and runs. Ask what needs your answer, in any words, and it lists run questions, pull requests on your tickets, your Jira mentions and GitHub reviews and failing checks, by urgency, each with a link and what to do." },
            { title: "@ to narrow", text: "Type @ to point a question at one repository or knowledge collection. Nothing is narrowed unless you choose it." },
            { title: "Numbered citations", text: "Hover or tap a number to see the source: the file path and lines with a link to them on GitHub at that commit, or the knowledge page and its date." },
            { title: "No guessing", text: "When nothing in your sources supports an answer, Chat says so instead of making one up." },
            { title: "Private until shared", text: "Your chats are yours. Share one and teammates can read it; only you ask in it." },
            { title: "Metered and capped", text: "Chat's model calls show under their own name on the usage page and count toward your token limits." },
          ],
        },
      ],
    },
    {
      id: "knowledge",
      heading: "Knowledge that stays in sync",
      blocks: [
        {
          type: "p",
          text: "A knowledge base holds pages from the apps your team writes in, next to files you upload. Pick what to bring in once and CoderHelm keeps it current, removes what is deleted and cites each page with a link back to where it lives. Agents can search a base too, so a plan can follow your runbook instead of guessing.",
        },
        {
          type: "table",
          head: ["Source", "What it brings in"],
          rows: [
            ["Notion", "Pages and databases"],
            ["Confluence", "Spaces or page trees"],
            ["Google Drive", "Folders or files: Docs, Sheets, Slides, PDF, Word, Excel and more"],
            ["Sanity", "Published documents. Sign in with Sanity, or use an API token for instant updates"],
            ["GitHub", "Markdown and text files on the default branch"],
            ["Websites", "Public pages or a sitemap"],
            ["Files", "PDF, Word, Markdown, text, CSV, Excel and HTML uploads"],
          ],
        },
        { type: "shot", shot: "knowledge", caption: "A knowledge base: what is searchable, how fresh it is, the one source that needs attention and how to fix it. Example data." },
        { type: "p", text: "CoderHelm only ever reads from these apps: nothing is changed, created or deleted there. Import the knowledge base you already have, connect Bedrock or any MCP search tool in place, and see what each base answers on [its own page](/knowledge/)." },
      ],
    },
  ],
  related: ["knowledge", "pull-requests", "skills"],
};

const selfHost: Page = {
  slug: "self-host",
  path: "/self-host/",
  navLabel: "Self-hosting",
  title: "Self-host CoderHelm in your own AWS account",
  description:
    "Run all of CoderHelm in your own AWS account. You install it from your browser in one stack.",
  h1: "Self-host",
  lede:
    "Your code, runs and logs stay in your AWS account, and with Amazon Bedrock your model calls do too. You install it from your browser, and it checks itself after that.",
  heroCta: { label: "Open the install guide", href: SITE.installUrl },
  sections: [
    {
      id: "guide",
      heading: "Installed from your browser",
      blocks: [
        {
          type: "steps",
          items: [
            { title: "AWS", text: "Enter your email and pick a region. One click opens AWS on a quick create page with every value filled in. CoderHelm deploys inside your account as one CloudFormation stack in about 20 minutes, with live progress in the guide." },
            { title: "GitHub and models", text: "Create your own GitHub App in one click; its keys go straight to your install. Your install then checks that Claude answers, on Amazon Bedrock or with an Anthropic API key, and opens the right page if access is missing." },
            { title: "Domain and the rest", text: "Keep the AWS address or add your own domain at any DNS provider, Route 53 included: you add two DNS records and the guide checks them live. Then pick from the optional setup list." },
          ],
        },
        {
          type: "actions",
          items: [
            { label: "Open the install guide", href: SITE.installUrl },
            { label: "Read the self-hosting docs", href: "https://docs.coderhelm.com/self-host/" },
          ],
        },
        {
          type: "p",
          text: "The guide talks to AWS, GitHub and your own install. If you accept analytics cookies, it also counts page views with Google Analytics. Nothing you type and nothing about your install is sent to CoderHelm or Google.",
        },
        {
          type: "p",
          text: "Releases are published on [GitHub](https://github.com/CoderHelm/coderhelm-platform/releases).",
        },
      ],
    },
    {
      id: "moving",
      heading: "Moving from CoderHelm cloud?",
      blocks: [
        {
          type: "p",
          text: "We'll help you plan the move and bring your settings and data over to your own AWS account. Tell us about your team and a person from CoderHelm will work through it with you.",
        },
        {
          type: "actions",
          items: [{ label: "Talk to us about moving", href: SITE.moveUrl }],
        },
      ],
    },
    {
      id: "after",
      heading: "Health checks",
      blocks: [
        {
          type: "p",
          text: "The same install checks run in three places: the install guide, the `doctor` command on your machine and the Setup page in the dashboard. Each failing check says what is wrong, why it matters and how to fix it.",
        },
        { type: "shot", shot: "setup", caption: "Install checks on a self hosted install: what passed, and one that needs a fix with how to fix it. Example data." },
      ],
    },
    {
      id: "running",
      heading: "Running it",
      blocks: [
        {
          type: "cards",
          items: [
            { title: "Updates from the app", text: "One press of Update in Settings installs the newest release, or let it install in your maintenance window. Choose Stable, or Beta for nightly builds. An update that would replace data asks you to confirm first. Admins get an email only when they need to act or something went wrong, plus an optional weekly what's new." },
            { title: "Never waiting on an AWS admin", text: "Updates install without an AWS admin. When a release can do more with extra permissions, that is a separate, optional item with one link for an AWS admin, and the update never waits for it." },
            { title: "Hybrid or fully private", text: "One choice for the whole install: CoderHelm's apps (easiest, the default), with events through CoderHelm's relay, or fully private. With CoderHelm's apps, Jira, Notion, Confluence, Google Drive, Figma and every app CoderHelm adds later work with no setup. A tool with its own app set up always uses it, and GitHub sign in has its own choice." },            { title: "Your models", text: "Amazon Bedrock in your account, with no API key anywhere, or each team's own Anthropic API key." },
            { title: "Serverless on AWS", text: "Lambda, API Gateway, SQS, DynamoDB, S3, CloudFront, Cognito and SES. No servers to patch, and no Rust or Docker needed to install." },
            { title: "Prefer a terminal?", text: "The installer asks a few questions, deploys the release and creates your GitHub App: `npx -y github:CoderHelm/coderhelm-platform init`, then `deploy`." },
          ],
        },
      ],
    },
    {
      id: "license",
      heading: "License",
      blocks: [
        {
          type: "list",
          items: [
            "CoderHelm is licensed under FSL-1.1-ALv2, the Functional Source License with Apache 2.0 as the future license",
            "You can run it, change it and self-host it for your own company",
            "You can't offer it, or something built from it, as a competing hosted product",
            "Each release becomes Apache 2.0 two years after it ships",
          ],
        },
        { type: "p", text: "The full terms are in the [license](https://github.com/CoderHelm/coderhelm/blob/main/LICENSE.md)." },
      ],
    },
  ],
  related: ["security", "chat", "pull-requests"],
};

const navigatorPage: Page = {
  slug: "navigator",
  path: "/navigator/",
  navLabel: "Sprint planning",
  title: "Navigator: your sprint in order, and what is stuck",
  description:
    "CoderHelm reads your Jira sprint, pull requests and deploys. It shows where each ticket is, what is stuck and why.",
  h1: "Your sprint in order, and what is stuck",
  lede:
    "CoderHelm reads your Jira sprint, pull requests and deploys. It shows where each ticket is, what has stopped and what to do next.",
  heroCta: { label: "Read the Navigator docs", href: `${SITE.docsUrl}/getting-started/navigator/` },
  sections: [
    {
      id: "overview",
      heading: "The sprint, on one page",
      blocks: [
        { type: "shot", shot: "homeNavigatorMine", caption: "Navigator for an example team, opened on Mine: the sprint switcher, the forecast and a stuck pull request with the fact behind it." },
        {
          type: "list",
          items: [
            "It opens on Mine: tickets assigned to you, tickets you gave to CoderHelm, tickets with your pull request, and what waits on your review. Everyone is one click away for that visit.",
            "A switcher lists your active sprints by their full names, marks your team's own and takes you back to it in one click.",
            "A forecast says how much of the sprint is likely to be done by its end date, from how many tickets were finished after the same point in your last sprints. On Mine it is your own history, so someone who finishes late in a sprint is forecast that way, and a chart shows this sprint day by day beside how your past sprints went on from today.",
            "The board shows each ticket by stage: to plan, ready, building, in review, merged and deployed. Until a ticket starts, it says whether it is ready for work, needs a plan, needs a decision or is too big, and why, by your team's own ready rules.",
            "Give the sprint to CoderHelm gives it your tickets in Navigator's order, the ones it recommends ticked, each with why, and runs them one after the other, or two at a time.",
            "It follows your Jira sprint or kanban board. A kanban board shows throughput and how old the work in progress is instead of a forecast.",
          ],
        },
      ],
    },
    {
      id: "stuck",
      heading: "What is stuck, with the fact behind it",
      blocks: [
        {
          type: "p",
          text: "Navigator lists work that has stopped moving and says why in one sentence, such as how long a pull request has waited for a review since it was opened. Each item has the next step as a button: retry a run, answer a question, ask a named reviewer or plan a ticket. Finished work is never listed: a merged pull request, a ticket that is Done in Jira or a run that ended normally.",
        },
        {
          type: "list",
          items: [
            "A run that stalled, failed or has waited for an answer.",
            "A pull request that waits for a review nobody was asked for, has red checks, is approved but not merged, or left the merge queue.",
            "A chain at risk: a ticket that starts after tickets that are not merged, at a pace that will not finish in the sprint.",
            "Work blocked by other stuck work.",
          ],
        },
        { type: "shot", shot: "homeNavigator", caption: "The forecast for an example team, the decisions waiting on a person with the next step on each, and what to start next." },
      ],
    },
    {
      id: "order",
      heading: "The order of work",
      blocks: [
        {
          type: "p",
          text: "A rule says one ticket waits for another. The rule holds the work until it is met and says why, and a rule that would close a loop is refused with the loop named.",
        },
        {
          type: "table",
          head: ["Rule", "What it holds"],
          rows: [
            ["Start after a ticket merges, is on staging or is in production", "The ticket's run does not start until then, and starts by itself when the rule is met."],
            ["Deploy after a ticket is on staging or in production", "CoderHelm holds the ticket's pull request and merges it by itself once the rule is met."],
            ["After the sprint is out", "The ticket waits until all sprint work is deployed."],
            ["Run alongside", "Both can start now. Navigator checks they do not touch the same files."],
          ],
        },
        {
          type: "p",
          text: "Rules come from a person on the page, in Chat or through an AI tool, from a Jira Blocks link, from the waits a plan or a run already had, and from CoderHelm's suggestions, which hold only after a person accepts them. A start rule is written to Jira as a Blocks link when your Jira account is linked.",
        },
        { type: "shot", shot: "homeNavigatorOrder", caption: "The order of work for an example team: the tickets as waves, what can start now and what starts after what." },
        {
          type: "p",
          text: "To give a ticket to CoderHelm after another one, say so when you give it: CoderHelm asks whether to start now or after another ticket merges, is on staging or is in production. It saves the rule and gives the ticket in one step, waits, and starts by itself. Until then the ticket says what it waits for, with Start now, Change and Cancel.",
        },
        { type: "shot", shot: "homeNavigatorGive", caption: "Giving a ticket to CoderHelm for an example team, to start after another ticket merges, as CoderHelm suggests." },
        {
          type: "p",
          text: "Open a ticket and it shows what the ticket says: its description, acceptance criteria, newest comments, linked tickets, pull requests and runs. How CoderHelm would do it waits behind one button, because it uses tokens: a summary, the steps, the files it expects to change (only ones its code map shows), the tests, the risks and questions for you. It is saved with when it was made, says when the ticket changed since, and the run's plan starts from it when you give the ticket to CoderHelm.",
        },
      ],
    },
    {
      id: "suggestions",
      heading: "Suggestions that show their evidence",
      blocks: [
        {
          type: "p",
          text: "CoderHelm reads the plans and the changed files of your tickets and suggests, for example, giving a ticket to CoderHelm because the same files changed cleanly in earlier runs, starting one ticket after another merges because one reads what the other adds, running two alongside because they share no files, or asking a reviewer. Every suggestion shows the files and what they do. Not now dismisses it.",
        },
      ],
    },
    {
      id: "where",
      heading: "In Chat and in AI tools",
      blocks: [
        {
          type: "p",
          text: "Ask Chat what is stuck or what starts after a ticket. Chat only reads Navigator and never changes the order. From Claude and other AI tools, the [MCP server](https://docs.coderhelm.com/mcp) has Navigator tools that act as the person who connected the app: the overview, one ticket, what is stuck, suggestions, adding and removing a rule, and accepting or dismissing a suggestion. ticket_details reads a ticket in full, and ticket_approach says how CoderHelm would do it, made only when called. On a phone, the items to decide come first.",
        },
      ],
    },
    {
      id: "navigator-faq",
      heading: "FAQ",
      blocks: [
        {
          type: "faq",
          items: [
            { q: "Whose tickets does it show?", a: "The active sprint that holds your team's own work. On a Jira project shared with other teams, other teams' sprints and the next sprint's planning are left out, and a line says how many tickets that is." },
            { q: "How does it know what is deployed?", a: "A change is deployed when the newest successful deploy of that repository and environment contains its merge commit. CoderHelm learns of deploys from GitHub deployment status events and from deploy workflow runs that name staging or production. A repository that reports no deploy reads as deploy state unknown, never as not deployed." },
            { q: "Who can change the order?", a: "Everyone on the team can read Navigator. Members can change the order of work and act on suggestions." },
          ],
        },
        {
          type: "actions",
          items: [
            { label: "Read the Navigator docs", href: `${SITE.docsUrl}/getting-started/navigator/` },
            { label: "Back to the home page", href: "/" },
          ],
        },
      ],
    },
  ],
  related: ["open-pull-requests", "chat", "pull-requests"],
};

const voyagesPage: Page = {
  slug: "voyages",
  path: "/voyages/",
  navLabel: "Large projects",
  title: "Voyages: projects too big for one run",
  description:
    "Plan and run a project too big for one ticket. CoderHelm drafts the steps from your code and runs them in order.",
  h1: "Projects too big for one run",
  lede:
    "Start a large project from an idea, a spec or a Jira epic. CoderHelm drafts the steps from your code, runs them in order and says when it is likely done.",
  heroCta: { label: "Read the Voyages docs", href: `${SITE.docsUrl}/getting-started/voyages/` },
  sections: [
    {
      id: "start",
      heading: "Start from an idea, a spec or a Jira epic",
      blocks: [
        { type: "shot", shot: "homeVoyagesEmpty", caption: "Voyages for an example team with no voyage yet: Describe an idea, Upload a spec or Start from a Jira epic, how a voyage works in three steps, and three templates." },
        {
          type: "list",
          items: [
            "An idea: a sentence, rough notes or what was said on a call. CoderHelm reads your code and app map first and says what it found, then asks at most four questions at a time, each with answers to pick and Leave it open. Draft the breakdown is there as soon as there is enough.",
            "A spec or files: Markdown, text, Word, PDF, images and CSV, read together. When two sources disagree, CoderHelm asks with both quotes and never picks one for you.",
            "A Jira epic or tickets, or a GitHub issue list: linked, not copied, and their links become the order. A plan that grew past one pull request can become a voyage too, with Turn into a voyage.",
            "A template, such as New endpoint plus UI, Move a page to the new design or Upgrade a dependency across repos, opens New voyage already shaped: its milestones in order with each one's end check, the checks every item carries and where a person says yes. Start without it drops the template.",
            "If the idea is one run's worth of work, CoderHelm says so and offers Just run it instead.",
          ],
        },
      ],
    },
    {
      id: "breakdown",
      heading: "Milestones and items you review first",
      blocks: [
        {
          type: "p",
          text: "The draft is milestones, each ending with a check, and items, each about one pull request or one piece of work for a person. Every item says what done means and where that came from in your sources, the files it touches, what it leaves out, its size, what it waits on and where it runs.",
        },
        { type: "shot", shot: "homeVoyageBreakdown", caption: "Reviewing the breakdown of an example voyage: the milestones, one item open with what done means and the files it touches, and the size and open questions beside it." },
        {
          type: "p",
          text: "Edit anything: split, merge, move, change the order, or select items and Ask CoderHelm to change it. Order shows the work as a graph of what starts after what, and Spec coverage shows each requirement with the items that cover it, so nothing in the spec is quietly left out. Nothing is made in Jira or GitHub, and nothing runs, until you press Create, don’t start or Create and start.",
        },
        {
          type: "table",
          head: ["Tickets in", "What is made"],
          rows: [
            ["CoderHelm only", "Nothing outside CoderHelm."],
            ["Jira", "An epic and a ticket for each item, with Blocks links for the order."],
            ["GitHub Issues", "A parent issue with a sub issue for each item, and blocked by for the order."],
            ["Both", "Jira for planning and a GitHub issue for the engineering, each linked to the other."],
          ],
        },
        {
          type: "p",
          text: "Each voyage chooses, each item can differ, and you can switch later without deleting anything. Before you create, a dry run checks your Jira and GitHub rights and the fields Jira asks for.",
        },
      ],
    },
    {
      id: "runs",
      heading: "The order, the runs and the forecast",
      blocks: [
        {
          type: "p",
          text: "An item starts after another merges, is on staging or is in production: the same rules Navigator uses, written to Jira as Blocks links or to GitHub as blocked by. Ready items start in priority order, the longest chain first, and two items that change the same file never run at once. Each milestone ends with a check, such as an end to end suite on the preview or a person's look.",
        },
        { type: "shot", shot: "homeVoyage", caption: "A voyage for an example team: likely done Tuesday 22 December, a question and a stuck item waiting on a person, the Jira card synced with the epic, and what the cloud, a laptop and a person are working on now." },
        {
          type: "list",
          items: [
            "Each item runs in CoderHelm's cloud, on its assignee's own machine through their own Claude plan, or with a person by hand while the voyage tracks it. The Lanes show what each place runs now and next.",
            "A likely date and an 8 in 10 date, never one date, with what moved them and the item most likely to slip.",
            "Needs you lists what waits on a person, each with its next step: a question, a plan to approve, a stuck item or a failed milestone check. Since yesterday says what changed.",
            "A stuck item opens a replan that shows the cost first, then the ways on: a fix from the evidence, split it, a different approach, give it to a person, or drop it.",
            "Pause stops new items from starting, and a token budget stops new work when it is reached.",
          ],
        },
      ],
    },
    {
      id: "people",
      heading: "Give items to people",
      blocks: [
        {
          type: "p",
          text: "Whoever runs the voyage, such as a project manager or a lead, gives items to teammates with Assign…, Give the milestone to someone or Give to someone, and chooses how each gets done: CoderHelm on their machine, CoderHelm in the cloud, or them by hand. The list shows each teammate's machine and whether it is online, whether they linked GitHub, and how many open items they already answer for.",
        },
        { type: "shot", shot: "homeVoyageGive", caption: "Giving two items of an example voyage to a teammate: who has a machine online, how many items each already has, how the items get done, and Send Ana the request." },
        {
          type: "p",
          text: "Giving someone else an item is a request. They get one email for everything you gave them and a row on For you, and they Accept, or Decline with a reason that comes back to you, such as Too much on now or Not my area. Nothing someone else gave runs on their machine before their yes, and an item changed after it asks again. Giving an item to yourself needs no answer.",
        },
        { type: "shot", shot: "homeVoyagePeople", caption: "The People tab of an example voyage: a teammate who hasn't answered yet with Run 2.3 in the cloud, a teammate who declined with the reason, and each person's items." },
        {
          type: "p",
          text: "The People tab shows who answers for what, and lists what needs you first: an item someone declined, with Give it to someone else, and a request with no answer after a working day, with a button to run it in the cloud. Nothing moves to someone else by itself.",
        },
      ],
    },
    {
      id: "jira",
      heading: "Synced with a Jira epic, both ways",
      blocks: [
        {
          type: "p",
          text: "A voyage can be synced with one Jira epic, so a team that plans in Jira keeps one list. Under the voyage's Settings, type the epic's key and press Sync with the epic; a voyage made with Create is synced with the epic Create made.",
        },
        {
          type: "list",
          items: [
            "The epic's issues become the items, in the epic's rank order, with its Blocks links as the order, each issue's assignee and its story points as the size.",
            "Jira keeps what people write and arrange: summaries, descriptions, assignees, rank, estimates and which issues are in the epic. CoderHelm keeps run state and its own order rules.",
            "CoderHelm moves each issue as its run goes: in progress when it starts, in review when the pull request opens (if your workflow has a review status), and done when it merges.",
            "An issue added to the epic is proposed, so nothing new runs before someone says yes, and a change to a running item is never made under it: the run goes on and the voyage asks you.",
            "When both sides changed the same thing, the voyage's Jira card shows the clash with both values, and Keep Jira's or Keep CoderHelm's applies your choice. Sync now reads the epic again.",
          ],
        },
      ],
    },
    {
      id: "where",
      heading: "In For you, Chat and AI tools",
      blocks: [
        {
          type: "p",
          text: "What waits on you in a voyage, such as an item someone gave you, a question or a plan to approve, is also a row on For you. Ask Chat where a voyage stands, what is stuck or why the forecast moved; Chat only reads voyages and never changes one. From Claude and other AI tools, the [MCP server](https://docs.coderhelm.com/mcp) has voyage tools to list voyages, ask where one stands, start one from an idea or a spec, answer its questions, edit its breakdown and give items to people, create its tickets, approve plans, pause, resume and replan. voyage_accept answers only the items given to you.",
        },
      ],
    },
    {
      id: "voyages-faq",
      heading: "FAQ",
      blocks: [
        {
          type: "faq",
          items: [
            { q: "How is a voyage different from Navigator?", a: "Navigator is the view of your sprint. A voyage holds one outcome that crosses sprints, such as a feature across two repositories. When a voyage's items are Jira tickets, they show in Navigator like any other ticket." },
            { q: "Do I need Jira?", a: "No. A voyage's tickets can live in Jira, GitHub Issues, both or neither, and you can switch later without deleting anything." },
            { q: "Who can do what?", a: "Anyone who can create and run plans can start a voyage. Starting each item by itself when its order is met needs the Auto-run voyages permission, which admins and owners have. Only the person an item was given to can accept or decline it." },
          ],
        },
        {
          type: "actions",
          items: [
            { label: "Read the Voyages docs", href: `${SITE.docsUrl}/getting-started/voyages/` },
            { label: "Back to the home page", href: "/" },
          ],
        },
      ],
    },
  ],
  related: ["navigator", "run-on-your-machine", "pull-requests"],
};

const openPullRequests: Page = {
  slug: "open-pull-requests",
  path: "/open-pull-requests/",
  navLabel: "Pull requests",
  title: "Every open pull request, and whose turn it is",
  description:
    "See what can merge, what is stuck and who has to act, across every open pull request in your repos.",
  h1: "Every open pull request, and whose turn it is",
  lede:
    "Every open pull request in your repos, from people, bots and CoderHelm. Each one says what it needs next and from whom.",
  heroCta: { label: "Read the pull requests docs", href: `${SITE.docsUrl}/getting-started/pull-requests/` },
  sections: [
    {
      id: "list",
      heading: "One list, grouped by whose turn it is",
      blocks: [
        { type: "shot", shot: "homePrs", caption: "The Pull requests list for an example team, grouped by whose turn it is, with one pull request open beside the list." },
        {
          type: "list",
          items: [
            "Your turn, CoderHelm working, a person, machines and done, always in that order, with the counts for the whole scope.",
            "Each pull request has one state and one sentence that names what blocks it, who acts next and the rule behind it, such as a repository rule, CODEOWNERS or a required check.",
            "Pick one repository or all of them. The choice is in the address, so a link opens on the same scope and filters.",
            "Open one to see its path to merge, where its time went and its timeline. Saved views and keyboard shortcuts keep the list quick.",
          ],
        },
      ],
    },
    {
      id: "aging",
      heading: "What can be merged, and what is stuck",
      blocks: [
        {
          type: "p",
          text: "The overview starts with one sentence: how many pull requests can be merged right now and how many are stuck. Below it, every open pull request is in one group, the biggest lever first: ready to merge, an answer CoderHelm needs, then has conflicts, checks failing, changes asked for and waiting for a review, the biggest of these first, then what is moving on its own and drafts. Each group says why, names its pull requests with who has to act and how long they have waited, and what to do. Ready to merge always says who approved it, or that nobody did. The groups add up to every open pull request, and each one opens the list at exactly those.",
        },
        { type: "shot", shot: "homePrsAging", caption: "How long the open pull requests of an example team have been open: one row per group, one mark each in its group's shape, and how long most take to merge here." },
      ],
    },
    {
      id: "review-ci",
      heading: "CoderHelm's review, CI and the path to merge",
      blocks: [
        {
          type: "p",
          text: "A pull request shows whether it is approved, whether CoderHelm's review has run, and what its required checks are doing. When a check fails and CoderHelm is working on it, the row says so with the round it is on. An open pull request has a Path to merge that lists what still stands between it and a merge, and a wait ledger of where its time went.",
        },
        { type: "shot", shot: "homePrsOverview", caption: "The overview for an example team: what can be merged right now and what is stuck, then each group with its pull requests, who has to act and how long they have waited." },
      ],
    },
    {
      id: "stale",
      heading: "Forgotten work, and what changed",
      blocks: [
        {
          type: "p",
          text: "A pull request nobody has worked on for a month is forgotten: they are folded into one line with a way to look through them, or to close old ones together with the [stale pull requests](/stale-pull-requests/) clean-up. Bot pushes, labels and CI don't count as work, so a pull request only bots touch can't look fresh. Above the trends sits one number: pull requests merged and kept a week, not reverted or fixed within 21 days, averaged over the last 4 settled weeks and compared with the 4 weeks before them, with how much of it CoderHelm wrote. Then Insights: what changed in how pull requests move over the last 30 days, the reason behind it and what would help, such as a repository whose wait for a first review grew from 2 hours to 18 when a regular first reviewer stepped back, each with the pull requests behind it. Insights stay quiet when nothing stands out. Each leads with its figure against the one before and a small chart of the last 8 weeks. The merge rate, merge speed and open count follow under Trends. A team can turn on a weekly summary and private nudges to whoever holds the turn.",
        },
        { type: "shot", shot: "homePrsKept", caption: "Merged and kept for an example team: the number a week, CoderHelm's share, each week stacked, and what was reverted or fixed." },
        {
          type: "actions",
          items: [
            { label: "Read the pull requests docs", href: `${SITE.docsUrl}/getting-started/pull-requests-overview/` },
            { label: "Back to the home page", href: "/" },
          ],
        },
      ],
    },
  ],
  related: ["navigator", "reviewer", "stale-pull-requests"],
};

const rewards: Page = {
  slug: "rewards",
  path: "/rewards/",
  navLabel: "How it learns",
  title: "Rewards: more budget for what delivers",
  description:
    "CoderHelm scores its own work by what happened next, such as a merge that stayed, a revert or CI, and gives more budget to the ways of working whose work is kept more for the tokens they use.",
  h1: "Rewards: more budget for what delivers",
  lede:
    "Every agent can do its work in more than one way. CoderHelm keeps score of how much of each way's work is kept and the tokens it uses, counting only what people, CI and time did, and gives more budget to the ways that deliver.",
  heroCta: { label: "Read the earned budget docs", href: `${SITE.docsUrl}/concepts/earned-budget/` },
  sections: [
    {
      id: "counts",
      heading: "It learns from what happened",
      blocks: [
        {
          type: "p",
          text: "A change that merged and was still in place after 14 days earns credit. A revert, an incident or a pull request a person closed as wrong loses it. For the reviewer, a finding a person acted on earns, and one they dismissed loses. For the planner, tasks people approved and plan pull requests that merged and stayed merged earn. Only what people, CI and time did counts.",
        },
        {
          type: "list",
          items: [
            "What CoderHelm's own agents say about their own work does not count.",
            "Its coding agent fixing what its own reviewer asked, on its own pull request, scores zero.",
            "A run that stopped to ask a person is never scored for or against its way of working.",
            "A merge is provisional when it lands and settled after 14 days, and the board shows both.",
          ],
        },
      ],
    },
    {
      id: "compete",
      heading: "Ways of working compete for budget",
      blocks: [
        {
          type: "p",
          text: "Every agent has more than one way of working: the coding agent, the reviewer, the planner, plan chat, follow up work, alert and log fixes, and security fixes. A way might be a coding agent that makes the smallest change, a planner that names every file or a reviewer that leads with evidence. They are compared on how much of their work was kept and the tokens it took, so a cheap correct answer beats an expensive one.",
        },
        {
          type: "p",
          text: "Each unit of work gets its base budget times a factor between half and twice, read from how likely a way is to beat the others. The factor can never lift a budget past your token limits, your daily limit or the daily ceiling of the feature the work runs under. A way that is clearly worse than the best is retired, every retirement is logged with its evidence, and an admin can bring it back or pin another. Where your team allows a lighter and a stronger model, which one runs is one of the ways too.",
        },
      ],
    },
    {
      id: "honest",
      heading: "Told its budget honestly",
      blocks: [
        {
          type: "p",
          text: "The budget is the run's real limit. Before every step the agent is shown what it has used and what is left, in tokens and in dollars. At nine tenths it is told to finish the step in hand and say what is done and what is left. At the limit the run stops and hands back: what is done stays on its branch and pull request, and the hand back says what is left. That counts as a hand back and never as a failure of its way of working. The agent may also stop and ask a person at no cost.",
        },
      ],
    },
    {
      id: "check",
      heading: "A second opinion on the credit",
      blocks: [
        {
          type: "p",
          text: "A random tenth of credited results is read again by a separate Claude model in a clean context. It is never the model that did the work, and it sees only the change, the finding and what people and CI did. CI and people's later actions outrank it. In a week when an outcome goes against a credit, admins get a sample by email. If the credit and the outcomes drift apart beyond the tolerance, every budget returns to its base and admins get one email. The hold lifts when the two agree again, or sooner when an admin lifts it from the board.",
        },
      ],
    },
    {
      id: "attempts",
      heading: "Two cheaper attempts on risky tickets",
      blocks: [
        {
          type: "p",
          text: "For a kind of work where the record shows that two attempts on the lighter model still beat one on the stronger model, CoderHelm tries a risky ticket twice, each attempt with half of the earned budget and a different way of working. Both open draft pull requests. CI and people pick the winner: a person's choice first, then CI, and only when CI cannot tell them apart a separate Claude model reads the two changes. The other pull request is closed with one short line. It stays off until the record supports it, and an admin can turn it off from the board.",
        },
      ],
    },
    {
      id: "learning",
      heading: "Is it getting better?",
      blocks: [
        { type: "shot", shot: "homeLearning", caption: "The Learning overview for an example team: the share of its work the team kept against the period before, and a card per agent with a verdict." },
        {
          type: "p",
          text: "Open Learning. The headline says what share of CoderHelm's work your team kept in the period (a review comment acted on, a pull request merged and still in place) against the period before. Each agent gets a card with Better, Worse, No clear change or Too early to say, said only with enough outcomes on both sides. A weekly chart, by agent or by repository, marks the weeks CoderHelm changed how it works. Below it: what it learned from your team with links to the pull requests that taught it, what each agent is trying, with the model named, how much of the work was kept and the tokens it used against the standard way, and when a verdict is likely, and what the work cost. The period goes back as far as outcomes are kept.",
        },
      ],
    },
    {
      id: "board",
      heading: "The strategy board",
      blocks: [
        { type: "shot", shot: "homeStrategies", caption: "The Strategies and earned budget board for an example team: each strategy with its budget, the model it runs on, how much of its work was kept and the tokens a result used." },
        {
          type: "p",
          text: "Open Learning, then Details and settings, then Strategies and budgets. Every agent's strategies are listed with their budget factor, the model they run on, how much of their work was kept, the tokens a result used, settled and provisional results and a sentence on why they moved. Admins can retire or bring back a strategy, set the independent check's daily budget in tokens or turn it off, turn the two attempts off, and turn on second readings, which compare the reviewer's experiments on the same pull requests within a daily token cap. The same page shows the check's results.",
        },
        {
          type: "actions",
          items: [
            { label: "Read the earned budget docs", href: `${SITE.docsUrl}/concepts/earned-budget/` },
            { label: "Run limits", href: `${SITE.docsUrl}/concepts/token-limits/` },
          ],
        },
      ],
    },
  ],
  related: ["skills", "reviewer", "pull-requests"],
};

const tokenLimits: Page = {
  slug: "token-limits",
  path: "/token-limits/",
  navLabel: "Spending limits",
  title: "Token limits: you decide what CoderHelm spends",
  description:
    "Daily limits in dollars for each kind of automatic work, limits on a single run, monthly token limits for the team, and spend by feature and model with the prices behind it.",
  h1: "You decide what it spends",
  lede:
    "Each kind of automatic work has its own daily limit, a single run can only go so far, and one page shows where the spend went and how it was worked out.",
  heroCta: { label: "Read the token limits docs", href: `${SITE.docsUrl}/concepts/token-limits/` },
  sections: [
    {
      id: "daily",
      heading: "A daily limit for each feature",
      blocks: [
        {
          type: "p",
          text: "Reviews, ticket runs, the app map, alerts and the rest of the automatic work each have a limit in dollars a day, and the whole team can have one on all of it together. An admin sets them in one place, next to what each spent today. Until then a feature's limit is four times its usual day, and never under $25.",
        },
        {
          type: "list",
          items: [
            "Every automatic model call checks the daily limits first. At a limit the work pauses until midnight UTC, goes on by itself, and says why and until when.",
            "An admin can resume a feature for one more day's limit, change the limit, or turn a feature's automatic work off.",
            "Chat and questions to a team agent are never paused by a daily limit.",
            "The app map rebuilds once after merges settle, not on every push, and shows what a rebuild costs.",
          ],
        },
        { type: "shot", shot: "homeTokenLimits", caption: "Today for an example team: the app map is paused at its daily limit and ticket runs have a limit the team set." },
      ],
    },
    {
      id: "runs",
      heading: "Limits on one run, and on the month",
      blocks: [
        {
          type: "list",
          items: [
            "A run may use 4 million tokens across all its rounds, and 2 million in one day. Then it stops and waits for a person to press Retry.",
            "A run that keeps finding the same problems on the same commit stops and goes to a person.",
            "Monthly limits are optional, one each for new tokens, cache reads and cache writes. Admins are emailed as one fills up, and at the limit new model calls stop until the next month or until an admin raises it.",
          ],
        },
      ],
    },
    {
      id: "spend",
      heading: "See what it spent, and at what price",
      blocks: [
        {
          type: "p",
          text: "Admins can look at today, the last 7 days, this month or an earlier one. Spend is split by feature and by model, and the runs and pull requests that spent most are listed by name. The dollars are an estimate from Anthropic's published prices, and the page shows the tokens, the price and the cost for each model.",
        },
        { type: "shot", shot: "homeTokenPrices", caption: "Each model's tokens for an example team, its price per million and its cost, down to the total." },
        {
          type: "actions",
          items: [
            { label: "Read the token limits docs", href: `${SITE.docsUrl}/concepts/token-limits/` },
            { label: "More about rewards", href: "/rewards/" },
          ],
        },
      ],
    },
  ],
  related: ["rewards", "reviewer", "pull-requests"],
};

// Pricing. Public now as "coming soon"; at billing's go-live (./flags.ts) the
// coming-soon words go and the page says what you can buy. The prices are the
// planned ones, before tax.

/** The coming-soon note, shown until paid plans start. */
export const PRICING_SOON_NOTE = "Paid plans are coming soon. Everything is free while we finish them.";

/** An answer that holds once paid plans start, said so until then. */
function whenPaid(answer: string): string {
  return `When paid plans start: ${answer.charAt(0).toLowerCase()}${answer.slice(1)}`;
}

/** `now` once paid plans have started, `soon` until then. */
function priced(now: string, soon: string): string {
  return PRICING_LIVE ? now : soon;
}
export type Plan = {
  id: "free" | "team" | "self-hosted";
  name: string;
  // The price as shown: monthly, and for Team the annual alternative.
  price: string;
  priceNote: string;
  // The period beside the figure, such as "/ month".
  per?: string;
  annualPrice?: string;
  annualNote?: string;
  tagline: string;
  // A small label beside the name ("Coming soon").
  badge?: string;
  features: string[];
  cta: { label: string; href: string };
  highlight?: boolean;
};

export const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    price: "$0",
    priceNote: "No card needed",
    tagline: "Try it on a real project",
    features: [
      "2 active repositories",
      "25 runs and 100 pull request reviews a month",
      "Every feature, for everyone on the team",
      "Your own Anthropic API key",
    ],
    cta: { label: "Start free", href: SITE.appUrl },
  },
  {
    id: "team",
    name: "Team",
    price: "$99",
    per: "/ month",
    priceNote: "Plus tax where it applies",
    annualPrice: "$79",
    annualNote: "Billed $948 yearly, plus tax where it applies",
    tagline: "For teams that use it every day",
    badge: PRICING_LIVE ? undefined : "Coming soon",
    features: [
      "Unlimited repositories, runs and reviews",
      "Any number of people, one price",
      "Priority support",
      "The relay included for your self-hosted installs",
    ],
    cta: { label: priced("Start free, upgrade any time", "Start free"), href: SITE.appUrl },
    highlight: true,
  },
  {
    id: "self-hosted",
    name: "Self-hosted",
    price: "Free",
    priceNote: "Never billed by us",
    tagline: "Run it in your own AWS account",
    features: [
      "No limits and no license key",
      "Every feature",
      "Your Anthropic API key, or Amazon Bedrock in your account",
      "Nothing that switches off",
    ],
    cta: { label: "Install guide", href: SITE.installUrl },
  },
];

export const PRICING_SUMMARY = priced(
  "",
  "Paid plans are coming soon; everything is free while we finish them. The planned prices: ",
) +
  "CoderHelm charges one price per team, not per person. Free: every feature, 2 repositories, 25 runs and 100 pull request reviews a month. Team: $99 a month, or $948 a year ($79 a month), plus tax where it applies: unlimited repositories, runs and reviews, and priority support. You bring your own model key on every plan (an Anthropic API key, or Amazon Bedrock when self-hosted), so your model usage is billed by your provider, not marked up by us.";

export const RELAY_SUMMARY = priced(
  "",
  "The relay's price is coming soon with the paid plans; until then it's free. ",
) +
  "Self-hosted is free. Run CoderHelm in your own AWS account with no limits and no license key. If your install uses CoderHelm's hosted address, GitHub App, Jira app or email (the relay), that's $19 a month per install, with the first month free and included for teams on Team. If the relay isn't paid, only the relay stops; your install keeps working, and each part can be switched to your own.";

export const WHY_ONE_PRICE =
  "CoderHelm is shared by the whole team: its memories, rules, tickets, pull requests and alerts belong to the team, not a seat. A flat price means nobody hesitates to invite a teammate.";

const pricing: Page = {
  slug: "pricing",
  path: "/pricing/",
  navLabel: "Pricing",
  title: "Pricing: one price per team",
  description: priced(
    "CoderHelm is free to start: every feature, 2 repositories, 25 runs and 100 reviews a month. Team is $99 a month per team, plus tax where it applies. Self-hosted is free. You bring your own model key.",
    "CoderHelm's paid plans are coming soon: one price per team, $99 a month for Team. Everything is free while we finish them, and self-hosted is always free. You bring your own model key.",
  ),
  h1: "One price per team",
  lede: "Bring your own model key. Pay for CoderHelm, not for seats.",
  heroNote: PRICING_LIVE ? undefined : PRICING_SOON_NOTE,
  sections: [
    {
      id: "plans",
      heading: "Plans",
      blocks: [
        {
          type: "table",
          head: ["", "Free", "Team", "Self-hosted"],
          rows: [
            ["Price", "$0", priced("$99 a month, or $948 a year ($79 a month), plus tax where it applies", "Coming soon: $99 a month, or $948 a year ($79 a month), plus tax where it applies"), "Free"],
            ["People", "Unlimited", "Unlimited", "Unlimited"],
            ["Active repositories", "2", "Unlimited", "Unlimited"],
            ["Runs a month", "25", "Unlimited", "Unlimited"],
            ["Pull request reviews a month", "100", "Unlimited", "Unlimited"],
            ["Features", "Every feature", "Every feature", "Every feature"],
            ["Model provider", "Your Anthropic API key", "Your Anthropic API key", "Your Anthropic API key or Amazon Bedrock"],
            ["Support", "Support tickets", "Priority support", "Support tickets"],
          ],
        },
        { type: "p", text: PRICING_SUMMARY },
      ],
    },
    {
      id: "self-hosted",
      heading: "Self-hosted is free",
      blocks: [{ type: "p", text: RELAY_SUMMARY }],
    },
    {
      id: "faq",
      heading: "Questions",
      blocks: [
        {
          type: "faq",
          items: [
            { q: "Why one price per team?", a: WHY_ONE_PRICE },
            ...(PRICING_LIVE
              ? []
              : [
                  {
                    q: "Is it free now?",
                    a: "Yes. Paid plans are coming soon; until they start, every team on CoderHelm's cloud uses every feature for free, with its own model key. Self-hosted stays free after that too.",
                  },
                ]),
            {
              q: "Do you charge for model usage?",
              a: "No. You connect your own Anthropic API key, or Bedrock when self-hosted, and your provider bills you directly. A ticket coded on someone's own machine uses their own Claude plan's tokens for the coding.",
            },
            {
              q: "What happens when we hit the Free limits?",
              a: priced(
                "New runs wait until the month turns (the 1st, UTC), and pull requests past the review limit get a neutral \"Review skipped\" check that never blocks a merge. Work already running finishes and nothing is deleted. Upgrade to Team and everything waiting starts.",
                whenPaid("New runs wait until the month turns (the 1st, UTC), and pull requests past the review limit get a neutral \"Review skipped\" check that never blocks a merge. Work already running finishes and nothing is deleted. Upgrade to Team and everything waiting starts."),
              ),
            },
            {
              q: "What counts as a run? A review?",
              a: priced(
                "A run is one piece of work CoderHelm starts: a ticket, a plan, an alert or security fix, a flaky test fix. Its review rounds, CI fixes and answers to comments are part of the same run. A review is one pull request reviewed in a month, however many times it is reviewed again after new pushes; it counts when it starts.",
                whenPaid("A run is one piece of work CoderHelm starts: a ticket, a plan, an alert or security fix, a flaky test fix. Its review rounds, CI fixes and answers to comments are part of the same run. A review is one pull request reviewed in a month, however many times it is reviewed again after new pushes; it counts when it starts."),
              ),
            },
            {
              q: "Can we cancel any time?",
              a: priced(
                "Yes, from Billing in the dashboard. Team keeps running until the end of the period you paid for, then the team moves to Free, and you can undo it any time before then. Nothing is deleted.",
                whenPaid("Yes, from Billing in the dashboard. Team keeps running until the end of the period you paid for, then the team moves to Free, and you can undo it any time before then. Nothing is deleted."),
              ),
            },
            {
              q: "Refunds?",
              a: priced(
                "Monthly charges aren't refunded for unused time. An annual charge, first or renewal, is refunded in full if you ask within 14 days of it. If we charged you by mistake, we always refund it in full. Ask through support.",
                whenPaid("Monthly charges aren't refunded for unused time. An annual charge, first or renewal, is refunded in full if you ask within 14 days of it. If we charged you by mistake, we always refund it in full. Ask through support."),
              ),
            },
            {
              q: "Is self-hosted really free?",
              a: "Yes. No limits, no license key, nothing that switches off.",
            },
            {
              q: "Do you add tax?",
              a: priced(
                "Prices are before tax. Where tax applies, checkout shows it before you pay and invoices list it on its own line. Businesses in the EU and UK need a valid VAT number.",
                whenPaid("Prices are before tax. Where tax applies, checkout shows it before you pay and invoices list it on its own line. Businesses in the EU and UK need a valid VAT number."),
              ),
            },
            { q: "Which payment methods?", a: priced("Cards. Prices in US dollars.", whenPaid("Cards. Prices in US dollars.")) },
          ],
        },
      ],
    },
  ],
  related: ["self-host", "token-limits", "security"],
};

// Local runs, a main feature: its own page, first in the Product menu with its
// own line, in the footer, and the first section of the home page. Model use is said in
// tokens. The words follow docs/content/docs/run-on-your-machine.mdx.
const LOCAL_DOCS = `${SITE.docsUrl}/run-on-your-machine/`;

const runOnYourMachine: Page = {
  slug: "run-on-your-machine",
  path: "/run-on-your-machine/",
  navLabel: "Runs on your machine",
  title: "Run your tickets on your own Claude, on your own machine",
  description:
    "Your own Claude Code codes your tickets on your Mac or Linux machine. CoderHelm plans the work, checks it and opens the pull request.",
  h1: "Your tickets, coded by your own Claude, on your own machine",
  lede:
    "Your own Claude Code writes the code on your laptop, with your own tools. CoderHelm plans the ticket, checks the work and opens the pull request in your name.",
  heroCta: { label: "Set it up in two minutes", href: `${LOCAL_DOCS}#set-it-up` },
  sections: [
    {
      id: "what-you-get",
      heading: "What you get",
      blocks: [
        {
          type: "list",
          items: [
            "Your own toolchain and warm caches: the versions you already have installed, already warm.",
            "Your own clone, without touching it: each run works in a new worktree of it, with the local files, setup command, checks and login shell you saved for that repo.",
            "Asked, not refused: a command its rules don't allow becomes a question on the run page, Allow once, Always in this repo or Deny. Your local secrets never leave your machine, and a setting that looks like production stops the run before it starts.",
            "Take a run over on your machine when you want to finish it yourself, and give it back for CoderHelm to go on from your changes.",
            "As much to go on as a cloud run: the plan and why it is shaped that way, your team's rules, lessons and memories, and what the change reaches across your repositories.",
            "A failed CI check, run on your laptop the way the job runs it, before Claude fixes it. Your repo's own services, such as Postgres and Redis, started by the runner for its tests if you allow them.",
            "A review of each change on your machine before it uploads, and the parts of your own Claude setup you choose: skills, read-only MCP tools, your CLAUDE.md.",
            "Your company network, for the hosts your team allows, such as a private package registry.",
            "Nothing new to learn: tickets start the way they always do, from Jira, GitHub, For you or Navigator.",
          ],
        },
      ],
    },
    {
      id: "set-up",
      heading: "Set up in about two minutes",
      blocks: [
        {
          type: "steps",
          items: [
            { title: "Install", text: "Run the one line below in a terminal on your Mac or Linux machine, or in WSL on Windows. It installs only signed releases, checks each one before anything runs, and never runs as root." },
            { title: "Allow", text: "Your browser opens on a CoderHelm page with four digits. Check that your terminal shows the same four, choose Allow, and sign in to Claude once for CoderHelm runs. Then one screen lists the clones of your team's repos found on your machine, ticked, and how runs use it, each with its default: Enter takes them all." },
            { title: "Give it a ticket", text: "Running your tickets on your machine is on from the start. Nothing starts until someone adds the CoderHelm label or gives the ticket to CoderHelm." },
          ],
        },
        { type: "code", text: "curl -fsSL https://coderhelm.com/install | sh" },
        { type: "shot", shot: "homeLocalInstall", caption: "Your machine before setup: the one line for macOS, Linux or Windows (WSL), and a status line that turns to Connected by itself. Example data." },
        {
          type: "p",
          text: "Later, `coderhelm add` in a clone's folder runs that repo here, `coderhelm repos` lists what runs here and what was found, and `coderhelm settings` changes how runs use the machine. Homebrew works too, and in Claude Code with the CoderHelm plugin it is `/coderhelm:runner install`. A self-hosted install serves the same script from its own address.",
        },
      ],
    },
    {
      id: "what-runs-where",
      heading: "What runs where",
      blocks: [
        {
          type: "table",
          head: ["Part of the run", "Where it runs"],
          rows: [
            ["Plan", "Claude Code on your machine reads the code and writes the plan. CoderHelm reads the ticket and picks the repository."],
            ["Code", "Claude Code on your machine, in a new worktree of your clone or its own copy of the repo, never your checkout."],
            ["Check", "Your machine runs your checks in a fresh copy of the finished commit and reviews the change. CoderHelm scans it for secrets, and your repository's own CI decides."],
            ["Pull request", "CoderHelm opens it as its GitHub App, with you as the author."],
          ],
        },
        { type: "shot", shot: "homeLocalRun", caption: "A run on Dana's MacBook: who does each part where, the plan's tasks ticked off as the machine reports, and the tokens used on Dana's own Claude plan. Example data." },
        {
          type: "p",
          text: "The run page says why it ran there, such as \"Assigned to Dana, and her MacBook was online\", and Claude's questions are answered on it from any device.",
        },
      ],
    },
    {
      id: "laptop-off",
      heading: "When your laptop is off",
      blocks: [
        {
          type: "p",
          text: "If your laptop is asleep, off, busy or not ready when a ticket is ready, you choose what happens, in one click on Your machine:",
        },
        {
          type: "table",
          head: ["Choice", "What happens"],
          rows: [
            ["Wait for the laptop (the default)", "The work waits for your laptop, up to your team's longest wait. The run page and one notification say why it waits, with Run in the cloud now and Pick another machine."],
            ["CoderHelm's cloud after 10 minutes", "CoderHelm waits 10 minutes for the laptop, then runs the ticket in its cloud."],
            ["CoderHelm's cloud right away", "The ticket never waits for this machine."],
          ],
        },
        { type: "shot", shot: "homeLocalMachine", caption: "Your machine: what runs on this Mac, what to do when it is asleep or off, and what runs now. Example data." },
        {
          type: "p",
          text: "Pause sends new tickets to the cloud until you resume. If a machine stops reporting in the middle of a run, the cloud carries on from the last work it sent, and nothing is lost.",
        },
      ],
    },
    {
      id: "follow-it",
      heading: "Follow it from anywhere",
      blocks: [
        {
          type: "list",
          items: [
            "Every moment under the bell in CoderHelm, and a notification on your Mac from the CoderHelm app, on your phone or by email, once for each moment a run needs you: a plan to approve, a question, a start to say yes to. Quiet hours hold everything that isn't urgent until they end, or for your daily digest; nothing is dropped.",
            "In a terminal on the machine: `coderhelm runs` lists what runs, waits and ran lately, `coderhelm logs FWY-412` follows one run's own log, and `coderhelm watch` shows them all live.",
            "In Claude Code with the CoderHelm plugin, `/coderhelm:runs` shows the same, and run updates can appear in the session you have open.",
          ],
        },
      ],
    },
    {
      id: "security",
      heading: "What a run can reach, and what never leaves CoderHelm",
      blocks: [
        {
          type: "p",
          text: "Each run works in its own copy of the repo, inside Claude Code's sandbox with a fixed safety profile. Your team can narrow it, never widen it.",
        },
        {
          type: "list",
          items: [
            "Your uncommitted files stay exactly as they are: the run never touches your checkout.",
            "It reaches only package registries, GitHub for reading and the hosts your team adds. It can't read your SSH, AWS or `.env` files.",
            "It can't push to GitHub. Your machine sends the change to CoderHelm, which checks it again before it pushes.",
            "It loads none of your own Claude setup unless you turn an item on under Use my setup, and never your hooks, your Claude settings or the repo's.",
            "Your machine sends CoderHelm short progress notes and the change itself, never Claude's own words. Claude sessions are not saved on your machine unless your team chooses to keep them, and then for a week at most.",
          ],
        },
        {
          type: "note",
          text: "Never sent to your machine: credentials and keys, live database connections and log connections. They stay on CoderHelm, and when your team allows it a run reads from them through CoderHelm, one read-only query at a time.",
        },
      ],
    },
    {
      id: "faq",
      heading: "Questions",
      blocks: [
        {
          type: "faq",
          items: [
            { q: "Which Claude plans work?", a: "Claude Code signed in with a personal Claude plan, a Team or Enterprise seat, an API key, or Amazon Bedrock or Vertex, whichever your team's admin allows. CoderHelm runs use their own Claude settings folder, so your own hooks, plugins and history stay yours." },
            { q: "Who plans the work, and who checks it?", a: "Your own Claude Code plans, writes, tests and reviews the change on your machine. CoderHelm scans it, opens the pull request, and your repository's own CI decides. Real merge conflicts, rebuilt lockfiles and the checks of a ticket across several repositories still run in CoderHelm's cloud. A team that wants a second look can have the cloud run the checks again." },
            { q: "What does it cost?", a: "The planning, coding and review use your own Claude plan's tokens. They never count toward your team's CoderHelm budget, and the run page shows the tokens each run used. If your plan hits its limit, the run says so and you choose: run it in the cloud now, or wait for the reset." },
            { q: "Which computers does it run on?", a: "macOS and Linux. On Windows, use WSL2. It needs Claude Code and a GitHub account linked to CoderHelm." },
            { q: "Does it change the files I'm working on?", a: "No. Each run works in its own copy: a new worktree of your clone at the base branch, or CoderHelm's own clone. Your branch and uncommitted work are never touched. Local files you choose, like .env.local, are copied in and never uploaded." },
            { q: "Can our admins turn it off or narrow it?", a: "Yes. In Settings, Agent approvals, Local runs, an admin chooses Off, Allowed or Preferred, for some repos and people, sees every machine on the team, and can pause all local runs at once." },
            { q: "Does it work with a self-hosted install?", a: "Yes. Your install serves the same install script, and Your machine shows the command with your address filled in." },
          ],
        },
        {
          type: "actions",
          items: [
            { label: "Read the docs", href: LOCAL_DOCS },
            { label: "The Claude Code plugin", href: `${SITE.docsUrl}/mcp/#the-claude-code-plugin` },
          ],
        },
      ],
    },
  ],
  related: ["pull-requests", "self-host", "security"],
};

function legal(slug: string, navLabel: string, title: string, description: string, body: string): Page {
  return { slug, path: `/${slug}/`, navLabel, title, description, h1: title, lede: "", sections: [], kind: "legal", body };
}

export const pages: Page[] = [
  home,
  runOnYourMachine,
  setup,
  pullRequests,
  openPullRequests,
  navigatorPage,
  voyagesPage,
  rewards,
  tokenLimits,
  reviewer,
  stalePrs,
  maintenance,
  alerts,
  securityFixes,
  infraVulns,
  tests,
  dataSources,
  skills,
  knowledge,
  chat,
  selfHost,
  pricing,
  security,
  legal("contact", "Contact", "Contact", "How to reach CoderHelm for support, legal, privacy, security and abuse reports.", contact),
  legal("privacy", "Privacy", "Privacy Policy", "How CoderHelm collects, uses and protects your data, and the sub processors it uses.", privacy),
  legal("terms", "Terms", "Terms of Service", "The terms that govern your use of CoderHelm.", terms),
  legal("acceptable-use", "Acceptable use", "Acceptable Use Policy", "What you may and may not do with CoderHelm.", acceptableUse),
];

export function pageBySlug(slug: string): Page | undefined {
  return pages.find((p) => p.slug === slug);
}

export function mdPath(page: Page): string {
  return page.slug === "" ? "/index.md" : `/${page.slug}.md`;
}

// The header: a Product menu, Docs and Pricing. The menu lists every product
// page by its plain name, grouped by what a team gets. A group's name never
// repeats a word of its items, so each label adds something.
export const featureGroups: { title: string; slugs: string[] }[] = [
  { title: "Takes on the work", slugs: ["pull-requests", "run-on-your-machine", "voyages", "navigator"] },
  { title: "Gets work merged", slugs: ["reviewer", "open-pull-requests", "stale-pull-requests", "maintenance"] },
  { title: "Keeps things healthy", slugs: ["alerts", "security-fixes", "infrastructure-vulnerabilities", "tests"] },
  { title: "Knows your team", slugs: ["chat", "knowledge", "data-sources", "skills", "rewards"] },
  { title: "For admins", slugs: ["setup", "token-limits", "self-host", "security"] },
];

export function featureMenu(): { title: string; pages: Page[] }[] {
  return featureGroups.map((g) => ({ title: g.title, pages: g.slugs.map((s) => pageBySlug(s)!) }));
}

