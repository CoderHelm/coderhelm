<!--
Release notes for /changelog/, newest first. scripts/import-platform.mjs gives the
page one heading per published release (its version, channel and day) and puts
each note under the release that shipped it: the release holding the first
coderhelm-platform pull request the note links, else the first release published
on or after the note's date. Write what changed for the team in plain words, one
"## <date>: <what>" heading per change, and link the pull requests that shipped
it. Start <what> with "Breaking:" for a change that needs action from whoever
updates; it goes first in its release. Leave out CI, pins and dependency bumps.
-->

## December 11, 2026: AI apps get For you's own answer to "what should I do next"

- **One order, everywhere.** What to do first and why, the groups by whose turn it is, each thing once, three or more security findings as one line, and counts only when they aren't zero are now worked out by CoderHelm itself. For you, the number beside it in the menu and the `for_you` tool in AI apps all read that one order, so they never disagree ([coderhelm-platform#1100](https://github.com/CoderHelm/coderhelm-platform/pull/1100)).
- **A short answer an app can act on.** `for_you` now answers with the next thing, why it is first and how to do it (the tool to call, such as `for_you_give` or `for_you_nudge`, or a link), then one line per row and a line for each folded section. See [MCP](/mcp).
- **Stuck work in the same order.** Work Navigator finds stuck for you is ranked with everything else when the page opens, not added after it.

## December 11, 2026: The sprint chart reads day by day

- **Every day answers.** On Navigator's forecast chart, hover or tap any working day, or focus the chart and use the arrow keys. A guide line and a note show the date, what was done or is likely done, the range of past sprints and the sprint's tickets.
- **Easier to see.** The likely line, the range of past sprints with its edges, and the line for the sprint's tickets all stand out more clearly against the card.

## December 11, 2026: Long forms and a repository's settings open on the right

