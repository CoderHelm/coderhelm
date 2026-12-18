// The MCP reference (/mcp/reference/), rendered from coderhelm-platform's
// docs/api/mcp-tools.json at the commit platform.lock.json pins. That file is
// written from the server's tool registry and checked there by a test, so the
// reference is never typed by hand.
//
// Two checks keep the rest of the docs honest about it:
//   referenceProblems  every tool the server lists has a group here, and every
//                      tool a group or COMING names is real (or still coming);
//   mentionProblems    a page or plugin skill never names a tool that doesn't
//                      exist.

/** Where the platform keeps the reference. */
export const MCP_TOOLS_PATH = 'docs/api/mcp-tools.json';

/**
 * The groups the reference is in, in the order a person meets them. Every
 * tool the server lists must be in exactly one; a new tool fails the build
 * until it has a place here and words on /mcp/tasks/.
 */
export const GROUPS = [
  {
    id: 'runs',
    title: 'Tickets and runs',
    tasks: '/mcp/tasks/#tickets-and-runs',
    tools: ['list_runs', 'get_run', 'start_run', 'retry_run', 'run_progress', 'message_run', 'answer_run', 'move_run', 'run_on', 'start_fix', 'where_work_runs', 'set_where_work_runs'],
  },
  {
    id: 'plans',
    title: 'Tickets and plans',
    tasks: '/mcp/tasks/#plans',
    tools: ['ticket_details', 'ticket_approach', 'ticket_readiness', 'plan_attach', 'ask_planner', 'get_plan', 'get_decisions'],
  },
  {
    id: 'reviews',
    title: 'Reviews',
    tasks: '/mcp/tasks/#reviews',
    tools: ['list_reviews', 'get_review', 'request_review', 'get_pr_review_brief', 'person_review_note'],
  },
  {
    id: 'session',
    title: 'Your own session',
    tasks: '/mcp/tasks/#local-runs-and-your-own-session',
    tools: ['ci_repro_brief', 'send_evidence', 'takeover'],
  },
  {
    id: 'for-you',
    title: 'For you',
    tasks: '/mcp/tasks/#for-you-and-navigator',
    tools: ['for_you', 'for_you_give', 'for_you_nudge'],
  },
  {
    id: 'navigator',
    title: 'Navigator and the sprint',
    tasks: '/mcp/tasks/#for-you-and-navigator',
    tools: [
      'navigator_overview',
      'navigator_item',
      'navigator_stuck',
      'navigator_suggestions',
      'navigator_add_rule',
      'navigator_remove_rule',
      'navigator_accept_suggestion',
      'navigator_dismiss_suggestion',
      'sprint_get',
      'sprint_propose',
      'sprint_apply',
      'sprint_undo',
    ],
  },
  {
    id: 'voyages',
    title: 'Voyages',
    tasks: '/mcp/tasks/#voyages',
    tools: [
      'voyage_list',
      'voyage_status',
      'voyage_new',
      'voyage_from_plan',
      'voyage_add_file',
      'voyage_answer',
      'voyage_breakdown',
      'voyage_create',
      'voyage_approve',
      'voyage_start',
      'voyage_pause',
      'voyage_resume',
      'voyage_replan',
      'voyage_accept',
    ],
  },
  {
    id: 'memory',
    title: 'Memories, team rules and what CoderHelm learned',
    tasks: '/mcp/tasks/#memories-and-team-rules',
    tools: [
      'recall',
      'propose_memory',
      'list_team_rules',
      'add_team_rules',
      'remove_team_rule',
      'team_instructions',
      'review_lessons',
      'learned_lessons',
      'list_skills',
      'get_skill',
      'learning_trying',
      'learning_pin',
      'learning_stop',
      'learning_restore',
    ],
  },
  {
    id: 'knowledge',
    title: 'Knowledge and search',
    tasks: '/mcp/tasks/#knowledge-and-search',
    tools: ['search', 'fetch', 'list_bases', 'knowledge_search', 'knowledge_list', 'coderhelm_docs', 'find_tickets', 'find_pull_requests', 'find_runs', 'find_findings', 'infra_resources'],
  },
  {
    id: 'code',
    title: 'Code and the App map',
    tasks: '/mcp/tasks/#code-and-the-app-map',
    tools: ['code_search', 'read_file', 'code_symbol', 'history', 'map_overview', 'map_find', 'map_part', 'map_screen', 'map_file', 'map_flow', 'map_impact'],
  },
  {
    id: 'data',
    title: 'Data sources',
    tasks: '/mcp/tasks/#data-sources',
    tools: ['data_sources', 'data_query'],
  },
];

