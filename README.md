<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/icon-white.svg">
    <img src="brand/icon-black.svg" alt="CoderHelm logo: three forward slashes" width="72">
  </picture>
</p>

<h1 align="center">CoderHelm: your engineering team, faster together</h1>

<p align="center">
  <strong>One shared memory, set of rules and map of the code for everyone on the team and every Claude they use. People choose the work and own the merge.</strong>
</p>

<p align="center">
  <a href="https://coderhelm.com">Website</a> ·
  <a href="https://docs.coderhelm.com">Docs</a> ·
  <a href="https://docs.coderhelm.com/getting-started">Quickstart</a> ·
  <a href="https://docs.coderhelm.com/self-host/install/">Self-host</a> ·
  <a href="https://docs.coderhelm.com/changelog">Changelog</a> ·
  <a href="https://github.com/CoderHelm/coderhelm-platform">Platform repo</a>
</p>

<p align="center">
  <a href="https://github.com/CoderHelm/coderhelm/actions/workflows/ci.yml"><img src="https://github.com/CoderHelm/coderhelm/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="https://github.com/CoderHelm/coderhelm-platform/releases/latest"><img src="https://img.shields.io/github/v/release/CoderHelm/coderhelm-platform?label=self-host%20release" alt="Latest self-host release"></a>
  <a href="LICENSE.md"><img src="https://img.shields.io/badge/license-FSL--1.1--ALv2-blue" alt="License: FSL-1.1-ALv2"></a>
  <a href="https://docs.coderhelm.com/llms.txt"><img src="https://img.shields.io/badge/docs-llms.txt-555" alt="Docs index for LLMs: llms.txt"></a>
</p>

CoderHelm is a source-available, self-hostable platform that makes an engineering team on GitHub and Jira faster together. It is not a replacement for engineers: it is the layer the team shares. It keeps memories it learns from tickets and review feedback and the rules people state in Chat or in review comments, syncs the team's knowledge and data sources, and keeps one App map of how the repositories fit together. Through one MCP server and Claude Code plugin, everyone works with CoderHelm from their own Claude with the same context: ask the planner and attach a plan, give, start or retry tickets and say where they run, shape and start voyages, state team rules, suggest memories and query the team's data sources, each person within their own role. People give it work: an issue or a ticket becomes a pull request, planned, coded, tested and reviewed in CoderHelm's cloud or by the assignee's own Claude Code on their own machine, and an admin chooses where each kind of work runs. Voyages carry projects too big for one run, from an idea, a spec or a Jira epic kept in sync both ways. After a pull request opens, it fixes failing CI, answers review comments, reviews the team's pull requests and blocks only for a real problem, turns CloudWatch alarms and vulnerable dependencies your code reaches into fix pull requests, keeps flaky tests from blocking builds and tags releases with notes. People stay in charge: they choose the work, approve it and own the merge. It runs on Claude, hosted at [app.coderhelm.com](https://app.coderhelm.com) or in your own AWS account.

