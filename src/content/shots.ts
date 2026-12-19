import type { ShotId } from "./types";

// Screenshots of the CoderHelm dashboard, taken by its own end to end tests
// (dashboard/e2e: chat.spec.ts, knowledge.spec.ts, selfhost.spec.ts with
// E2E_SHOTS_DIR set, and landing-shots.spec.ts with LANDING_SHOTS_DIR set). Every name, team and file in them is made up test data.
// To refresh one, run that spec with E2E_SHOTS_DIR and SHOTS_FOR_SITE=1 (the
// light picture, the system font and the invented company Fernway; see
// dashboard/e2e/theme-shots.ts) and convert the picture to WebP at the same
// size. The site is light, so every picture here is the light one. Chat is
// chat-steps-1440 cropped to the conversation; Setup is setup-failing-1440's
// page column scaled to 872 wide, and its phone the top 700 of
// setup-failing-390.

type Img = { src: string; width: number; height: number };

// The home page's pictures (public/shots/home) are the light versions from
// e2e/landing-shots-*.spec.ts, made by dashboard/scripts/home-shots.py into `<name>.png`
// (1280 wide), `<name>-1280.{avif,webp}` and `<name>-2400.{avif,webp}`, the
// larger one `large` pixels wide. Cropped ones leave out the dashboard's menu.
// `only` is a picture made at one width alone (`<name>-<only>.{avif,webp}`),
// as the phone screens are.
// `phoneFade` marks a phone picture that ends inside a card: the frame fades
// its last rows on phones, as `fade` does on wider screens.
type Shot = { alt: string; desktop: Img; phone?: Img; large?: number; only?: number; fade?: boolean; phoneFade?: boolean };

const phoneScreen = (name: string, alt: string, height: number): Shot => ({ alt, only: 750, desktop: { src: `/shots/home/${name}.png`, width: 750, height } });

// Pictures of the Pull requests section end on a whole row, card or group
// (dashboard/e2e/landing-shots-prs.spec.ts), at their own height. `fade` marks
// one whose page goes on below it: the frame fades it out over its last rows.
// The same page as a phone draws it, for narrow screens, where the desktop
// picture's words would be too small to read (narrow-<name>.png, 780 wide at
// 2x, from LANDING_PHONE=1 in landing-shots-kit.ts).
const narrow = (name: string, height: number) => ({ phone: { src: `/shots/home/narrow-${name}.png`, width: 780, height }, phoneFade: true });

const home = (name: string, alt: string, large = 2056, height = 800, fade = false): Shot => ({ alt, large, fade, desktop: { src: `/shots/home/${name}.png`, width: 1280, height } });

