# CoderHelm for Claude Code

Your team's CoderHelm in Claude Code: what to do next, a ticket's plan, what a change reaches across your repositories, reviews by CoderHelm or by your own Claude, failed checks reproduced on your machine, sprint planning, handoffs and takeovers, voyages and your team's rules. It also includes the runner that runs the tickets you give to CoderHelm on this machine, in your own Claude Code.

## Install

```text
/plugin marketplace add CoderHelm/coderhelm
/plugin install coderhelm@coderhelm
```

Then run `/mcp`, choose CoderHelm and sign in with your CoderHelm account. The plugin acts as you, with what your CoderHelm role allows.

The plugin always reaches CoderHelm's cloud at `https://api.coderhelm.com/mcp`, which also works in Claude on the web and in Cowork. On a self-hosted install, set the plugin's **Self-hosted CoderHelm MCP address** to `https://<your CoderHelm address>/mcp`: it adds a second server, `coderhelm-selfhosted`, in Claude Code only. Left empty, that server shows as not configured and is never reached.

## Skills

| Skill | What it does |
| --- | --- |
| `/coderhelm:next` | What to do first, from your For you page, then helps you do it. |
| `/coderhelm:ticket ACME-412` | Reads a ticket in full with how CoderHelm would do it, and writes `.coderhelm/plan.md`. |
| `/coderhelm:plan ACME-412` | Says why a ticket isn't ready for work, plans it with you, and attaches the plan to the ticket in CoderHelm after your yes. Navigator shows it, and the ticket's run starts from it. |
| `/coderhelm:implement` | Reads the plan's reasons and the team's lessons first, then works the plan, checking what a change reaches before it changes shared code. |
| `/coderhelm:review` | Asks CoderHelm's reviewer to review a pull request now. With `--here`, your own Claude reviews it in this session with the team's review rules; you choose whether to post the findings as your own comments and whether to send your notes to CoderHelm. |
| `/coderhelm:ci 1287` | Reproduces a pull request's failed check here, the way the job runs it, compares tool versions, runs it with your yes, and offers to send the before and after to the run as proof. CI on the pull request still decides. |
| `/coderhelm:sprint` | Drafts the next sprint from the backlog, order rules and plans, shows every change before saving, and saves them with one yes. Undo is on Navigator. |
| `/coderhelm:handoff ACME-412` | Hands the ticket to CoderHelm, which plans, codes and opens the pull request, on your machine, in the cloud, or where the assignee's settings choose. |
| `/coderhelm:takeover <run>` | Takes a run over: pulls its branch, writes its plan and the reasons to `.coderhelm/plan.md`, and ends CoderHelm's round at its next checkpoint, so there is never a second writer. |
| `/coderhelm:voyage new <idea or file>` | Starts a voyage from an idea in a sentence, or from a spec on this machine, and asks its questions here. `from-plan <plan>` turns a plan into a voyage; `status` says where your voyages stand; `approve` approves a plan waiting for you. |
| `/coderhelm:rule` | Keeps a rule for every CoderHelm agent. |
| `/coderhelm:map` | Used by Claude by itself before it changes shared code. |
| `/coderhelm:runs` | The runs on this machine: what runs, what waits for your yes and what ran lately, with progress, time, tokens and links, and one run's log when you ask. It reads only the runner on this machine (`coderhelm runs --json`, `coderhelm logs <ticket>`). |
| `/coderhelm:runner install` or `status` | Sets this machine up to run your tickets, or says what it runs now. |

The helpers `coderhelm-planner` and `coderhelm-explainer` only read.

## Hooks and the monitor

Every hint and the monitor is off until you turn it on in the plugin's options (`/plugin`); the one hook that always runs only writes that option down for the monitor. Each is a short shell script in `scripts/`, run from the plugin's own folder, that makes no network call and never blocks anything: it always exits 0.

| Part | Option | What it does | What it reads |
| --- | --- | --- | --- |
| `SessionStart` hook, `session_start.sh` | Session hint | When a session starts on a branch named for a ticket, one line names the ticket and whether `.coderhelm/plan.md` exists. | The current branch name and that file. |
| `SessionStart` hook, `monitor_option.sh` | Run updates in this session | Writes `true` or `false` to the plugin's own data folder, so the monitor knows the option (monitors don't receive plugin options). | The option only. |
| `PreToolUse` hook on Bash, `push_hint.sh` | Push hint | Before a `git push`, one line saying `/coderhelm:review` asks the reviewer. | The command Claude is about to run. |
| `Stop` hook, `stop_hint.sh` | Hand back hint | When Claude stops on a ticket branch with commits not pushed yet, one line offering `/coderhelm:handoff`, once for each new commit. It never keeps Claude going. | The branch name, its commits against its upstream, and the session id from the hook's input. |
| `coderhelm-runs` monitor, `monitor_runs.sh` | Run updates in this session | While a session is open, one line when one of your runs of this repository starts on this machine, moves to another plan task, or ends. It is not started in `claude -p`. | `coderhelm status --follow --json`: the runner's state on this machine, never the network. Exits at once when the option is off or the runner isn't installed. |

## Options

| Option | What it sets |
| --- | --- |
| Self-hosted CoderHelm MCP address | The `coderhelm-selfhosted` server's address, for a self-hosted install. Claude Code only. |
| Team | The team the skills use when you belong to more than one. |
| Session hint, Push hint, Hand back hint, Run updates in this session | The hooks and the monitor above. |

## For a whole team

Commit this to a repository's `.claude/settings.json`. `autoUpdate` keeps everyone on the newest release:

```json
{
  "extraKnownMarketplaces": {
    "coderhelm": {
      "source": { "source": "github", "repo": "CoderHelm/coderhelm" },
      "autoUpdate": true
    }
  },
  "enabledPlugins": { "coderhelm@coderhelm": true }
}
```

Teams that try new skills first can add the `coderhelm-beta` marketplace instead. Its plugin follows the `beta` branch:

```json
{
  "extraKnownMarketplaces": {
    "coderhelm-beta": {
      "source": { "source": "github", "repo": "CoderHelm/coderhelm", "path": "plugins/beta/.claude-plugin/marketplace.json" },
      "autoUpdate": true
    }
  },
  "enabledPlugins": { "coderhelm@coderhelm-beta": true }
}
```

## Other tools

`python3 plugins/build.py` writes the same plugin's manifests for other tools from this one: `mcp.json` and `plugin.json` (Agent Plugins), `.codex-plugin/`, `.cursor-plugin/` and `gemini-extension.json`. They share the skills and the one CoderHelm address; hooks, helpers and the monitor are for Claude Code.

Docs: [Claude Code plugin](https://docs.coderhelm.com/mcp/plugin/), [what you can do](https://docs.coderhelm.com/mcp/tasks/), [every tool](https://docs.coderhelm.com/mcp/reference/) and [Run on your machine](https://docs.coderhelm.com/run-on-your-machine). License: FSL-1.1-ALv2, in `LICENSE.md`.