This repository holds the dashboard, the docs site and the website. The agent, the AWS infrastructure and the self-host installer live in [CoderHelm/coderhelm-platform](https://github.com/CoderHelm/coderhelm-platform).

<p align="center">
  <img src="public/shots/knowledge.webp" alt="The CoderHelm dashboard's Knowledge page: a knowledge base fed by Notion, Google Drive, Confluence, Sanity and uploaded files, each with its sync status" width="820">
</p>

## What it does

| Feature | What you get |
|---|---|
| [Tickets to pull requests](https://docs.coderhelm.com/getting-started/first-run) | Assign a [GitHub issue](https://docs.coderhelm.com/getting-started/github) or [Jira ticket](https://docs.coderhelm.com/getting-started/atlassian), add the `coderhelm` label or comment `/coderhelm`. A plan, the change, your tests, a self review and a pull request. |
| [PR reviewer](https://docs.coderhelm.com/getting-started/reviewer) | Add the review label (`ch-review` by default) to any pull request, or have it review every pull request. A real GitHub review with line comments, a risk level and a verdict: it requests changes only for a named correctness, security or data loss problem with its evidence, and everything else is a labeled note. Each rule, built in or your team's, speaks only to a change in its scope. |
| [CI and review comment fixes](https://docs.coderhelm.com/getting-started/review-fixes) | Fixes failing CI on its pull requests, answers review comments, resolves conflicts and, with auto merge on, merges only the exact commit it reviewed. |
| [Alerts to fixes](https://coderhelm.com/alerts) | Route CloudWatch alarms and EventBridge events through SNS. Matching alerts become analyzed pull requests that a person approves. |
| [Stale pull requests](https://docs.coderhelm.com/getting-started/stale-pull-requests) | Off by default. Marks a pull request stale after 7 days with no activity from a person and closes it 7 days later, starting in Preview only and keeping the branch. |
| [Security fixes](https://docs.coderhelm.com/getting-started/security-fixes) | For each dependency advisory (OSV, GitHub advisories, Dependabot alerts), checks whether your code reaches the vulnerable part, gives it a tier and a deadline, and opens as few fix pull requests as it can (one per repository by default) with CI green, within daily limits you set. |
| [Failing and flaky tests](https://docs.coderhelm.com/concepts/test-fixes) | Tells flaky tests from broken ones, quarantines flaky tests and opens fix pull requests. |
| [Chat](https://docs.coderhelm.com/concepts/chat) | Ask about your repositories and knowledge. Chat opens the code itself and cites real file paths and lines. |
| [Knowledge bases](https://docs.coderhelm.com/concepts/knowledge-sources) | Notion, Confluence, Google Drive, Sanity, GitHub, websites and uploaded files, kept in sync. **Use in Bedrock** lets [Amazon Bedrock agents](https://docs.coderhelm.com/bedrock) search them. |
| [Team rules and memories](https://docs.coderhelm.com/concepts/agents#rules-your-team-states) | A rule said once in Chat, from a connected app or in a review comment on CoderHelm's pull request is kept with one click, and every agent reads it only for the changes it is about. [Memories](https://docs.coderhelm.com/concepts/memories) are learned from tickets and review feedback; a run on someone's machine can only suggest one. |
| [MCP server](https://docs.coderhelm.com/mcp) | One server for the whole team in Claude, Cursor or VS Code, to work with CoderHelm, not only read: ask the planner and attach a plan, give, start or retry tickets and choose where they run, ask for reviews, create, answer and start voyages, state or remove team rules, suggest memories and query the team's data sources read only, with the app map, the team's rules and what it learned at hand. Each person's app can do only what their role allows. |
| [Where work runs](https://docs.coderhelm.com/run-on-your-machine) | For each kind of work, an admin chooses CoderHelm's cloud, the assignee's machine, or one teammate's machine whose owner offered it for team work. A machine that can't take a run sends it to the cloud and the run page says why. |
| [Run on your machine](https://docs.coderhelm.com/run-on-your-machine) | Your tickets, coded by your own Claude, on your own machine: a new worktree of your own clone with your local files, login shell, setup and checks, the plan with your team's rules and lessons, failed CI checks reproduced the way the job runs them with your repo's own services if you allow them, and a review before each upload. A run asks you (Allow once, Always in this repo, Deny) instead of failing on a command its rules don't allow, keeps your local secrets on your machine and stops before anything that looks like production. Take a run over and give it back, or start one from your own work. CoderHelm still plans, checks the work again in a clean copy and opens the pull request. Follow your runs under the bell in CoderHelm, in notifications from the CoderHelm app on your Mac, your browser or your phone, or with `coderhelm runs` and `coderhelm logs`. Set up with `curl -fsSL https://coderhelm.com/install \| sh`: it finds your clones of your team's repos and asks every choice on one screen, Enter takes the defaults, and `coderhelm add`, `repos` and `settings` change them later. |
| [Claude Code plugin](https://docs.coderhelm.com/mcp#the-claude-code-plugin) | `/plugin marketplace add CoderHelm/coderhelm`, then `/plugin install coderhelm@coderhelm`: CoderHelm's server, skills for your next step, a ticket's plan, reviews and handoffs, CI reproduction, sprint planning, taking a run over, two read-only helpers, `/coderhelm:runner install` and `/coderhelm:runs`. |
| [Repository guide](https://docs.coderhelm.com/concepts/agents#what-coderhelm-learned-about-a-repository) | A short guide to each repository for its agents (stack, build, tests, CI, review guidance) that refreshes itself when `AGENTS.md`, `CLAUDE.md`, manifests or CI change. |
| [Plans](https://docs.coderhelm.com/getting-started/plans) | Describe a bigger change and get an ordered list of tickets to approve. |
| [Navigator](https://docs.coderhelm.com/getting-started/navigator) | Your sprint at a glance: when it is likely done, what is stuck, whether each ticket is ready for work, plans attached to tickets, the order of work, and **Give the sprint to CoderHelm**, which gives it your sprint's tickets in Navigator's order, the ones it recommends ticked, and runs them one after another. |
| [Voyages](https://docs.coderhelm.com/getting-started/voyages) | Work too big for one run, started from an idea, a spec or a Jira epic (and synced with that epic both ways), or shaped by a template: milestones and items in order, tickets made in Jira or GitHub, items given to people who accept or decline, and a forecast of when it is likely done. |
| [Agent permissions](https://docs.coderhelm.com/concepts/agent-permissions) | Allow, ask or deny each thing an agent can do, with [roles](https://docs.coderhelm.com/concepts/roles) (admins can make other admins), [token limits](https://docs.coderhelm.com/concepts/token-limits) and an [audit record](https://docs.coderhelm.com/concepts/usage-and-audit). |
| [API and webhooks](https://docs.coderhelm.com/api) | A public REST API with team API keys, an [OpenAPI document](https://docs.coderhelm.com/openapi.json) and signed outbound [webhooks](https://docs.coderhelm.com/api/webhooks). |

<table>
  <tr>
    <td width="50%"><img src="public/shots/chat.webp" alt="CoderHelm Chat answering how a web app is put together, citing src/server.ts and a knowledge page"></td>
    <td width="50%"><img src="public/shots/setup.webp" alt="The Setup page of a self-hosted CoderHelm install: install checks that passed and one GitHub App check that says how to fix it"></td>
  </tr>
  <tr>
    <td align="center">Chat reads the code and cites it</td>
    <td align="center">A self-hosted install checks itself</td>
  </tr>
</table>

## Get started

**Hosted (open beta).** Sign up at [app.coderhelm.com](https://app.coderhelm.com), add your Anthropic API key, connect GitHub (and Jira if you use it) and assign your first issue. The [quickstart](https://docs.coderhelm.com/getting-started) takes about ten minutes.

**Run your tickets on your own machine.** Once your team uses CoderHelm, open **Your machine** in the dashboard and run one line in a terminal (macOS, Linux, or Windows with WSL2):

```sh
curl -fsSL https://coderhelm.com/install | sh
```

`coderhelm` works in that same terminal as soon as it finishes. Or with Homebrew: `brew tap coderhelm/tap && brew trust coderhelm/tap && brew install coderhelm && coderhelm setup`. Check the four digits in your browser, sign in to Claude once, and tickets given to CoderHelm for you are coded by your own Claude Code. [Run on your machine](https://docs.coderhelm.com/run-on-your-machine) has the details, and the [Claude Code plugin](https://docs.coderhelm.com/mcp#the-claude-code-plugin) adds `/coderhelm:runner install`.

**Self-hosted in your own AWS account.** The [install guide](https://docs.coderhelm.com/self-host/install/) does it from your browser: one click opens AWS quick create, then it creates your GitHub App, checks model access on Amazon Bedrock and helps with your domain. Or from a terminal:

```sh
npx -y github:CoderHelm/coderhelm-platform init     # a few questions, writes coderhelm.config.json
npx -y github:CoderHelm/coderhelm-platform deploy   # deploys and creates your GitHub App
npx -y github:CoderHelm/coderhelm-platform doctor   # checks the install and says how to fix what fails
```

The terminal install needs Node.js 20+ and the AWS CLI v2. See [requirements](https://docs.coderhelm.com/self-host/requirements), [updates](https://docs.coderhelm.com/self-host/updates) and the [releases](https://github.com/CoderHelm/coderhelm-platform/releases).

## What's in this repo

| Folder | What it is | Live at |
|---|---|---|
| [`dashboard/`](dashboard) | The dashboard app (Next.js, static export) | [app.coderhelm.com](https://app.coderhelm.com) |
| [`docs/`](docs) | The docs site (Fumadocs), including the browser install guide | [docs.coderhelm.com](https://docs.coderhelm.com) |
| [`src/`](src) | The website (Next.js, static export) | [coderhelm.com](https://coderhelm.com) |
| [`infra/`](infra) | AWS CDK for the three sites | |
| [`brand/`](brand) | Logo, icons and brand guidelines | |

The self-host guides, the API reference and the changelog on the docs site are generated from the platform repo (its [`docs/self-host/`](https://github.com/CoderHelm/coderhelm-platform/tree/main/docs/self-host), OpenAPI document and tags) at the commit pinned in `docs/platform.lock.json`, so the docs build checks out that repo first.

## Run it locally

Node.js 20 or newer.

```sh
npm install && npm run dev                       # website on http://localhost:3000
cd docs && npm install && npm run dev            # docs site
cd dashboard && npm install && npm run dev       # dashboard
```

The dashboard needs the platform API, or its end to end tests' mocks: `cd dashboard && npm run test:e2e`. Other checks: `npm run lint` and `npm run typecheck` in `dashboard/`, and `npm run typecheck`, `npm run test:unit` and `npm run check:links` in `docs/`.

Pushing to `main` runs CI, then builds and deploys the sites to S3 and CloudFront.

## Security and privacy

CoderHelm writes only on its own branches, builds your code in a sandbox with no credentials, reads data sources read only, keeps secrets encrypted with KMS and checks the signature of every webhook. The details are on the [security page](https://docs.coderhelm.com/security) and in the [security model](https://docs.coderhelm.com/self-host/security) for self-hosted installs.

Please report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md).

## For agents and LLMs

Every docs page has a Markdown twin (add `.md` to its path). The indexes are at [docs.coderhelm.com/llms.txt](https://docs.coderhelm.com/llms.txt) and [coderhelm.com/llms.txt](https://coderhelm.com/llms.txt), and each site has the whole of it in one file at `/llms-full.txt`.

## Contributing and support

Issues and pull requests are welcome. For a bigger change, open an issue first so we can agree on the approach. Questions and support: [support@coderhelm.com](mailto:support@coderhelm.com).

## License

CoderHelm is licensed under the [Functional Source License, Version 1.1, with Apache 2.0 as the future license](LICENSE.md) (FSL-1.1-ALv2). In plain words:

- You can run it, change it and self-host it for your own company.
- You can't offer it, or something built from it, as a competing hosted product.
- Each release becomes Apache 2.0 two years after it ships.

The full terms are in [LICENSE.md](LICENSE.md).