export const SHOTS: Record<ShotId, Shot> = {
  chat: {
    alt: "CoderHelm Chat answering how a web app is put together: a line saying it read two files and searched knowledge, the steps it took, and an answer with numbered citations to source files.",
    desktop: { src: "/shots/chat.webp", width: 760, height: 594 },
    phone: { src: "/shots/chat-phone.webp", width: 390, height: 844 },
  },
  knowledge: {
    alt: "A CoderHelm knowledge base page: pages searchable, freshness, one source that needs signing in again with its fix, Ask this knowledge base, and the start of its connections.",
    desktop: { src: "/shots/knowledge.webp", width: 1440, height: 900 },
    phone: { src: "/shots/knowledge-phone.webp", width: 390, height: 844 },
  },
  setup: {
    alt: "The Install checks page of a self hosted CoderHelm: checks that passed, and the ones that need a fix, each with why it matters and how to fix it.",
    desktop: { src: "/shots/setup.webp", width: 872, height: 960 },
    phone: { src: "/shots/setup-phone.webp", width: 390, height: 700 },
  },
  kbBase: {
    alt: "A CoderHelm knowledge base page: its status and source of truth mark, tiles for pages searchable, passages, freshness and searches this week, a problems banner, and Ask this knowledge base with Passages only on.",
    desktop: { src: "/shots/kb-base.webp", width: 1440, height: 900 },
    phone: { src: "/shots/kb-base-phone.webp", width: 390, height: 844 },
  },
  kbUsage: {
    alt: "The Usage section of a knowledge base: searches this week by Chat, coder runs, MCP and API keys and the page itself, the most cited pages, the runs and chats that used it, questions with no good answer, and pages no search found in 90 days.",
    desktop: { src: "/shots/kb-usage.webp", width: 1152, height: 469 },
    phone: { src: "/shots/kb-usage-phone.webp", width: 358, height: 979 },
  },
  setupResults: {
    alt: "The results of a Do it for me Setup run: 9 settings turned on, 4 kept, two previews to switch on with what each would have done in the last 14 days, and each change with its evidence and Undo.",
    desktop: { src: "/shots/setup-results.webp", width: 1440, height: 900 },
    phone: { src: "/shots/setup-results-phone.webp", width: 390, height: 844 },
  },
  infra: {
    alt: "The Infrastructure tab of the CoderHelm Security page: tiles for what needs action, fix pull requests, steps in AWS and AWS-managed, then one row per fix for an Auto Scaling group, an EKS node group and an Aurora cluster.",
    desktop: { src: "/shots/infra.webp", width: 1440, height: 900 },
    phone: { src: "/shots/infra-phone.webp", width: 390, height: 844 },
  },
  homeHero: { ...home("hero", "A CoderHelm run for Jira ticket FWY-123 on fernway/web: pull request #412 is ready for review, CoderHelm's reviewer approved it, and the step list shows it planned, built, tested, opened the pull request and fixed a failing check.", 2400), ...narrow("run", 1610) },
  homeRun: { ...home("run", "The Activity tab of a CoderHelm run: a failing lint check fixed by a pushed commit, a reviewer's comment answered with a new commit and a reply, then its review approved and all four checks passed."), ...narrow("run", 1610) },
  homeReviewSession: { ...home("review-session", "A CoderHelm review of fernway/api pull request #486, Hold stock while the shopper pays: changes requested because two checkouts can hold the last item, one finding that blocks the merge with the file and line, what goes wrong and how to fix it, and the details beside it: what asked for it, the commit, how long it took and the tokens it used.", 2112, 972), ...narrow("review-session", 1720) },
  homeReviewSteps: { ...home("review-steps", "Every step of that review: it read the five changed files, searched for the callers of holdStock and what depends on the changed file, read the history on GitHub and three files, wrote what it was checking, then checked its findings, kept 2 of 4 and dropped 2 it couldn't back up, and posted the review.", 1392, 1157), phone: { src: "/shots/home/narrow-review-steps.png", width: 712, height: 1610 } },
  homeReviewOverview: { ...home("review-overview", "What the pull request changes: one sentence on what it does, the two changes, and a table of the five changed files, each with one line on what changed in it.", 1388, 1066), phone: { src: "/shots/home/narrow-review-overview.png", width: 712, height: 1596 } },
  homeAlert: { ...home("alert", "A checkout 5xx incident in fernway/api on the Logs page: its cause, a payments timeout lowered to 2 seconds, the checks CoderHelm ran, and fix pull request #482 waiting for a person's review."), ...narrow("alert", 1064) },
  homeRelease: { ...home("release", "The Releases page with fernway/api v3.8.0 open: published to GitHub, Confluence and email, and its release notes listing five pull requests."), ...narrow("release", 1652) },
  homeChat: { ...home("chat", "CoderHelm Chat answering how checkout talks to the payments service in four numbered steps, each citing a file, above the list of cited source files from fernway/web and fernway/api."), ...narrow("chat", 1624) },
  homePrs: { ...home("prs", "The Pull requests list for team Fernway with the All repos picker, grouped by whose turn it is: two waiting on you, each with one sentence on what it needs, and fernway/web #212 open beside the list, where CoderHelm is fixing a failing lint check, above its path to merge.", 2056, 1124, true), ...narrow("prs", 1550) },
  homePrsOverview: { ...home("prs-overview", "The Pull requests overview for team Fernway: one sentence saying how many pull requests can be merged right now and how many are stuck, a bar of the groups, then each group with its pull requests, who has to act and how long they have waited.", 2400, 1251, true), phone: { src: "/shots/home/phone-prs-overview.png", width: 750, height: 1382 } },
  homeForYou: { ...home("foryou", "The For you page for a person on team Fernway: Do this next, a red main in fernway/api that their merge caused with CoderHelm's fix pull request already open, then one line each for what else is theirs, their pull requests waiting on teammates with Nudge, and what CoderHelm is working on.", 2400, 1148, false), ...narrow("foryou", 1220) },
  homeNavigator: { ...home("navigator", "Navigator for team Fernway: Sprint 24 with eight of twelve tickets likely done and a chart of tickets done by working day, the ticket most likely to slip, two stuck items with the next step on each, suggestions with the files they rest on, and the board by stage, each ticket that hasn't started saying whether it is ready for work, needs a plan, needs a decision or is too big.", 2056, 2420, false), ...narrow("navigator", 1544) },
  homeNavigatorOrder: home("navigator-order", "Navigator's order of work for team Fernway: the tickets as waves, what can start now and what starts after what, with a form to add a rule.", 2056, 1435, true),
  homeNavigatorGive: home("navigator-give", "Giving FWY-251 to CoderHelm for team Fernway: When should CoderHelm start, with After another ticket picked, FWY-246 and merges chosen, the reason CoderHelm suggests that order, and the button Give it, start after FWY-246 merges.", 1280, 2200, true),
  homeVoyage: { ...home("voyage", "A voyage for team fernway, Saved addresses at checkout: likely done Tuesday 22 December and by Wednesday 30 December 8 times in 10, 7 of 12 items merged, a question and a stuck item waiting on a person with a button for each way on, the Jira card synced two ways with the epic FWY-511 with Sync now, and lanes showing what CoderHelm's cloud, Dana's MacBook and Sam Lee are doing now and next.", 2400, 1737), ...narrow("voyage", 1634) },
  homeVoyagesEmpty: home("voyages-empty", "Voyages for team fernway with no voyage yet: Start your first voyage with Describe an idea, Upload a spec and Start from a Jira epic, how it works in three steps, describe, review and run, and three templates: New endpoint plus UI, Move a page to the new design and Upgrade a dependency across repos.", 2400, 923),
  homeVoyageBreakdown: home("voyage-breakdown", "Reviewing the breakdown of Saved addresses at checkout for team fernway: three milestones of twelve items, item 2.1 open with what done means, the files it touches and what it leaves out, each item with who has it, where it runs and what it starts after, and beside them the size in items and working days, two questions with answers to pick, where the tickets go and where items run.", 2400, 1497, true),
  homeVoyagePeople: home("voyage-people", "The People tab of the voyage Saved addresses at checkout: Dana Ortiz hasn't answered yet, with Run 2.3 in the cloud and Give it to someone else; Sam Lee declined 3.5 because it is not his area; and one row per person with their items waiting for a yes, declined, to come and merged, and Give them to someone for the items nobody has.", 2400, 919),
  homeVoyageGive: home("voyage-give", "Giving two items of the voyage Saved addresses at checkout to Ana Ruiz: each teammate with their machine, whether it is online and how many open items they have, Leo Park's machine not offered because he hasn't linked GitHub, CoderHelm on Ana's machine chosen, which runs only after Ana accepts, and the button Send Ana the request.", 2400, 1011),
  homeNavigatorMine: { ...home("navigator-mine", "Navigator for team Fernway opened on Mine: the sprint switcher listing Fernway Storefront Sprint 24 as the team's sprint beside two other sprints, four of seven tickets likely done with a chart of how their past sprints went on from today, the ticket most likely to slip, and a stuck pull request with the fact behind it and a button to open the ticket.", 2056, 886, true), ...narrow("navigator", 1544) },
  homePrsAging: { ...home("prs-aging", "How long the open pull requests of team Fernway have been open: one row per group, from ready to merge to forgotten, one mark per pull request in its group's shape at its age, and a dashed line for how long most pull requests take to merge here.", 2300, 395), phone: { src: "/shots/home/phone-prs-aging.png", width: 712, height: 1282 } },
  homePrsKept: { ...home("prs-kept", "Merged and kept for team Fernway: 15 pull requests a week merged and not reverted or fixed within 21 days, about the same as the 4 weeks before, CoderHelm's share of it, a weekly chart with people and CoderHelm stacked and the last weeks lighter while they settle, and beside it what was reverted or fixed and how long merging takes.", 1720, 1207), phone: { src: "/shots/home/phone-prs-kept.png", width: 780, height: 2548 } },
  homeStrategies: home("strategies", "The Strategies and earned budget board of team Fernway: the coding agent's five strategies and the reviewer's three, each with its budget factor, the model it runs on, how much of its work was kept, the tokens a result used, settled and provisional results and why it moved, one marked Retired, below the independent check, second readings and the two attempts setting.", 1280, 2367, true),
  homeLearning: { ...home("learning", "The Learning overview of team Fernway: 75% of CoderHelm's work landed well in the last 30 days, up from 61%, marked Better; a card per agent, the reviewer at 77% and Better, the coding agent at 68% with no clear change, the planner and security fixes too early to say; and the share that landed well by week for every agent, with the weeks CoderHelm changed how it works flagged.", 2400, 1566, true), ...narrow("learning", 1558) },
  homeTokenLimits: { ...home("token-limits", "Where tokens went, today, for an example team: $46.50 split by feature, the app map paused at its $25 daily limit with a Resume today button, ticket runs on a $40 limit the team set, and the pull request and ticket that spent most.", 1532, 1258), phone: { src: "/shots/home/phone-token-limits.png", width: 712, height: 2262 } },
  homeTokenPrices: { ...home("token-prices", "How the dollars are worked out: for Claude Opus 5.5 and Claude Sonnet 5.5, the tokens of each kind, the price per million and the cost, adding up to the total.", 1464, 922), phone: { src: "/shots/home/phone-token-prices.png", width: 644, height: 1518 } },
  homeLocalRun: { ...home("local-run", "A run for FWY-412 on fernway/web running on Dana's MacBook: CoderHelm planned it, Claude Code is coding on the laptop at task 2 of 5, with Take over on my machine and Send to cloud above it, then CoderHelm checks it again in a clean copy and opens the pull request with Dana as the author. Beside it, where it runs and what the run can reach, with 41k tokens used on Dana's own Claude plan.", 2400, 937, true), ...narrow("local-run", 1424) },
  homeLocalMachine: { ...home("local-machine", "The Your machine page for Dana's MacBook: online with Claude Code 2.4.0, 14 runs in 30 days with 12 merged; what runs on this Mac: tickets assigned to Dana run here, items teammates give her ask each time, one ticket at a time, kept awake while a run is going, notifications on, and the cloud after 10 minutes while it's off; and Now: FWY-412 at task 2 of 5 with two more tickets queued.", 2400, 1263), ...narrow("local-machine", 1146) },
  homeLocalInstall: { ...home("local-install", "Your machine before setup: Install, Allow and Done, the one line curl -fsSL https://coderhelm.com/install | sh for macOS, Linux or Windows (WSL) with Homebrew as a second way, step 2 showing GitHub linked, a status line waiting for the Mac, what you get and what to know. On a phone, Send me the link emails the page to your computer.", 2400, 1177), phone: { src: "/shots/home/narrow-local-install.png", width: 780, height: 1454 } },
  homePhonePrs: phoneScreen("phone-prs", "The Pull requests list on a phone, grouped by whose turn it is, above the bottom bar of For you, Runs, PRs, Chat and Menu.", 1558),
  homePhoneMerge: phoneScreen("phone-merge", "Merging fernway/web #812 from a phone: a sheet that says the checks pass and nothing blocks it, with Merge on GitHub.", 1576),
  homePhoneNavigator: { alt: "Navigator on a phone: the sprint forecast with its chart of tickets done by working day and, under Decide, a stuck pull request with a button to ask a reviewer and a ticket that starts after two others.", only: 780, desktop: { src: "/shots/home/phone-navigator.png", width: 780, height: 3178 } },
  homeMcpConsent: { ...home("mcp-consent", "Claude Code asking to use CoderHelm as ann@example.com: who is asking, then what it may do, each ticked, among them start and retry runs and ask for reviews, above Don't allow and Allow.", 1648, 1109), ...narrow("mcp-consent", 1914) },
  homeAlertCard: { ...home("alert-card", "A checkout 5xx incident in fernway/api: what happened after a payments timeout dropped to 2 seconds, the fix pull request CoderHelm opened, what it checked, and its two findings marked Fixing with PR #482.", 2032, 935), ...narrow("alert", 1064) },
  homeTeamRules: { ...home("team-rules", "Rules people stated for team fernway, four of them: two kept from Chat by dana@example.com, one from Claude by sam@example.com, and one from a review comment on fernway/api#212, each with the repositories it holds in and Edit and Remove.", 1584, 787), phone: { src: "/shots/home/narrow-team-rules.png", width: 764, height: 1754 } },
  homeWhereWorkRuns: home("where-work-runs", "Where work runs for team fernway: one row for each kind of work, tickets assigned to someone on the assignee's machine, alerts on Sam's Mac Studio chosen by Dana Ortiz, and the rest in CoderHelm's cloud.", 2080, 1063),
  homeAppMap: { ...home("app-map", "The App map of an online store: the website, API, payments service, background jobs, data stores and outside services as cards joined by lines, with its journeys and screens listed beside them.", 2400), ...narrow("app-map", 1720) },
};
