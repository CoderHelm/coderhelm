# CoderHelm for Claude Code

Your team's CoderHelm in Claude Code: what to do next, a ticket's plan, what a change reaches across your repositories, reviews, handoffs, voyages and your team's rules. It also includes the runner that runs the tickets you give to CoderHelm on this machine, in your own Claude Code.

## Install

```text
/plugin marketplace add CoderHelm/coderhelm
/plugin install coderhelm@coderhelm
```

Then run `/mcp`, choose CoderHelm and sign in with your CoderHelm account. The plugin acts as you, with what your CoderHelm role allows.

On a self-hosted install, set the plugin's **CoderHelm MCP address** to `https://<your CoderHelm address>/mcp` when you enable it, or later in `/plugin`.

## What it adds

| Skill | What it does |
| --- | --- |
| `/coderhelm:next` | What to do first, from your For you page, then helps you do it. |
| `/coderhelm:ticket ACME-412` | Reads a ticket in full with how CoderHelm would do it, and writes `.coderhelm/plan.md`. |
| `/coderhelm:implement` | Works the plan, checking what a change reaches before it changes shared code. |
| `/coderhelm:review` | Asks CoderHelm's reviewer to review a pull request now. |
| `/coderhelm:handoff ACME-412` | Hands the ticket to CoderHelm, which plans, codes and opens the pull request. |
| `/coderhelm:rule` | Keeps a rule for every CoderHelm agent. |
| `/coderhelm:map` | Used by Claude by itself before it changes shared code. |
| `/coderhelm:runner install` or `status` | Sets this machine up to run your tickets, or says what it runs now. |
| `/coderhelm:voyage new spec.md` | Starts a voyage from a spec on this machine and asks its questions here. `from-plan <plan>` turns a plan into a voyage; `status` says where your voyages stand; `approve` approves a plan waiting for you. |

The helpers `coderhelm-planner` and `coderhelm-explainer` only read.

Two hints are off until you turn them on in the plugin's options: a one-line session hint naming the branch's ticket and plan, and a one-line hint before `git push`. Neither reaches the network or blocks anything.

## For a whole team

Commit this to a repository's `.claude/settings.json`:

```json
{
  "extraKnownMarketplaces": {
    "coderhelm": { "source": { "source": "github", "repo": "CoderHelm/coderhelm" } }
  },
  "enabledPlugins": { "coderhelm@coderhelm": true }
}
```

Docs: [Claude Code plugin](https://docs.coderhelm.com/mcp#the-claude-code-plugin) and [Run on your machine](https://docs.coderhelm.com/run-on-your-machine).