- **A side panel for long forms.** Adding or editing a webhook endpoint, a custom role and a repository's settings now open in a panel on the right, beside the page they change, with Cancel and the main button always at the bottom. Short questions stay small dialogs in the middle. Closing a form with changes asks before it throws them away. On a phone the panel fills the screen.
- **Webhook events in plain words.** The events are grouped (Runs, Pull requests, Reviews…) with a count picked in each, a box for a whole group, and each event's plain description first with its type beside it. **All events** is one switch.
- **Repositories, one line each.** Each repository shows its status and its type. Click one to turn it on or off, set its type, and set up its staging content, preview access and codegen environment, each with a line on what it is for. See [Connect GitHub](/getting-started/github/#choose-repositories-and-roles).

## December 11, 2026: Data fixed at its source, every planned repository opened, short descriptions

- **Data problems are fixed where the data comes from.** The planner and the coder exclude a record that should not show anywhere in the sync that brings it in, by its ID, never with a website filter or a guess from its shape. The reviewer holds a change that filters a page of results the API already paginated, or hides a record the ticket names by its schedule or a name pattern, and names the input that breaks it.
- **Every repository the plan names gets its pull request.** A step the plan gives another connected repository becomes that repository's linked pull request in the same run. When it can't be opened, the description starts with **Not finished:** and what that repository still needs, the run page and **For you** say the same, and the pull request stays a draft.
- **A formatter touches only the lines the change makes.** Formatting of other lines is put back before the commit.
- **Short descriptions.** Problem, Changes, Risk and Verification, then one collapsed **Notes and open items** section; run notes, evidence and the plan are on the run page. See [How CoderHelm works by default](/concepts/agents#how-coderhelm-works-by-default).

## December 11, 2026: A finished run's pull request leaves draft

- **Ready when the run finishes.** CoderHelm's own review never keeps a finished run's pull request a draft. What it still raises is listed under **Review notes** and the pull request is marked ready for your reviewer. Pull requests already left a draft this way are marked ready on the first check after the update ([#1096](https://github.com/CoderHelm/coderhelm-platform/pull/1096)).
- **Only what is true.** A run page never says CoderHelm is fixing something, or waiting on a check, when nothing is running. A draft that waits on CoderHelm says what it waits on, and never shows an empty "What to do".
- **Reviews follow what blocks.** A review that approves and finds nothing blocking no longer asks for changes because of an earlier comment alone. When two reviews ask for opposite changes, CoderHelm stops going back and forth and leaves the choice to your team.

## December 11, 2026: Settings is shorter, with one place for each thing

- **14 entries instead of 20.** Settings now has your account, then three groups: **Team**, **Agents** and **Connections**. A self-hosted install adds one entry, **This install**, in place of four.
- **One place for each thing.** **Connected accounts** listed the MCP servers that **Integrations** already showed, so they are one list now, under **Integrations**, **MCP servers**. **Connected AI apps** listed the same apps as **AI tools**, which also shows how to set each one up, so it is one page now. People who manage API keys remove anyone's app there.
- **What you use day to day moved to where you use it.** **Skills** is a tab of **Knowledge**. **Alert routes** is a tab of **Logs**, beside the alerts it routes.
- **Pages that belong together are tabs of one entry.** **Your account** holds **Notifications** and **Security**. **Webhooks** holds **Endpoints** and **Deliveries**. **This install** holds **Version and updates**, **Install checks**, **Sign-in apps** and **Email**. The overview names each entry's tabs.
- **Clearer names.** **Workflow** is now **Pull requests and plans**, **Agent permissions** is **Agent approvals**, **Token limit** is **Token limits**, **Setup checks** is **Install checks**, and **Outgoing webhooks** is **Webhooks**. **Find a setting** still finds each page by its old name.
- **Old addresses still work.** They open the page in its new place. See [Settings](/concepts/settings/).

## December 11, 2026: Insights on the Pull requests overview, in place of "Is it getting better"

- **What changed, why, and what would help.** The overview's three scorecards with Better and Worse chips are replaced by a short list of insights. Each says what changed over the last 30 days against the 30 before, the reason behind it with its numbers, and one thing that would help. For example: "Pull requests in checkout now wait 20 hours for a first review, up from 3 hours", with "one regular first reviewer went from 11 first reviews to 3" as the reason (never a name), and "Name who reviews checkout" as the next step.
- **Six things CoderHelm looks for.** A repo's wait for a first review moving a lot; the org's time to merge moving, and the repo behind it; CoderHelm's pull requests waiting much longer for a first review than people's; CoderHelm's pull requests closing with nobody having reviewed them; big pull requests taking far longer in your own history; and old open pull requests piling up in one repo.
- **Quiet unless it matters.** An insight shows only when the change is large and enough pull requests back it, at most five, the strongest first. Otherwise the page says "Nothing unusual in the last 30 days." Insights are worked out by fixed rules from your history; no AI model writes them.
- **The pull requests behind each one.** "See the N pull requests" opens them in place, each with how long it waited or took, and each opening on GitHub.
- **Trends one click away.** The merge rate, how fast pull requests merge and how many are open are under **Trends**, unchanged except that they no longer say Better or Worse. See [the docs](/getting-started/pull-requests-overview/#insights) and [coderhelm-platform#1092](https://github.com/CoderHelm/coderhelm-platform/pull/1092).

## December 11, 2026: The Learning page answers whether CoderHelm is getting better

- **Plain answers first.** Learning opens on an overview: the share of CoderHelm's work that landed well (kept by the team) against the period before, then one card per agent (reviewer, coding agent, planner, follow-up work, plan chat, alert and log fixes, security fixes) with **Better**, **Worse**, **No clear change** or **Too early to say**, said only with enough outcomes on both sides.
- **Weeks, not noisy days, and further back.** The chart shows the share by week, by agent or by repository, with a marker for each week CoderHelm changed how it works and **Show table**. The period goes to 90 days, 6 months or all of it.
- **Lessons with their receipts, experiments in one line, and cost.** What it learned links the pull requests that taught it; what it is trying says whether each alternative is working; what it costs is per agent. The previous sections are under **Details and settings**.
- **The planner is credited for older work too.** A pull request from before per-run strategies now credits the planner's standard way when it settles, so the planner's record is not limited to runs started since then.

## December 11, 2026: Emails that say what went wrong, and look the same everywhere

- **The weekly check only writes when something went wrong.** Its subject names the change ("A CoderHelm change was reverted: #223 Cache the price lookup for a minute"). Each change gets its own card: a red label, its title linked to the pull request, what happened ("Reverted on Dec 9 by #230") and what CoderHelm did about it. The changes that were fine are one line. No more method paragraphs or "held up" labels. See [Earned budget](/concepts/earned-budget) ([#1089](https://github.com/CoderHelm/coderhelm-platform/pull/1089)).
- **One email when budgets are held.** The hold's email carries that week's changes, so admins don't get a second one.
- **Every email in one design.** Invites, the welcome email, plugin approvals, knowledge source alerts, skill run results, token limit and spend alerts, webhook alerts and the test email now go out in the same layout as the rest, in light and dark mode and on phones, instead of plain text or the old dark template. One button each; facts the first line already says are gone.

## December 11, 2026: For you says the one thing to do next

- **Do this next.** For you opens on one thing to do, with the page's only filled button, **Not now**, and why it is first. Everything else follows in one column by whose turn it is: **Yours now**, **Waiting on others** (with **Nudge**) and **With CoderHelm**, which is status only.
- **One line each, and once.** Every row is one line with one button. A pull request, run or ticket shows in one place only, and many open security findings are one row, such as "12 security findings to decide", that opens Security and counts once. The number beside For you in the menu is the same.
- **The rest is folded.** Your sprint (with **Give to CoderHelm**), reviews you could pick up, older and snoozed things and your numbers are one line each under the lists, and stay open on your device if you leave them open.
- **Nothing needs you** says so, with what CoderHelm is doing for you. **Customize** shows or hides parts; the order stays the same every day. See [For you](/getting-started/for-you).

## December 11, 2026: You, at the foot of the menu, in one row

- **One row.** The bottom of the menu shows your picture (or your initials), your name and your GitHub login, each on one line, cut short instead of wrapping. Your name comes from your Google, Microsoft, Okta or GitHub sign-in; without one it shows the start of your email. See [coderhelm-platform#1087](https://github.com/CoderHelm/coderhelm-platform/pull/1087).
- **Your account menu.** Click the row (or press Enter on it) for your full email, your own settings (Notifications, Security, Connected AI apps), all settings, the CoderHelm version and **Sign out**. The same row and menu are in the phone's Menu.

## December 11, 2026: A calmer sprint forecast, with a chart of the sprint day by day

- **One headline, then how sure.** Navigator's forecast card now says "Likely 6 of your 8 tickets done by Mon, Dec 21", and under it what is very likely, counted in past sprints: "At least 5 is very likely: 5 of your last 6 sprints did that well from this point." The At risk and On track badges, the range and the colored bar are gone.
- **A chart of tickets done by working day.** This sprint so far, and from today how your past sprints went on, with the band from the fewest to the most they finished. A late finisher sees the late climb. When most finishes come in the second half of a sprint, the card says so in one line.
- **What would help, and only counts worth opening.** The ticket most likely to slip is named with why, and opens. Stuck, likely late, no plan, with CoderHelm and added after the start show only when there is something in them.
- **How this is worked out** sits behind one disclosure: the sprints, what each finished from this point and what it counts as.

## December 11, 2026: A ticket's details, and how CoderHelm would do it when you ask

- **Details, always.** A ticket in Navigator and in For you's give sheet shows its Jira description, acceptance criteria, newest comments, linked tickets, pull requests and runs. Nothing is inferred and no model is asked. See [Navigator](/getting-started/navigator).
- **How CoderHelm would do it, only on request.** **Show how CoderHelm would do it** makes a summary, the steps, the files it expects to change (only ones its code map or app map shows), the tests, the risks and questions for you. It is saved with when it was made; a ticket that changed since says so, with **Redo**. It counts against a new daily limit, **Ticket approaches**, on the Token limit page.
- **The run starts from it.** Once one is saved, **Give to CoderHelm** uses it: the run's plan starts from the saved approach.
- **In AI tools.** Two new MCP tools: `ticket_details` reads a ticket in full and never makes anything; `ticket_approach` makes the approach on request and answers the saved one after that. `for_you` and `navigator_item` point each ticket at `ticket_details`. See [MCP](/mcp).

## December 11, 2026: Daily limits for each feature and for the whole team

- **Set them on the Token limit page.** A new **Daily limits** section lists every kind of automatic work (ticket runs, PR reviews, follow-ups, security fixes, the App map and the rest) with what it spent today against its limit. Type a limit in dollars, leave it empty for the default (four times a usual day, at least $25), or turn a feature's automatic work off. A limit for the whole team holds all automatic work together. Every save is in the audit log.
- **Every automatic call asks first.** The App map's build and descriptions, its journeys, reviews, follow-ups, security fixes and runs all check the daily limits before a model call. At a limit the work pauses until midnight UTC and goes on by itself; the run page and the App map page say why and until when, and admins see a banner. Chat and questions to a team agent are never paused.
- **Resume is one more day's limit.** Resuming a paused feature gives it its limit again from what it had spent, instead of no limit for the rest of the day.
- **The App map rebuilds less often.** Merges that land close together are one rebuild, after a quiet spell and at most every few hours, and only the repositories that moved are worked on again. Its new **Settings** tab sets both and shows what a rebuild cost this week. See [Token limits](/concepts/token-limits).

## December 11, 2026: The Pull requests overview says where every pull request is, in plain words

- **One sentence first.** The overview opens with what can be merged right now and how many are stuck, then each group with its pull requests, who has to act, how long they have waited and what to do. Ready to merge always says who approved it, or that nobody did. Pull requests nobody has touched for a month are one line, with a way to close old ones together.
- **One status everywhere.** Every open pull request has one plain status (Ready to merge, Waiting for a review, Has conflicts, Checks failing, Changes asked for, Forgotten and the rest), the same on the overview, the list, For you, Chat and the weekly summary. A group's count opens the list at exactly those pull requests. Links made before still work.
- **Is it getting better.** The merge rate counts pull requests dropped while still worked on, and leaves out old ones cleaned up and ones replaced by another, each count opening its pull requests. Beside it: merges a week, how fast half of pull requests merge month by month, and how many are open. Analytics uses the same merge rate. The exact figures are behind **Details**. See [Pull requests overview](/getting-started/pull-requests-overview). ([coderhelm-platform#1079](https://github.com/CoderHelm/coderhelm-platform/pull/1079))

## December 11, 2026: Give a ticket to CoderHelm to start after another one merges

- **One step.** Giving a ticket asks when CoderHelm should start: now, or after another ticket merges, is in staging or is in production. What its order already says, or what CoderHelm suggests, is picked for you with the reason, and the button says what will happen. Saving the order and giving the ticket are one action, so a refused rule starts nothing.
- **Waiting, said plainly.** The ticket, its card and For you say what it waits for, then that CoderHelm starts by itself, with **Start now**, **Change** and **Cancel**. Each takes effect at once on a run that is already waiting.
- **Plain words on the ticket.** Deploys say where the change is, such as "Not in staging or production yet". A closed pull request says "Closed without merging". A step shows as done only when it happened, a ticket with no work at CoderHelm says "In progress", and more evidence opens with a click. See [Navigator](/getting-started/navigator#give-a-ticket-after-another-one-merges). ([coderhelm-platform#1076](https://github.com/CoderHelm/coderhelm-platform/pull/1076))

## December 11, 2026: Navigator forecasts your sprint from your own past sprints

- **Your own history on Mine.** The forecast counts how many tickets you went on to finish after this same point in your last sprints, instead of taking a share of the whole team's average day. If you finish most of your work late in a sprint, the forecast allows for it. **Everyone** does the same with the team's finishes.
- **Numbers you can check.** The line under the headline says what past sprints did from here, such as "you went on to finish 5 to 9 more", and **Sprint by sprint** lists each one. The headline, the range, **At risk** and **Likely late** all come from those numbers.
- **Only what was there.** A ticket that was pulled into a past sprint after this point of it isn't counted, and no sprint counts for more than the tickets open now.
- **Only your team's sprints.** Sprints that end in a nickname, such as "Web sprint 12 - Heron", are now matched to your team's earlier ones, so a sprint another team runs beside yours stays out.
- **Ask Chat or an AI tool about your own sprint.** Both can now answer for your tickets alone. Your finishes are never shown to anyone else.
- **Dates from Jira.** Each ticket's finish date comes with version 7.22 of the CoderHelm Jira app, which asks for no new permission. Until your site has it, the forecast uses your merged pull requests and says so. See [Navigator](/getting-started/navigator). ([coderhelm-platform#1077](https://github.com/CoderHelm/coderhelm-platform/pull/1077))

## December 11, 2026: A CI fix is held back only by its own failures

- **Browser tests run in CI, not the sandbox.** Before pushing a CI fix, CoderHelm no longer runs a Playwright or Cypress suite in its sandbox, where screenshot and browser tests can't pass. The package's type check and lint still run, and so do unit tests kept beside the browser tests. A fix that only browser tests can judge is pushed to the draft pull request, and CI decides.
- **A check that was already red doesn't hold a fix.** When a check fails in the sandbox, CoderHelm compares it with the same check on the code before the fix. A check that failed the same way before is pushed with an `Unverified:` line that says so. A new failure, or the one CI reported, still holds the fix.
- **A held fix is kept, and the run says so.** The next attempt starts from the held fix. When a fix stays held, the run and the pull request say a fix was made and what holds it, never that no change was made. A failing test's output now keeps the failing tests and their errors. See [Your first run](/getting-started/first-run#before-a-ci-fix-is-pushed). ([coderhelm-platform#1078](https://github.com/CoderHelm/coderhelm-platform/pull/1078))

## December 10, 2026: For you puts the one thing to do first on top

- **Up next.** The page opens on one thing to do, with its button and the reason it comes first. Everything else that is your move follows in four groups: answer CoderHelm, fix your pull requests, review for others, and decide on a security finding. Each row has one button, and the rest is in its menu.
- **One count.** The sentence under the title, the rows and the number in the menu are the same count. Plans waiting for an OK and security findings only a person can settle are in it, and a row never shows in two places.
- **Beside it:** what CoderHelm is doing for you and the step it is on, then your sprint, with one offer for the tickets CoderHelm can do. A run stopped for another reason, such as the team's token limit, says it is paused and why.
- **The same words as Navigator.** A ticket in QA counts as in review on both pages, and both count the working days left.
- **How big a review is.** A pull request you are asked to review says how many lines changed and about how long they take to read. Your own review time sits beside your team's, which names nobody.
- **Old things move aside.** What nobody has touched for over 30 days folds into **Snoozed and old**, with one button to put it all away. See [For you](/getting-started/for-you). ([coderhelm-platform#1070](https://github.com/CoderHelm/coderhelm-platform/pull/1070))

## December 10, 2026: Navigator says whether the sprint is on track, and what to decide

- **The answer first.** One sentence says how many tickets should finish by the end of the sprint and how many probably won't. Under it is the sum, so you can check it: what is done, plus the team's pace times the working days left. Press any number to see its tickets.
- **What to decide.** The next part is a short list of what needs a person: a blocked ticket, a review nobody picked up, work that should drop or wait. Each row names who has the turn and opens the exact ticket, pull request or run.
- **Every ticket is counted once.** The tickets are in one list by where they are now, with titles in full. The whole order is one click away, and so is the way back.
- **Mine is only yours.** On Mine, every count, decision and "needs a plan" comes from your own tickets. When two tickets change the same files, the decision says which goes first, and the files are under **Why**.
- **Work for a person stays with a person.** A ticket For you calls **Better for you**, such as security work, says so here too. It is not counted as missing a plan, and **Plan them** leaves it out.
- **It remembers your view.** It opens on Mine, or on Everyone if that is what you picked last. Switching sprints or boards always has a way back to your team's.
- **No false zero.** When finished tickets are not known yet, the page says so and gives no done count and no forecast. Until a Jira site has the newest CoderHelm app, "added since the sprint started" is left out. See [Navigator](/getting-started/navigator). ([coderhelm-platform#1071](https://github.com/CoderHelm/coderhelm-platform/pull/1071))

## December 10, 2026: a plan's section menu opens what you click

- **On this page opens the section.** On a plan, clicking Spec, Details or What done means opens that part if it is folded, brings it into view and highlights it for a moment, even on a short plan that has nothing to scroll. A link to one section opens it too.
- **File names in What done means read as code** instead of showing their backticks.

## December 10, 2026: Set the limits on one run from the Token limit page

- **Limits on one run**, under the monthly limits: how many tokens one run may use in all and in a day, and how long a pull request can go quiet before CoderHelm starts no new work on it by itself. Leave one empty for the default. Changing them leaves the monthly limits as they are. See [Token limits](/concepts/token-limits).

## December 10, 2026: Where tokens went shows any month, and what its dollars come from

- **Pick a period.** The Token limit page shows today, 7 days, this month, last month or an earlier month, and a month is compared with the same days of the one before. Today and 7 days are your own days. Months from before spend was recorded call by call show only their token total.
- **See how the dollars are worked out.** The total says it is an estimate from Anthropic's list prices and when they were last checked. **How this is worked out** lists every model's tokens, its price for each kind of token and its cost, down to the total.
- **Every row has a name.** Every kind of work has its own feature, so there is no more spend with no feature. The biggest features come first and the small ones fold into one line. The tickets and pull requests that spent most are listed by name and title, and open their run or review.
- **Daily limits are in reach.** Each feature's row under **Today** has a button with its daily limit, where an admin changes it. A feature that reached its limit says **Paused**, with **Resume today** beside it. See [Token limits](/concepts/token-limits). ([coderhelm-platform#1067](https://github.com/CoderHelm/coderhelm-platform/pull/1067))

## December 9, 2026: Risky tickets can be tried twice, and CoderHelm keeps the better attempt

- **The second attempt now starts.** Where your record shows the lighter model returning enough per dollar that two attempts on it beat one stronger attempt, a risky ticket is tried twice: each attempt is its own run on its own branch, with half of the earned budget and a different strategy. Together they never pass the earned budget or your limits.
- **Only the kept pull request is marked ready.** Both open as drafts labelled `coderhelm-attempt`. Once their checks have settled, CoderHelm keeps the one CI and people prefer, closes the other with one short line and deletes its branch, and the ticket gets one comment. If one attempt stops the other goes on alone.
- **The strategy board says what happened.** The two attempts line reads on or off, then the last pairs' results. Turning it off stops new pairs; one already running finishes. ([coderhelm-platform#1053](https://github.com/CoderHelm/coderhelm-platform/pull/1053))

## December 9, 2026: For you opens fast, and fills in Navigator's stuck work after

- **The page no longer waits on Navigator or on a slow Jira.** For you shows your pull requests, runs and sprint as soon as they are read; Navigator's stuck work, plans and security findings arrive a moment later, each into its own place, with a line saying what is still loading. A part that can't be read says so in a line instead of holding the page.
- **Jira answers are kept, with their age.** A sprint read a few minutes ago shows at once with "Jira as of 3 min ago, updating", then the page asks again. Changes in GitHub and Jira mark what is kept as old. A page that hasn't changed is read less often. ([coderhelm-platform#1037](https://github.com/CoderHelm/coderhelm-platform/pull/1037))

## December 9, 2026: Navigator shows your sprint, your own work first, and only real stuck work

- **One sprint, not every open one.** On a Jira project shared with other teams, Navigator no longer shows other teams' sprints, the next sprint's planning or tickets carried over for a long time. It shows the active sprint that holds your team's work, with a switcher when there is more than one, and a kanban board shows only its in-progress columns. If it cannot tell which sprint your tickets are in, it says so in one line and what to do. ([coderhelm-platform#1036](https://github.com/CoderHelm/coderhelm-platform/pull/1036))
- **It opens on Mine.** Your tickets, your pull requests and what waits on your review come first, with **Everyone** one click away for that visit. The forecast, the stuck work and the counts follow the view.
- **No more wall of ticket keys.** Tickets with no plan are one line with a count and **Plan them**, the keys sit behind **Show**, and each card has a small **No plan yet** tag.
- **Stuck means stuck.** Finished work, such as a merged pull request, a ticket done in Jira or a run that ended normally, is never listed, and every stuck row says the fact that makes it stuck.
- **Faster.** The page reads Jira alongside everything else, shows how old the Jira read is and has a Refresh button.

## December 7, 2026: the Pull requests overview says "Not available" when GitHub didn't return what a number is built from

- **No more "No review" for reviews CoderHelm never saw.** When GitHub refused a pull request's reviews, checks or branch rules, CoderHelm now reads them another way (GitHub's REST reads, only for pull requests that changed). When that fails too, Review health, the reviewed tile, the repo rows and CI on the first try say **Not available**, with how many repos and pull requests it is missing for and the GitHub App permission to add. It is never counted as zero or "No review", and it never makes a verdict Slipping or At risk. ([coderhelm-platform#1017](https://github.com/CoderHelm/coderhelm-platform/pull/1017))
- **Bots are bots.** Dependabot and GitHub's code scanning bot are no longer counted as people in the author split and the first review by a person.

## December 5, 2026: on a phone, the dashboard opens on what needs you

- **An Inbox of decisions.** On a phone the dashboard opens on **Inbox**: one row per thing only you can do, what blocks work first. CoderHelm's questions, tool calls and plans waiting for your approval, runs handed to a person, pull requests where it is your turn, and security findings that need a call. Each row says the ask in plain words ("Answer: should a gift card pay for shipping too?") and opens that exact item. **Snooze** puts a row aside for a few hours on that phone (a swipe to the left does the same); a row leaves for good once the thing is settled anywhere, the desktop included. ([dashboard #545](https://github.com/CoderHelm/coderhelm/pull/545))
- **Inbox, Runs, PRs, Chat and Menu.** The bottom bar is Inbox (the only count in the bar), Runs, Pull requests and Chat, then Menu. Security and Code review moved into the Menu sheet, which now starts with a search over every page and setting, keeps the desktop's groups in 54px rows, has a visible **Close**, and closes on the phone's Back. ([dashboard #545](https://github.com/CoderHelm/coderhelm/pull/545))
- **Done on one screen.** Answer a question with CoderHelm's suggested answers as large buttons and a reply box; approve or merge a pull request after its summary, checks and CoderHelm's verdict, with the merge confirmed in a sheet that names the branch and what still blocks it; and hand failing checks to CoderHelm with **Fix with CoderHelm**. Approving and merging open GitHub, except re-arming a stopped auto-merge, which is done here. ([dashboard #545](https://github.com/CoderHelm/coderhelm/pull/545))

## November 30, 2026: an approved database update says where it stands

- **Never "applied" on a refusal.** A database update CoderHelm applies after an approval now shows where it stands, from what AWS answered and what the next read saw: **Approved · waiting its turn**, **Approved · waiting for access**, **Approved · AWS refused**, **Sent to AWS · confirming**, and **Applied, confirmed** only once a read of the database no longer lists it. Before, a row could read "Applied by CoderHelm" while AWS had refused. ([coderhelm-platform #920](https://github.com/CoderHelm/coderhelm-platform/pull/920))
- **One step when the role lacks the permission.** When AWS refuses because CoderHelm's role in the account may not apply database maintenance, the row says so in plain words, keeps the approval, and offers **Allow database maintenance in AWS**: the role's update stack with database maintenance already on, for an AWS admin of that account to create. Once the role may, CoderHelm sends the approved update again by itself, with no new approval.
- **Plain words on the row.** The row's reference is AWS's own description of the action and its date instead of a bulletin number, and the summary no longer shows AWS's raw action name.

## November 23, 2026: the App map is rebuilt by itself after a release that finds more

- **No more maps stuck on an older release.** Each map now remembers which version of the map maker built it. When a release finds more (new kinds of screens, a newer Floorplan), the map is built again once, by itself, reading every file again, the next time the page is opened, even if no default branch moved. Meanwhile the page shows the map from before, saying it is being rebuilt with this release's improvements. A map made before used to keep its old content until someone pressed **Build the map again**. ([coderhelm-platform #819](https://github.com/CoderHelm/coderhelm-platform/pull/819), [dashboard #477](https://github.com/CoderHelm/coderhelm/pull/477))

## November 23, 2026: the App map opens on the whole system, with journeys and screens beside it

- **System, Parts and Code.** The map opens on one board of the whole system: the apps, the servers behind them, where they run and keep data, and the outside services they call, laid out to read at first sight beside the list, with outside services in one card that opens to each of them and a **More of the system** card for anything past what fits. Parts and Code are one click away. Cloud pieces that start or deploy code, like a thumbnail function behind a CDN, are drawn connected to the code they run. ([dashboard #475](https://github.com/CoderHelm/coderhelm/pull/475))
- **Journeys.** Type a few words to find a journey like signing in, and it plays on one board that stays put, its steps numbered on the cards and listed beside them, each with where it is in the code, linked to GitHub. Back and Next light one step at a time. A Chat answer that follows a journey opens it here. ([dashboard #475](https://github.com/CoderHelm/coderhelm/pull/475))
- **Screens by app.** Every screen, by app, signed-out screens first, then signed-in ones by area, with search. ([dashboard #475](https://github.com/CoderHelm/coderhelm/pull/475))
- **Found in code, or inferred.** Lines joined by a name, an env var or infrastructure code are dashed, with a key. ([dashboard #475](https://github.com/CoderHelm/coderhelm/pull/475))

## November 23, 2026: the App map opens quickly, goes full screen, and keeps its title off the cards

- **Opens in about a second, at any size.** The page reads the map straight from your install's storage, written once when the map is built, and asks the API only for Recent work and Health. A large map used to take 18 to 30 seconds per visit and sometimes never loaded. ([coderhelm-platform #809](https://github.com/CoderHelm/coderhelm-platform/pull/809), [dashboard #473](https://github.com/CoderHelm/coderhelm/pull/473))
- **Large parts open at once.** A part with hundreds of files no longer freezes the page when opened: it opens as smaller parts, one per folder, at most about 30 cards each. Lines for code imports start hidden (the map's **Connection types** menu turns them on), and the map is laid out in the background, off the page's own work. ([dashboard #473](https://github.com/CoderHelm/coderhelm/pull/473))
- **Never stuck loading.** While it loads, the page says so; a read that takes longer than 20 seconds shows **Try again** instead of an endless placeholder. ([dashboard #473](https://github.com/CoderHelm/coderhelm/pull/473))
- **Full screen works.** A **Full screen** button under the map's zoom buttons puts the map on the whole screen; Esc comes back. ([dashboard #473](https://github.com/CoderHelm/coderhelm/pull/473))
- **The title is above the map.** The name and description of what the map shows sit above it, following the part you open, and never cover a card. ([dashboard #473](https://github.com/CoderHelm/coderhelm/pull/473))
- **In everyone's menu.** Every role that can read the map, viewers included, has **App map** in the menu. ([dashboard #473](https://github.com/CoderHelm/coderhelm/pull/473))

## November 22, 2026: the App map, easier to find and to follow

- **Its own place in the menu.** App map is in the menu beside Chat and Knowledge (and in Cmd+K search), no longer a tab under Insights. ([dashboard #470](https://github.com/CoderHelm/coderhelm/pull/470))
- **One build at a time.** Pressing **Build the map again** while a build is queued or running no longer starts another: the page shows the build that is running instead, and the button is hidden until it is done. ([coderhelm-platform #805](https://github.com/CoderHelm/coderhelm-platform/pull/805), [dashboard #470](https://github.com/CoderHelm/coderhelm/pull/470))
- **A building page that says what is happening.** The steps in order with the one it is on, when it started, how long a map of your number of repositories usually takes, and what the map will be. If a build stops, the page says at which step, with one **Try again**. With a map there, it says when it was built and from how many repositories. ([coderhelm-platform #805](https://github.com/CoderHelm/coderhelm-platform/pull/805), [dashboard #470](https://github.com/CoderHelm/coderhelm/pull/470))
- **A cleaner layout.** Lines keep clear of the cards they don't join, and lines meeting one card are spaced apart. ([dashboard #470](https://github.com/CoderHelm/coderhelm/pull/470))

## November 22, 2026: Chat and the App map as one

- **Chat reads the app map.** When your team has an app map, a question about how the app fits together ("what happens when someone books a slip?", "what calls this endpoint?", "what's behind this screen?") starts from the map and reads the code only for exact lines, with the map cited like any source. With no map yet, Chat says so in one line and answers from the code. ([coderhelm-platform #803](https://github.com/CoderHelm/coderhelm-platform/pull/803), [dashboard #469](https://github.com/CoderHelm/coderhelm/pull/469))
- **A mini map under the answer.** An answer that used the map shows the parts it involves as a small map, drawn by the same sandboxed viewer as the App map page, with **Open in App map** to see them on the whole map. ([coderhelm-platform #803](https://github.com/CoderHelm/coderhelm-platform/pull/803), [dashboard #469](https://github.com/CoderHelm/coderhelm/pull/469))
- **One place to ask.** The App map page's Ask box now asks Chat, so its questions are kept with your chats (**Continue in Chat**), and **Ask about this** on a part starts a chat about it. ([dashboard #469](https://github.com/CoderHelm/coderhelm/pull/469))
- **AI tools read the map.** Tools connected through /mcp get `map_overview`, `map_find`, `map_part`, `map_screen` and `map_file`, read-only under `code:read`, over your team's own map. ([coderhelm-platform #803](https://github.com/CoderHelm/coderhelm-platform/pull/803))

## November 22, 2026: require single sign-on

- **Require single sign-on.** In **Settings, Sign-in rules**, the owner can make the team's own identity provider (on a self-hosted install, the organization's) the only way in: its Okta, or its own Microsoft Entra tenant. It turns on only when the provider is on, every email domain is verified, and the owner's own session signed in with it. While it is on there is no way around it: password, Google, GitHub, other Microsoft accounts and the other provider are refused for everyone, the owner included, and sessions from them end at once; your other teams are not affected. If the provider is down, recovery is outside the product: CoderHelm support turns the rule off after verifying an owner out of band (self-hosted: a recovery script run with the install's AWS credentials), logged and emailed to every owner. Members who haven't linked get a one-time link from an admin, good once for 72 hours and only for their own verified email; nothing is ever linked by email. Sessions and app connections from before the rule stay ended even after it is turned off. API and knowledge keys follow their maker: suspended while the maker isn't linked, back once they link. ([coderhelm-platform #797](https://github.com/CoderHelm/coderhelm-platform/pull/797), [dashboard #465](https://github.com/CoderHelm/coderhelm/pull/465))
- **Microsoft Entra for a team.** A team can record its own Microsoft tenant, test it as the owner, and have members link their work accounts in **Settings, Security**. Only that tenant's accounts count for it. ([coderhelm-platform #797](https://github.com/CoderHelm/coderhelm-platform/pull/797), [dashboard #465](https://github.com/CoderHelm/coderhelm/pull/465))

## November 21, 2026: plans tell the truth about the work

- **A task's state follows its runs and pull requests.** Filing a task's ticket no longer marks it done, and a plan is done only when every task merged or was dropped. Each task is Draft, Queued, Working, Needs you, Failed (with its reason), In review, Merged or Dropped, and lists every attempt with its cost. Runs started from a plan task now name their plan and task, and plans made before this are linked to their runs and read again the first time they open. ([platform #800](https://github.com/CoderHelm/coderhelm-platform/pull/800), [dashboard #467](https://github.com/CoderHelm/coderhelm/pull/467))
- **Approving one task never ends the plan.** The plan runs with its approved tasks and stays open: the drafts left keep their buttons and are listed under Needs you. Approve and start shows the expected runs and cost range first, Retry and Start now ask with the cost, and every way of starting work checks the run budget. ([platform #800](https://github.com/CoderHelm/coderhelm-platform/pull/800), [dashboard #467](https://github.com/CoderHelm/coderhelm/pull/467))
- **The plan page in the order you need it.** The goal and a count line come first, then a Needs you strip with each exact ask and its button, the success criteria with their evidence, and the tasks with their pull requests as chips coloured by checks and review, attempts, cost and marks for changes after approval. The spec folds below once the plan runs. The plans list shows each plan's progress by state, what needs you and its cost, and Active counts the plans that are really running. ([dashboard #467](https://github.com/CoderHelm/coderhelm/pull/467))

## November 21, 2026: the app map

- **App map: how your app fits together, in plain words.** A new page under **Insights** shows every part of your app across all your repositories, the screens and what is behind each one, web requests matched to the endpoints that answer them across repositories, and the outside services each part uses. It is made with the open-source [Floorplan](https://github.com/haydenschmitty/floorplan) project (MIT): CoderHelm runs a pinned Floorplan release in its code sandbox, does its writing jobs with your team's model (recorded under App map in Analytics) and shows Floorplan's viewer in a sandboxed frame. **Recent work** adds CoderHelm's runs of the last two weeks and **Health** its open security, infrastructure, log and alert findings, in the map's own panels. **Ask** answers a question about the map in numbered steps with the parts involved. After each push only new or changed files are described again. ([#799](https://github.com/CoderHelm/coderhelm-platform/pull/799), [dashboard #468](https://github.com/CoderHelm/coderhelm/pull/468))

## November 19, 2026: sign in with Microsoft and Okta

- **Sign in with Microsoft.** Work, school and personal Microsoft accounts can sign in, on CoderHelm's cloud and on self-hosted installs that add their own Entra app registration. CoderHelm checks Microsoft's signature, the account's own tenant, the nonce and the expiry, and takes the email only when Microsoft says its domain is verified. The button shows only where it is set up. ([#793](https://github.com/CoderHelm/coderhelm-platform/pull/793), [dashboard #463](https://github.com/CoderHelm/coderhelm/pull/463))
- **Sign in with your team's Okta.** In **Settings, Sign-in rules**, an admin enters the Okta domain, client ID and secret (kept encrypted), copies CoderHelm's sign-in redirect address into Okta, runs **Test sign-in**, and on CoderHelm's cloud proves each email domain with a DNS TXT record before turning it on. Each member then links their own Okta account in **Settings, Security**, from a sign-in they started another way, and chooses **Continue with Okta** with their work email after that. Okta signs in only the member who linked that Okta account, never anyone matched by email. On CoderHelm's cloud the session stays on that team; on a self-hosted install only the owner can turn Okta on. Two-factor sign-in is asked for after Microsoft and Okta, as after Google and GitHub. ([#793](https://github.com/CoderHelm/coderhelm-platform/pull/793), [dashboard #463](https://github.com/CoderHelm/coderhelm/pull/463))

## November 19, 2026: read-only permissions arrive with the release

- **New read-only permissions arrive with the release, with no alert.** On an install's own AWS account, each release update now adds that release's read-only permissions to the CoderHelmLogReader role by itself, with the AWS switches as the install has them, so nobody has to update anything and the AWS page says it updates with the release. Other AWS accounts show the update quietly on the AWS page with its one-click link; CoderHelm no longer sends a notification about read-only permissions. Existing installs update their access stack once to get this. ([#789](https://github.com/CoderHelm/coderhelm-platform/pull/789), [dashboard #461](https://github.com/CoderHelm/coderhelm/pull/461))
- **A ticket that keeps failing stops restarting by itself.** After 3 failed runs in a row, a ticket event that leaves the ticket unchanged starts no further run. A content change, Retry, a command, or a person adding the trigger label or assigning CoderHelm on GitHub or Jira still starts one. ([#773](https://github.com/CoderHelm/coderhelm-platform/pull/773))

## November 19, 2026: ticket lookups for moved teams, merged work never rebuilt

- **Ticket lookups in chat for teams that run their own CoderHelm.** When a team moved from CoderHelm's cloud to its own install, the Jira app could no longer send CoderHelm its new links, so chat couldn't look up tickets. Those registrations are now accepted through the team's install link, checked against the site's secret, and the install copies the new links by itself. When the Jira app refuses a request, CoderHelm now records its reason. ([#788](https://github.com/CoderHelm/coderhelm-platform/pull/788))
- **A deploy label's workflow is part of the preview.** A pull request no longer leaves draft while the workflow its deploy label starts is still running. The description quotes how that workflow ended, a backend-only change still has a time limit on its wait, and the merge gate never adds a deploy label again on a commit the preview already ran. ([#705](https://github.com/CoderHelm/coderhelm-platform/pull/705))
- **No second run on a ticket whose pull request already merged.** Before a run builds anything, CoderHelm checks the ticket's merged pull requests the same way it checks open ones: work that is already merged is not rebuilt, and work that is partly merged builds only the rest. An answer on the ticket keeps that check. ([#706](https://github.com/CoderHelm/coderhelm-platform/pull/706))
- **Before and After from the end-to-end screenshots.** CoderHelm's pull requests show a Before and After pair from the screenshots their end-to-end run already took, read from the test reports CoderHelm already parses. ([#707](https://github.com/CoderHelm/coderhelm-platform/pull/707))

## November 18, 2026: chat knows Jira is connected

- **Chat knows Jira is connected, and missing Jira links repair themselves.** Chat, the Integrations page and runs now share one check for whether Jira is connected, so chat never says Jira isn't connected when it is. When the Jira app gains a link in an update, or a site is missing one, CoderHelm asks the app to send its links again and existing installs copy them on their own, with nobody re-saving settings. Until a link is back, chat names exactly what is missing and answers from the tickets CoderHelm's runs already know. ([#786](https://github.com/CoderHelm/coderhelm-platform/pull/786))

## November 18, 2026: approved pull requests merge, conflicts and all

- **Approved pull requests merge, conflicts and all.** When a pull request CoderHelm is set to merge falls behind or conflicts with its base, CoderHelm merges the base in itself, checks the pull request's own change is unchanged, reviews the new commit and carries on. An approval GitHub still counts is counted, the merge is checked again every 15 minutes while it waits, and a wait always says what is missing: whose approval, dismissed by which commit, and how many the branch needs. ([#783](https://github.com/CoderHelm/coderhelm-platform/pull/783))

## November 18, 2026: a code map per repository, criteria traced to proof, and reads as your own role

- **A code map per repository, kept current.** CoderHelm keeps a summary of each repository: architecture, stack, how to build and test, conventions and how its parts depend on each other, each part stamped with the commit it describes. Only the parts a change touches are rebuilt, and the planner and coder start from it instead of exploring the repository again. ([#780](https://github.com/CoderHelm/coderhelm-platform/pull/780))
- **Every criterion traced to its code, tests and proof.** The pull request description shows each acceptance criterion with the code changed for it, the tests that cover it and the proof result, rebuilt on every push. A criterion with no code, test or proof starts a fix round like any other open item. ([#780](https://github.com/CoderHelm/coderhelm-platform/pull/780))
- **Checklists for risky changes.** A plan that touches infrastructure, CI, permissions, data, performance or monitoring answers a short checklist for that area (rollout and rollback, environments, permissions, cost, limits, monitoring, migration safety, compatibility), each answer with its source. ([#780](https://github.com/CoderHelm/coderhelm-platform/pull/780))
- **An approval after a merge from the base keeps its review.** When a pull request's own change is unchanged and CoderHelm approves it again, the approval carries the earlier review in full, and tidying older reviews never hides the review an approval rests on. ([#781](https://github.com/CoderHelm/coderhelm-platform/pull/781))
- **Reads of your AWS account always use your read-only role.** On an install in the same account it reads, CoderHelm now reads logs, metrics and firewall data as CoderHelmLogReader too, so a run and its access check can't disagree, and a run never waits twice for the same access. ([#782](https://github.com/CoderHelm/coderhelm-platform/pull/782))

## November 18, 2026: one run per ticket, runs that finish, and tickets proven on the preview

- **One ticket, one run.** Every trigger, from Jira, a GitHub issue, a plan task or an alert, claims the ticket before anything starts, and an issue CoderHelm opens for a ticket points back to it. A second trigger for a ticket already being worked starts nothing, so one ticket gets one pull request. ([#778](https://github.com/CoderHelm/coderhelm-platform/pull/778))
- **Runs finish instead of handing work back.** The fixed limit on continuations is gone: each continuation names what it still has to close, and the run goes on while it closes something. When progress stops, the pull request ships with what is left listed, and a red check afterwards still starts a fix round. ([#778](https://github.com/CoderHelm/coderhelm-platform/pull/778))
- **The ticket is proven on the preview.** A criterion about what the server sends, such as content without JavaScript, is checked against the preview's own HTML and the base's before the pull request is ready. A test that can't run because its install failed is reported as not run, never as failing, and a test that fails or proves nothing holds the draft. ([#778](https://github.com/CoderHelm/coderhelm-platform/pull/778))
- **Sharper plans.** Plan checks list each gap once, never put what the ticket asks for out of scope, and treat a broken value with a working one beside it in our own pipeline as a code fix, not a change for someone else. ([#778](https://github.com/CoderHelm/coderhelm-platform/pull/778))

## November 18, 2026: runtime vulnerabilities, and alarm runs that read the firewall themselves

- **Vulnerabilities in the language runtime, not only its libraries.** CoderHelm reads which Java (and Node, Python and Go) a team runs from Dockerfile images, version files, build settings, CI setup steps and Lambda declarations, and which Java packages are installed on its servers. Java versions are matched against the runtime's own advisories, so a JDK bug like CVE-2026-114938 becomes a finding: a pull request to the fixed version when one is published, otherwise a rebuild or the advisory's mitigation flag. When a bug needs a particular CPU, each server's instance type says whether it is exposed. ([#775](https://github.com/CoderHelm/coderhelm-platform/pull/775))
- **Alarm runs read the firewall data themselves.** Runs read any CloudWatch metric the AWS role allows, WAF included, and read a WAF rule's sampled requests and log files directly, without Athena. A run whose only blocker is a read the role doesn't allow yet waits, shows one setup item, and starts again by itself once the role allows it, instead of handing the work to a person. ([#776](https://github.com/CoderHelm/coderhelm-platform/pull/776), [#454](https://github.com/CoderHelm/coderhelm/pull/454))

## November 18, 2026: previews found wherever your host publishes them

- **Previews are found wherever they are published.** CoderHelm reads the head commit's deployments, deploy statuses, preview checks and bot comments, then the description and your address template. Only what belongs to the head commit counts first, and the changed app's preview is picked in a monorepo. It waits at most an hour for a preview that is still building, and reports a failed one with where it read it. ([#772](https://github.com/CoderHelm/coderhelm-platform/pull/772))
- **Protected previews.** **Settings**, **Repositories**, **Preview access** holds the preview's address when nothing publishes it, and one sealed secret: a header, a query parameter or a password. CoderHelm sends that secret only to the preview's own host. Details: [Pull request previews](/concepts/previews). ([#772](https://github.com/CoderHelm/coderhelm-platform/pull/772))

## November 17, 2026: tests that actually run, and plan dependents released by their own ticket

- **Tests actually run.** Workspace packages install from the workspace root with CI's own job, cached install and pinned versions, and a failed install says why. Test runs that don't fit in a step get a fresh step of their own instead of being skipped, more CI test commands are read, and the run page and pull request say how many tests ran with and without the change. ([#769](https://github.com/CoderHelm/coderhelm-platform/pull/769))
- **A merged plan task releases its own dependents.** The task is found through its ticket's plan link, or by the ticket recorded on its own task row, so a Jira task releases its dependents and an issue number in another repository can never release the wrong ones. ([#719](https://github.com/CoderHelm/coderhelm-platform/pull/719))

## November 17, 2026: criteria proven both ways, a reviewer that converges, reproduce first

- **Each ticket criterion is proven both ways.** The plan maps every acceptance criterion to an end-to-end test of the page it names, and before the pull request is called done each test is run on staging (it must fail) and on the preview (it must pass); a test that passes on both goes back to the coder. Near-identical helpers added in one change are caught. ([#766](https://github.com/CoderHelm/coderhelm-platform/pull/766))
- **A reviewer that converges.** Each finding gets one verdict; everything is raised in the first review; a blocking finding must name its file, line, the existing code and the change wanted; a finding doesn't move to the next file, ask for the opposite of an earlier request, or block after CoderHelm's own fix rounds deferred it; a person's answer is never called out of scope. Once the criteria are proven and CI is green, the review approves with notes, and the posted review follows every new commit. ([#765](https://github.com/CoderHelm/coderhelm-platform/pull/765))
- **Reproduce before planning.** A bug plan quotes the ticket's real names, the command run on the base and its output, and the line where the code goes wrong, and fixes the mechanism that line belongs to. A change much wider than the records the ticket names is flagged, tests must fail on the base before they count, questions are answered by a lookup first, and a person's answer moves work into scope. ([#768](https://github.com/CoderHelm/coderhelm-platform/pull/768))
- **New AWS reads reach every team.** The read-only role is one template with named read groups shipped with each release; when a team's role is older than the release or lacks a read a feature needs, Settings shows one item with a one-click CloudFormation update, and runs carry on instead of asking. ([#764](https://github.com/CoderHelm/coderhelm-platform/pull/764))

## November 17, 2026: checked pushes, scope held, and tidy reviews

- **A fix is pushed only after its own checks pass.** Before every push CoderHelm runs the type check, lint and tests of the package that owns each changed file, the whole unit suite when shared code changes. A red result is not pushed; a check that can't run is marked unverified in the commit. Commit messages are checked against their diff, a revert takes its tests with it, and after two fixes for the same failing test CoderHelm stops and names the test and its error instead of rolling the branch back. ([#760](https://github.com/CoderHelm/coderhelm-platform/pull/760))
- **Scope is decided once and held.** Every plan says what is out of scope and why; the run records it before any code, and code or tests brought back against it are fixed in the next round unless a criterion or a person's answer moves it. Open product questions become decided defaults, and the description is rebuilt from the head on every push: no stale history, no claims the diff contradicts, and a length that fits the change. ([#762](https://github.com/CoderHelm/coderhelm-platform/pull/762))
- **Reviews and threads stay tidy.** After a push, merge or close, CoderHelm's older reviews shrink to one line, its threads whose finding no longer holds (checks now pass, the code is gone) are resolved and hidden, and new reviews show only the verdict and what holds the merge, with the rest folded. A person's review or thread is never touched. ([#761](https://github.com/CoderHelm/coderhelm-platform/pull/761))

## November 17, 2026: red checks reproduced first, and a reviewer that reads only the change

- **A red check is reproduced before it is blamed or reverted.** When an end-to-end test fails, CoderHelm runs it against staging and the preview and records both. It reverts its own work only when that record shows the change caused the failure, and when the test fails on staging too it fixes the test on the branch. The fixer reads the failure's test name, error and screenshot, and the description drops "CI is failing" and revert lines once they stop being true. ([#754](https://github.com/CoderHelm/coderhelm-platform/pull/754))
- **The reviewer reads only the pull request's own change.** After main is merged in, files the merge brought are no longer reviewed or called unrelated. A passing end-to-end run whose report shows a page's test ids counts as a probe, and when one is missing the reviewer probes the page itself instead of blocking. Failing checks are compared test by test with main before anything is called pre-existing, and a review that asks for a test sends it to the coder as work, with how to test scripts and CI. ([#758](https://github.com/CoderHelm/coderhelm-platform/pull/758))

## November 17, 2026: tests built from the live page, and WAF alarms that read their evidence

- **Tests against outside pages are built from the live page.** Before CoderHelm writes or keeps a selector for a vendor page, it probes that page and records each test id's state and what clicking it brings up, and the PR quotes the probe. A test branch that no recorded run has taken is labelled unverified until the page can take it and it has run. Changes that only reformat a file are put back. ([#755](https://github.com/CoderHelm/coderhelm-platform/pull/755))
- **WAF alarms read their own evidence.** The read-only AWS role gains a scoped WAF policy, and an alarm run reads the requests its rule matched, including WAF logs kept in S3 through one bounded Athena query, before it plans the fix. When the role is missing those reads, the install shows one setup item with a one-line update, and the run carries on instead of asking a question. ([#757](https://github.com/CoderHelm/coderhelm-platform/pull/757))

## November 17, 2026: short replies, review rounds that agree, and red checks reproduced first

- **Short, plain replies on pull requests and tickets.** CoderHelm answers the newest comment in one line, with no quote, no "replying to" header, no repeated request, at most one mention, and never a link to the thread it is posted on. A branch update reads like `Merged main in (15401ad).` Every comment goes through the same check before it is posted. ([#752](https://github.com/CoderHelm/coderhelm-platform/pull/752))
- **Review rounds and planned work agree.** Work a review took out is not built again unless an acceptance criterion asks for it, and then the reply says which criterion. A fix round that answered its gaps with lookups or checks is judged on what it found, and the test environment comes from the CI job that tests the files being changed. ([#753](https://github.com/CoderHelm/coderhelm-platform/pull/753))

## November 17, 2026: the coder makes the smallest change

- **The coder makes the smallest change the ticket asks for.** Before planning, it searches the repository for the ticket's own names and reads what it extends. The plan must say what it reuses, what must not change, what to measure first and how it proves the work. A plan or diff is sent back when it adds a structure next to an existing one, deletes or replaces stored data the ticket never asked to touch, adds reporting nobody asked for, or changes a test to match an outside page when the product should change. The reviewer flags the same things. ([#742](https://github.com/CoderHelm/coderhelm-platform/pull/742))
- **Tests install once per run.** The test environment is installed on the first build and restored for every later build and the proof step, so fix rounds start faster. ([#742](https://github.com/CoderHelm/coderhelm-platform/pull/742))

## November 16, 2026 (after midnight): ticket answers, short descriptions and what a run waits on

- **Short, true pull request descriptions.** Descriptions follow Problem, Changes, Risk and Verification, drop items the latest checks have settled, and CoderHelm's commits are squashed into a few logical ones with the real ticket key. A person's commits are never rewritten. ([#737](https://github.com/CoderHelm/coderhelm-platform/pull/737))
- **Answers on the ticket decide the work.** Every answer and instruction on a ticket, from any run, is applied before planning and building, and an answered item is never listed as pending. Linked tickets' acceptance criteria are part of the plan and are checked before a pull request is ready. ([#744](https://github.com/CoderHelm/coderhelm-platform/pull/744))
- **The run page says what it is waiting on.** A line at the top names what a run waits on, and a preview block shows the preview link, its checks and screenshots. ([#438](https://github.com/CoderHelm/coderhelm/pull/438))

## November 16, 2026 (late night): previews, kept work, clean reviews and deploys followed

- **Web changes are proven on a preview.** CoderHelm reads the repository's workflows, starts the preview, runs the end-to-end tests for the changed area, captures the changed pages at desktop and phone width, and requires an end-to-end test for a visible change. Pull requests and run pages say in one line what they are waiting on. ([#734](https://github.com/CoderHelm/coderhelm-platform/pull/734))
- **CoderHelm's own limits never hand work to a person.** A security update with red CI keeps every green bump, notes the failing ones and marks the pull request ready; a long wait is retried instead of becoming a person's to-do; holds name a person only for an approval, a credential, access or a data-destroying change. Related packages move together. ([#739](https://github.com/CoderHelm/coderhelm-platform/pull/739))
- **A person's work on a pull request is kept.** CoderHelm never commits a change that undoes lines a person wrote; it keeps their version and asks in one note. Reverts touch only CoderHelm's own files, edits stay inside the plan, fix rounds edit the branch instead of restoring and rebuilding, and edit-then-undo commits are folded away. ([#743](https://github.com/CoderHelm/coderhelm-platform/pull/743))
- **One current review per pull request.** When CoderHelm reviews again, its earlier reviews shrink to one line, their comments are hidden as outdated, settled threads are resolved, and an old request for changes is dismissed. A person's review or unanswered reply is never touched. ([#746](https://github.com/CoderHelm/coderhelm-platform/pull/746))
- **Every merge is followed to its deploy.** Whoever merges a CoderHelm pull request, CoderHelm watches the staging deploy the change actually triggers, then prepares production by the repository's own path (for example its release tag), and says the result in one line. ([#748](https://github.com/CoderHelm/coderhelm-platform/pull/748))
- **Clearer alert cards and WAF evidence.** An alarm no rule names says so and links to add a rule; fix runs for firewall alarms start with a summary of the matching requests. ([#741](https://github.com/CoderHelm/coderhelm-platform/pull/741))

## November 16, 2026 (night): previews, honest descriptions and no hand-offs

- **Held pull requests are looked at again right after an update.** A hold decided by older code is re-decided on the next sweep, a sweep skipped for the GitHub request allowance runs again when it refills, and held drafts are checked first. ([#733](https://github.com/CoderHelm/coderhelm-platform/pull/733))
- **End-to-end results are read, not handed to a person.** CoderHelm reads results from checks, workflow runs, the pull request comment or the published report, and a missing GitHub permission is shown once for the install instead of on each pull request. ([#735](https://github.com/CoderHelm/coderhelm-platform/pull/735))

## November 16, 2026 (evening): CoderHelm proves web changes and keeps quiet

- **"What needs my answer?" covers everything waiting on you.** In any words, chat checks run questions, CoderHelm pull requests on your tickets, your Jira tickets and mentions, and GitHub reviews and failing checks, grouped by urgency with a link and what to do. ([#729](https://github.com/CoderHelm/coderhelm-platform/pull/729), [#436](https://github.com/CoderHelm/coderhelm/pull/436))
- **Read-only commands run instead of being refused.** A read-only curl or wget goes through CoderHelm's safe page check, setup chains run as one build, git history reads use CoderHelm's own tools, and anything still refused names what to use instead. Missing programs are noted once instead of retried. ([#732](https://github.com/CoderHelm/coderhelm-platform/pull/732))
- **One short status comment per pull request.** CoderHelm keeps a single status comment, edited in place, posts only when a person must act, writes it in a few plain lines, and hides its own older status comments as outdated. ([#736](https://github.com/CoderHelm/coderhelm-platform/pull/736))
- **The run log shows every command.** Refused or failed steps show the full command and the reason as they happen. ([#439](https://github.com/CoderHelm/coderhelm/pull/439))

## November 16, 2026 (afternoon): Knowledge search tabs, deleting many chats, and cleaner dialogs

- **Knowledge search tabs search right away.** Picking Code, Work, Logs or another base on the Knowledge page runs your search there at once and keeps what you typed; "Search Code" in a base's panel does the same. The last results stay on screen while new ones load. ([#433](https://github.com/CoderHelm/coderhelm/pull/433))
- **Delete several chats at once.** Choose Select in the chat list (or Shift-click a chat), tick the chats, and delete them together after one confirmation. Only your own chats can be selected. ([#434](https://github.com/CoderHelm/coderhelm/pull/434), [#728](https://github.com/CoderHelm/coderhelm-platform/pull/728))
- **Confirm dialogs without the empty band.** Yes or no questions no longer show an empty section between two lines, and on a phone they open as a short panel at the bottom. ([#434](https://github.com/CoderHelm/coderhelm/pull/434))
- **Everyone moved from hosted can get in.** A GitHub sign-in lands on the person's existing account instead of a second one made from their GitHub name, and people invited before the move get their invite from the install through "Forgot password" or "Send set-up emails to all". Refused sign-ins are logged by cause. ([#730](https://github.com/CoderHelm/coderhelm-platform/pull/730))

## November 16, 2026 (evening): set-up and reset emails reach people moved from hosted

- **Every install admin can send set-up emails.** The email relay now lists all of an install's owners and admins, including people copied over from hosted CoderHelm, and keeps that list in step when roles change. Sending a set-up email again no longer fails with "Something went wrong on our side"; if a send is refused, the page says why and what to do. ([#727](https://github.com/CoderHelm/coderhelm-platform/pull/727))
- **Unfinished sign-ups can start over.** Someone whose sign-up was never confirmed gets the set-up email from "Forgot password", and signing up again replaces the unconfirmed sign-up so the new password works. They land on their existing account. ([#727](https://github.com/CoderHelm/coderhelm-platform/pull/727))
- **Verification and reset codes use the install's own email.** The codes go out in the install's template instead of the plain default text. ([#727](https://github.com/CoderHelm/coderhelm-platform/pull/727))

## November 16, 2026 (later): CoderHelm finishes its own review findings

- **A finding answered with proof is reviewed again and closed.** When a fix round answers a review finding by running the checks on the latest commit instead of changing code, CoderHelm's reviewer looks at that same commit again with the round's evidence, and closes the finding when the proof holds. ([#726](https://github.com/CoderHelm/coderhelm-platform/pull/726))
- **Running out of time is never a reason to stop.** A check a step had no time to start is owed to the next step and runs first there; it no longer counts against the finding or hands the pull request to a person. ([#726](https://github.com/CoderHelm/coderhelm-platform/pull/726))
- **Pull requests end ready for review.** Anything truly left over after every approach is listed as CoderHelm's note on the pull request, which is marked ready instead of held as a draft. Pull requests already held this way recover on their own. ([#726](https://github.com/CoderHelm/coderhelm-platform/pull/726))

## November 16, 2026: plans that survive a cut answer, rebuilt descriptions, and a calmer update

- **A cut plan never replaces a good one.** When a plan revision runs out of room, CoderHelm continues it or repairs the missing part instead of throwing the plan away, so a run no longer fails with an empty plan. ([#720](https://github.com/CoderHelm/coderhelm-platform/pull/720))
- **Older pull request descriptions are rebuilt.** Open pull requests written by an earlier description writer, security fixes included, are rewritten fresh a few at a time, keeping their Closes and Fixes lines. ([#715](https://github.com/CoderHelm/coderhelm-platform/pull/715), [#720](https://github.com/CoderHelm/coderhelm-platform/pull/720))
- **Updates wait out a busy AWS.** When AWS turns calls away before an update has changed anything, the update waits and tries again by itself instead of asking you to press Update again. ([#722](https://github.com/CoderHelm/coderhelm-platform/pull/722))
- **The run page's Overview tab opens the Overview,** even on a run that is still planning. ([#429](https://github.com/CoderHelm/coderhelm/pull/429))
- **The team's bases as one overview.** Knowledge shows the six built-in bases on one screen with their numbers, one search across them, and each base's details in a side panel. ([#430](https://github.com/CoderHelm/coderhelm/pull/430))

## November 15, 2026: Atlassian as one connection, infrastructure that follows AWS, and the team's bases

- **Atlassian is one connection.** Jira, Confluence and Atlassian's own agent tools are one row under **Settings**, **Integrations**, with a status for each part. Sign-in follows what Atlassian's server publishes, and when Atlassian's sign-in page is failing, CoderHelm says so instead of sending you to an error page. Existing connections keep working with nothing to reconnect. See [Connect Atlassian](/getting-started/atlassian). ([#713](https://github.com/CoderHelm/coderhelm-platform/pull/713), [#427](https://github.com/CoderHelm/coderhelm/pull/427))
- **The Jira app is Jira only.** It no longer asks for Confluence access, so this is the last update that needs a site admin for a long time. Accept it in **Atlassian Administration**: **Apps**, **Sites**, your site, **Connected apps**, **Coderhelm**, **View app details**, **Update**. ([#713](https://github.com/CoderHelm/coderhelm-platform/pull/713))
- **Infrastructure findings follow live AWS.** Resources that are gone close as removed, fixes that are running close as fixed, and duplicates merge. Every pending RDS and Aurora action shows. Opening the page reads AWS again when the last read is more than five minutes old. ([#713](https://github.com/CoderHelm/coderhelm-platform/pull/713))
- **Approved updates in AWS.** A database update that has no code equivalent can be applied by CoderHelm after an admin approves it, in the next maintenance window or now, with the copy outside production first. It needs the new `ApplyMaintenance` parameter on the account's role. See [Infrastructure vulnerabilities](/getting-started/infrastructure-vulnerabilities#updates-coderhelm-applies-in-aws). ([#713](https://github.com/CoderHelm/coderhelm-platform/pull/713))
- **Log findings trace their repo.** The fix goes to the repo the error's own image, build files and code point at, without asking. Each sighting is judged against its own week: usual noise is counted quietly, something new is said once, and something new and critical or rising gets acted on. A burst of the same error costs one analysis. ([#713](https://github.com/CoderHelm/coderhelm-platform/pull/713))
- **Six built-in team bases.** Code, Work, Infrastructure, Logs, Security and Knowledge are ready with nothing to set up, each with its own readers. People in your GitHub organization can connect an AI tool as a reader without an account or a seat. See [Claude, Cursor and VS Code](/mcp#the-teams-bases). ([#713](https://github.com/CoderHelm/coderhelm-platform/pull/713), [#427](https://github.com/CoderHelm/coderhelm/pull/427))
- **Lower model spend on reviews.** Reviews are written on the lighter model measured against the strongest one, and the strongest model still checks every review. The part of the review prompt shared by every pull request in a repository is cached. A team can keep every review on the strongest model. See [The PR reviewer](/getting-started/reviewer#which-model-writes-reviews). ([#713](https://github.com/CoderHelm/coderhelm-platform/pull/713))

## November 15, 2026: pull request descriptions get a final review

- **A final review of every description.** Before CoderHelm posts or updates a pull request description, a last pass removes repeated lines, filler and raw ids, and keeps checks that are still running apart from results. ([#703](https://github.com/CoderHelm/coderhelm-platform/pull/703))
- **Your pull request template is followed.** When a repository has a template, its headings are the description's layout, in its order. ([#703](https://github.com/CoderHelm/coderhelm-platform/pull/703))
- **Runs always deliver the pull request.** A run that needs work outside the code still makes the change and opens the pull request. Only things a person must do are listed once, under **Needed from you**. ([#703](https://github.com/CoderHelm/coderhelm-platform/pull/703))
- **CoderHelm runs staging deploys itself** when the repository has a deploy workflow it can start or a label that starts one. ([#703](https://github.com/CoderHelm/coderhelm-platform/pull/703))
- **Every event stays inside its team.** An audit of every path an event takes (webhooks, live updates, queues, notifications, knowledge, caches) closed four places where data could reach the wrong team. ([#704](https://github.com/CoderHelm/coderhelm-platform/pull/704))

## November 15, 2026: AI tools read what the team knows, and the Connect page

- **AI tools read what Chat reads.** Claude, Cursor, VS Code and other MCP apps can now look up tickets, pull requests, runs, findings, AWS resources and code, as the person who connected them. See [Claude, Cursor and VS Code](/mcp). ([#699](https://github.com/CoderHelm/coderhelm-platform/pull/699))
- **The Connect page.** **AI tools**, beside Knowledge, gives your MCP address with a copy button, setup for each tool, example questions, the scopes and the tools you connected. ([#423](https://github.com/CoderHelm/coderhelm/pull/423))
- **Outside work is done by the run.** Reading workflow runs, page checks, a lint or the production release steps are CoderHelm's to do. A step reaches a person only when it truly needs one, such as a missing permission or credential. ([#700](https://github.com/CoderHelm/coderhelm-platform/pull/700))
- **Tool health.** A tool that fails is diagnosed once, retried where that helps, and set aside for ten minutes while the run takes another way. The failure is reported once on the run page. ([#700](https://github.com/CoderHelm/coderhelm-platform/pull/700))

## November 15, 2026: Chat lookups and replies that read the thread

- **Chat's lookups work again.** Runs, ticket and pull request lookups read correctly, and Chat says in its answer when a source it needed couldn't be read. ([#698](https://github.com/CoderHelm/coderhelm-platform/pull/698))
- **A calmer Chat page.** Lookups show short and live while Chat works, fold away when the answer starts, and a lookup Chat recovered from is a quiet row, not a red error. The page keeps your place while an answer streams. ([#422](https://github.com/CoderHelm/coderhelm/pull/422), [#415](https://github.com/CoderHelm/coderhelm/pull/415))
- **Threaded Jira replies.** When CoderHelm answers your Jira comment, the reply goes under it where your site allows, and always mentions you and quotes your comment. ([#693](https://github.com/CoderHelm/coderhelm-platform/pull/693))
- **Replies written from the conversation.** Every reply to a person on GitHub or Jira reads the thread, the ticket and the run's records, and says what it understood, what it did or the one thing it needs. ([#694](https://github.com/CoderHelm/coderhelm-platform/pull/694))
- **An older Jira app is shown.** When your site still runs an older Coderhelm Jira app, the dashboard says what it is missing and how to update. ([#696](https://github.com/CoderHelm/coderhelm-platform/pull/696), [#421](https://github.com/CoderHelm/coderhelm/pull/421))

## November 14, 2026: runs that finish their own work, auto rollback and the Activity tab

- **Comments that read the thread, and a gate for what reaches a person.** Nothing CoderHelm can do itself is handed to a person. ([#687](https://github.com/CoderHelm/coderhelm-platform/pull/687))
- **Runs finish their own review's fixes**, and descriptions and titles share one layout. ([#691](https://github.com/CoderHelm/coderhelm-platform/pull/691))
- **Auto rollback for self-hosted installs.** For 10 minutes after every update, CoderHelm watches the new release and rolls a failing one back by itself. See [Updates](/self-host/updates). ([#681](https://github.com/CoderHelm/coderhelm-platform/pull/681))
- **The Activity tab** on a run page tells the run's story in time order and is never blank. ([#680](https://github.com/CoderHelm/coderhelm-platform/pull/680), [#417](https://github.com/CoderHelm/coderhelm/pull/417))
- **Skills run on CoderHelm.** Steps written for a person's laptop, such as scripts and saving files, run in CoderHelm's sandbox, and a run lists the files it kept. ([#677](https://github.com/CoderHelm/coderhelm-platform/pull/677), [#416](https://github.com/CoderHelm/coderhelm/pull/416))
- **One status per product** on **Integrations**, worked out from every way your team reaches it. ([#672](https://github.com/CoderHelm/coderhelm-platform/pull/672), [#414](https://github.com/CoderHelm/coderhelm/pull/414))
- **Quarantined tests have a next step.** Each one shows its state, CoderHelm works the oldest first, and **Fix this test** or **Remove this test** is one click. ([#669](https://github.com/CoderHelm/coderhelm-platform/pull/669), [#413](https://github.com/CoderHelm/coderhelm/pull/413))
- **Dependency updates are proven.** Package families move together, the advisory count matches the package manager's audit, and a major version change says why it is safe. ([#671](https://github.com/CoderHelm/coderhelm-platform/pull/671))
- **GitHub's hourly limit is a wait, never a failure**, and runs get the budget before background sweeps. ([#673](https://github.com/CoderHelm/coderhelm-platform/pull/673))
- **A closed infrastructure fix pull request** says who closed it, and the fix is offered again. ([#666](https://github.com/CoderHelm/coderhelm-platform/pull/666), [#412](https://github.com/CoderHelm/coderhelm/pull/412))
- **Token use explained.** **Analytics** shows what a period's tokens were, which work and model used them, and a tokens per merged pull request that counts only merged work. ([#662](https://github.com/CoderHelm/coderhelm-platform/pull/662), [#411](https://github.com/CoderHelm/coderhelm/pull/411))

## November 13, 2026: runs that act like a senior engineer

- **Runs stay with the pull request** through review, merge and deploy, and learn from how their pull requests end. The **Learning** page shows a scorecard, the lessons with their evidence and what reviewers keep asking for. ([#654](https://github.com/CoderHelm/coderhelm-platform/pull/654), [#406](https://github.com/CoderHelm/coderhelm/pull/406))
- **Descriptions are built from the code on the head** and rebuilt whenever the head changes. ([#658](https://github.com/CoderHelm/coderhelm-platform/pull/658), [#665](https://github.com/CoderHelm/coderhelm-platform/pull/665), [#674](https://github.com/CoderHelm/coderhelm-platform/pull/674))
- **A comment on a ticket while a run works** is kept, acknowledged and acted on. ([#664](https://github.com/CoderHelm/coderhelm-platform/pull/664))
- **Log findings know when their error stopped**, and say so with the evidence instead of looking like a live emergency. ([#656](https://github.com/CoderHelm/coderhelm-platform/pull/656), [#408](https://github.com/CoderHelm/coderhelm/pull/408))
- **Infrastructure updates** are a pull request when the resource is in code, and a full runbook when it isn't. ([#658](https://github.com/CoderHelm/coderhelm-platform/pull/658), [#407](https://github.com/CoderHelm/coderhelm/pull/407))
- **Dependency runs stay inside the major version** where a patched release exists, and prove the build and the start. ([#648](https://github.com/CoderHelm/coderhelm-platform/pull/648))

## November 12, 2026: runs that finish, private networks and log incidents

- **Runs finish.** A run ends delivered, or hands back only for a listed reason. Fix rounds go on while they make progress instead of stopping at a fixed count, and red checks take out only what breaks them. ([#635](https://github.com/CoderHelm/coderhelm-platform/pull/635), [#643](https://github.com/CoderHelm/coderhelm-platform/pull/643), [#647](https://github.com/CoderHelm/coderhelm-platform/pull/647))
- **Pull request bodies always fit GitHub's limit.** ([#636](https://github.com/CoderHelm/coderhelm-platform/pull/636))
- **Every agent reads the repository's memories**: the reviewer, the planner, the coding agent, the feedback agent and the stop judge. ([#637](https://github.com/CoderHelm/coderhelm-platform/pull/637), [#401](https://github.com/CoderHelm/coderhelm/pull/401))
- **Private networks for data sources.** A self-hosted install can read a search cluster that is reachable only inside a VPC. See [Private networks](/self-host/private-networks). ([#639](https://github.com/CoderHelm/coderhelm-platform/pull/639), [#403](https://github.com/CoderHelm/coderhelm/pull/403))
- **Log incidents.** Findings with one cause are one incident, one card and one fix, seen within minutes. Fix pull requests post to the alerts channel by default. ([#640](https://github.com/CoderHelm/coderhelm-platform/pull/640), [#620](https://github.com/CoderHelm/coderhelm-platform/pull/620), [#402](https://github.com/CoderHelm/coderhelm/pull/402))
- **The reviewer blocks a possible break** of the change's main path until it is checked. ([#633](https://github.com/CoderHelm/coderhelm-platform/pull/633))
- **Security triage reads the code**, so whether a vulnerable part is reached settles, and tiers move. ([#621](https://github.com/CoderHelm/coderhelm-platform/pull/621))
- **The AWS card** updates the access stack in place and switches optional reads from the card. ([#628](https://github.com/CoderHelm/coderhelm-platform/pull/628), [#623](https://github.com/CoderHelm/coderhelm-platform/pull/623))
- **Setup explains itself** per repo: why each feature is on, off or a preview. ([#618](https://github.com/CoderHelm/coderhelm-platform/pull/618), [#389](https://github.com/CoderHelm/coderhelm/pull/389))

## November 11, 2026: security selection, stale pull request modes and knowledge sync limits

- **Fix everything a filter matches** on **Security**, in one request. ([#613](https://github.com/CoderHelm/coderhelm-platform/pull/613), [#384](https://github.com/CoderHelm/coderhelm/pull/384))
- **Stale pull requests** close after 7 quiet days plus 7 more by default, with one Off, Preview only or On mode. ([#614](https://github.com/CoderHelm/coderhelm-platform/pull/614), [#385](https://github.com/CoderHelm/coderhelm/pull/385))
- **Security fix runs read release notes** and write lockfiles with the repository's own package manager. ([#615](https://github.com/CoderHelm/coderhelm-platform/pull/615))
- **Knowledge sources** keep up to 50,000 items by default, with sync history and a page that reads what each base is used for. ([#601](https://github.com/CoderHelm/coderhelm-platform/pull/601), [#607](https://github.com/CoderHelm/coderhelm-platform/pull/607))