/**
 * Tools in open pull requests of coderhelm-platform, shown as coming until
 * the pinned platform commit has them. Once it does, the build fails until
 * the entry is removed here: the registry's own words take over.
 */
export const COMING = [
  {
    name: 'run_progress',
    pr: 1240,
    title: "Read a run's progress",
    access: 'read',
    description: "A run's live progress and conversation: its status and step, what it did since a time (give `after`, the cursor from the last answer, to follow it), and every message people sent it with whether it read each one and its reply.",
  },
  {
    name: 'message_run',
    pr: 1240,
    title: 'Send a run a message',
    access: 'act',
    description: 'Tells a run what to do differently, in plain words. A working run reads it at its next step and goes on without starting again; a finished run with an open pull request starts a round on that pull request with it; a run that ended with nothing to work on starts its ticket again with it. It never changes the run\'s permissions, rules or checks.',
  },
  {
    name: 'answer_run',
    pr: 1240,
    title: "Answer a run's questions",
    access: 'act',
    description: 'Answers the questions a run that needs input asked, the same as answering on the run page: the answers are posted on the ticket as yours and the work goes on in a new run that reads them word for word.',
  },
  {
    name: 'move_run',
    pr: 1243,
    title: 'Move a run before coding starts',
    access: 'act',
    description: "Moves a run CoderHelm's cloud is about to code to a machine, until the cloud writes its first change, or a run waiting for a machine to the cloud. `to` is `mine`, `machine:<id or name>` or `cloud`. The run's Activity says who moved it where.",
  },
];

/** Inputs of tools that are coming, so pages may name them before they ship. */
export const COMING_INPUTS = ['instructions', 'after', 'answers', 'question_id', 'text', 'to'];

/** Plain names for the roles. */
export const ROLE_LABEL = { reader: 'Reader', viewer: 'Viewer', member: 'Member', billing: 'Billing', admin: 'Admin', owner: 'Owner' };

/** Anchor of a tool on the reference page: its heading's id, the name as it is. */
export const anchor = (name) => name;

const toolsOf = (ref) => new Map(ref.tools.map((t) => [t.name, t]));

/** What is wrong between the reference, the groups and the coming tools. */
export function referenceProblems(ref) {
  const problems = [];
  if (!Array.isArray(ref?.tools) || !ref.tools.length) return [`${MCP_TOOLS_PATH} has no tools.`];
  const tools = toolsOf(ref);
  const coming = new Set(COMING.map((c) => c.name));
  const seen = new Map();
  for (const g of GROUPS) {
    for (const name of g.tools) {
      if (seen.has(name)) problems.push(`${name} is in two groups: ${seen.get(name)} and ${g.id}.`);
      seen.set(name, g.id);
      if (!tools.has(name) && !coming.has(name)) problems.push(`${name} is in the "${g.id}" group but the server has no such tool. Remove it from GROUPS in scripts/lib/mcp-reference.mjs.`);
    }
  }
  for (const name of tools.keys()) {
    if (!seen.has(name)) problems.push(`The server's tool ${name} has no group. Add it to GROUPS in scripts/lib/mcp-reference.mjs and say what it does on content/docs/mcp/tasks.mdx.`);
  }
  for (const c of COMING) {
    if (tools.has(c.name)) problems.push(`${c.name} shipped (coderhelm-platform#${c.pr} is in the pinned commit). Remove it from COMING in scripts/lib/mcp-reference.mjs.`);
    if (!seen.has(c.name)) problems.push(`The coming tool ${c.name} has no group.`);
  }
  return problems;
}

/** MDX-safe text: braces and angle brackets escaped outside inline code. */
export const esc = (s) =>
  String(s ?? '')
    .replace(/\n/g, ' ')
    // A shape in braces ({role, content}) reads as code, and needs no escape there.
    .replace(/(^|[^`])(\{[^{}`]*\})/g, '$1`$2`')
    .split(/(`[^`]*`)/)
    .map((part, i) => (i % 2 ? part : part.replace(/[<>{}]/g, (c) => `\\${c}`)))
    .join('');

/** Backticks around tool names a description mentions, so they read as code. */
function codeNames(text, names) {
  return String(text ?? '')
    .split(/(`[^`]*`)/)
    .map((part, i) => (i % 2 ? part : part.replace(/\b([a-z]+(?:_[a-z]+)+)\b/g, (m) => (names.has(m) ? `\`${m}\`` : m))))
    .join('');
}

function roleWords(t) {
  const lo = ROLE_LABEL[t.role] ?? t.role;
  const hi = ROLE_LABEL[t.role_max] ?? t.role_max;
  if (t.role_by_kind && lo !== hi) return `${lo} and up, by what it reads`;
  if (lo !== hi) return `${lo}; ${hi} for some kinds`;
  return lo === 'Viewer' ? 'Anyone on the team' : `${lo} and up`;
}

function scopeWords(t) {
  if (!t.scopes?.length) return t.role_by_kind ? "Each base's own" : 'None';
  return t.scopes.map((s) => `\`${s}\``).join(' or ');
}

function inputList(t, names) {
  if (!t.inputs?.length) return 'No inputs.';
  return t.inputs
    .map((i) => {
      const meta = [i.type, i.required ? 'required' : null].filter(Boolean).join(', ');
      let desc = codeNames(esc(i.description ?? ''), names);
      if (i.values?.length) desc += `${desc ? ' ' : ''}One of ${i.values.map((v) => `\`${v}\``).join(', ')}.`;
      return `- **\`${i.name}\`** *${meta}*${desc ? ` ${desc}` : ''}`;
    })
    .join('\n');
}

/** One sentence: the first one of a description. */
function firstSentence(s) {
  const text = String(s ?? '');
  const m = text.match(/^(.+?[.!?])(\s|$)/);
  return m ? m[1] : text;
}

/** The reference page. `ref` is the platform's mcp-tools.json; `platformRef` its commit. */
export function renderReference(ref, platformRef) {
  const tools = toolsOf(ref);
  const names = new Set([...tools.keys(), ...COMING.map((c) => c.name), ...ref.run_tools.map((t) => t.name)]);
  const coming = new Map(COMING.map((c) => [c.name, c]));
  const out = [
    '---',
    'title: MCP reference',
    'description: Every tool CoderHelm\'s MCP server offers, with what it does, whether it reads or acts, the scope and role it needs and its inputs, generated from the server\'s own tool list.',
    `editUrl: ${JSON.stringify('https://github.com/CoderHelm/coderhelm/blob/main/docs/scripts/lib/mcp-reference.mjs')}`,
    'generated: true',
    '---',
    '',
    `This page is made from the server's own list of tools ([\`${MCP_TOOLS_PATH}\`](https://github.com/CoderHelm/coderhelm-platform/blob/${platformRef}/${MCP_TOOLS_PATH}) at \`${platformRef.slice(0, 12)}\`), so it lists exactly what the server offers. To learn what to do with them, start with [What you can do](/mcp/tasks/).`,
    '',
    `${ref.tools.length} tools on \`/mcp\`, and ${ref.run_tools.length} more a run on your machine uses. A connection makes at most ${ref.calls_per_minute} calls a minute.`,
    '',
    '- **Reads or acts.** A tool that reads changes nothing and is marked read only, so apps that ask before acting know. A tool that acts needs the `runs:write` scope, as well as the scope of what it reads.',
    '- **Scope.** What the connection must have been allowed when you signed in. See [Scopes](/mcp/permissions/#scopes).',
    '- **Role.** The lowest built-in role that can use the tool, from the same checks as the dashboard. A custom role can use a tool when it holds the same capability. See [Roles](/mcp/permissions/#roles).',
    '',
  ];
  if (COMING.length) {
    out.push(`Tools marked **Coming** are in pull requests that are about to ship. Until then the server doesn't list them.`, '');
  }
  for (const g of GROUPS) {
    out.push(`## ${g.title}`, '', `What to do with these: [${g.title}](${g.tasks}).`, '');
    out.push('| Tool | What it does | Reads or acts | Scope | Role |', '| --- | --- | --- | --- | --- |');
    for (const name of g.tools) {
      const t = tools.get(name);
      if (t) {
        out.push(`| [\`${name}\`](#${anchor(name)}) | ${codeNames(esc(firstSentence(t.description)), names).replace(/\|/g, '\\|')} | ${t.access === 'act' ? 'Acts' : 'Reads'} | ${scopeWords(t)} | ${roleWords(t)} |`);
      } else if (coming.has(name)) {
        const c = coming.get(name);
        out.push(`| [\`${name}\`](#${anchor(name)}) | ${codeNames(esc(firstSentence(c.description)), names).replace(/\|/g, '\\|')} | ${c.access === 'act' ? 'Acts' : 'Reads'} | Coming | Coming |`);
      }
    }
    out.push('');
    for (const name of g.tools) {
      const t = tools.get(name);
      const c = coming.get(name);
      if (!t && !c) continue;
      out.push(`### \`${name}\``, '');
      if (t) {
        out.push(`**${esc(t.title)}.** ${codeNames(esc(t.description), names)}`, '');
        out.push(`${t.access === 'act' ? 'Acts' : 'Reads'} · scope ${scopeWords(t)} · ${roleWords(t)}`, '');
        out.push(inputList(t, names), '');
      } else {
        out.push(`**Coming** in [coderhelm-platform#${c.pr}](https://github.com/CoderHelm/coderhelm-platform/pull/${c.pr}). **${esc(c.title)}.** ${codeNames(esc(c.description), names)}`, '');
      }
    }
  }
  out.push(
    '## Tools a run on your machine uses',
    '',
    `When CoderHelm runs a ticket [on your machine](/run-on-your-machine), your own Claude reaches CoderHelm through the runner with a token for that one run, never your own sign-in. It gets these tools, each cut down to the run: code and map tools only for the run's repository and only while you can read it on GitHub, ticket and run details only for this run, team rules for this repository. A run makes at most ${ref.run_calls_per_minute} calls a minute, and each call is in the team's log. See [What a run can reach](/run-on-your-machine#what-a-run-can-reach-and-what-never-leaves-coderhelm).`,
    '',
    '| Tool | What it does |',
    '| --- | --- |',
  );
  for (const t of ref.run_tools) {
    out.push(`| \`${t.name}\` | ${codeNames(esc(firstSentence(t.description)), names).replace(/\|/g, '\\|')} |`);
  }
  out.push(
    '',
    `Only when an admin turns them on under **Settings**, **Local runs**: ${ref.run_tools_by_admin_switch.map((n) => `\`${n}\``).join(', ')}. They read your team's data sources, infrastructure and team connections through CoderHelm, which runs each read on its side; no key reaches your machine. See [Data from local runs](/run-on-your-machine#data-from-local-runs).`,
    '',
  );
  return out.join('\n');
}

/**
 * Names a page or skill gives as tools: `inline code` that looks like a
 * tool name (lower case words joined by underscores) and every
 * `mcp__plugin_coderhelm_coderhelm__<tool>`. Fenced code is skipped.
 */
export function toolMentions(md) {
  const text = String(md).replace(/```[\s\S]*?```/g, '');
  const found = [];
  for (const m of text.matchAll(/mcp__plugin_coderhelm_coderhelm(?:-selfhosted)?__([a-z_]+)/g)) found.push({ name: m[1], prefixed: true });
  for (const m of text.matchAll(/`([a-z]+(?:_[a-z0-9]+)+)`/g)) found.push({ name: m[1], prefixed: false });
  return found;
}

/** Every name a tool may be called by, and every word in its inputs. */
export function knownNames(ref) {
  const tools = new Set([...ref.tools.map((t) => t.name), ...ref.run_tools.map((t) => t.name), ...ref.run_tools_by_admin_switch, ...COMING.map((c) => c.name)]);
  const words = new Set(COMING_INPUTS);
  for (const t of [...ref.tools, ...ref.run_tools]) {
    for (const i of t.inputs ?? []) {
      words.add(i.name);
      for (const v of i.values ?? []) if (typeof v === 'string') words.add(v);
    }
  }
  for (const s of ref.scopes ?? []) words.add(s.scope);
  return { tools, words };
}

/**
 * Tool names on a page that the server doesn't have. A name in a plugin
 * tool prefix must be a tool; any other `snake_case` span must be a tool, an
 * input or a value of one, or on `allow` (words that are not tools at all,
 * such as a file's field).
 */
export function mentionProblems(md, ref, allow = []) {
  const { tools, words } = knownNames(ref);
  const ok = new Set(allow);
  const bad = new Set();
  for (const { name, prefixed } of toolMentions(md)) {
    if (tools.has(name)) continue;
    if (!prefixed && (words.has(name) || ok.has(name))) continue;
    bad.add(name);
  }
  return [...bad];
}
