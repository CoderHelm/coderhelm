"use client";

import { useCan } from "@/hooks/use-can";
import { ANY_CHANGE } from "@/lib/capabilities";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { api, type ReviewerConfig as ApiReviewerConfig, type Repo, type ReviewTrigger } from "@/lib/api";
import { ChannelPicker, channelsPayload, channelsSummary, draftFrom, draftValid, type ChannelsDraft } from "@/components/chat-channels";

/** The form: the API's settings plus the reminder channels being edited
 * (saved webhooks are never sent back, only changes). */
type ReviewerConfig = ApiReviewerConfig & { channels: ChannelsDraft };
import { RoleGuard } from "@/components/role-guard";
import { KeepReadyAccountLink, KeepReadyRepoSetting } from "@/components/keep-ready/settings";
import { RepoCombobox } from "@/components/repo-combobox";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { Callout } from "@/components/callout";
import { Skeleton } from "@/components/skeleton";
import { Segmented } from "@/components/segmented";
import { StatusText, type StatusLook } from "@/components/list";
import { inputClass, linkButton, monoInputClass, secondaryButton } from "@/components/ui";
import { EmptyState } from "@/components/empty-state";
import { Problem } from "@/components/problem";
import { Tabs } from "@/components/tabs";
import {
  Code,
  Field,
  RowMarks,
  SaveBar,
  SettingsDisclosure,
  SettingsRow,
  SettingsSection,
  Switch,
  sameSetting,
  useDirtyForm,
  useLeaveWarning,
} from "@/components/settings";
import { Page, PageHeader } from "@/components/page";
import { MarkdownEditor } from "@/components/markdown-editor";
import { SettingsScope, ScopeBadge } from "@/components/settings-scope";
import { ReviewInSetup, useSetupMarks } from "@/components/setup-marks";

/** Setup's registry id for each reviewer field that Setup recommends. */
const SETUP_IDS: Partial<Record<Key, string>> = {
  enabled: "reviewer.enabled",
  label: "reviewer.label",
  instructions: "reviewer.instructions",
  verify_tests: "tests.verify_tests",
  require_tests: "tests.require_tests",
  auto_labels: "ci_labels.enabled",
  auto_label_allow: "ci_labels.allow",
  auto_merge: "auto_merge.enabled",
  merge_method: "auto_merge.merge_method",
  require_human_approval: "auto_merge.require_human_approval",
  auto_tag: "tags.auto_tag",
  tag_mode: "tags.tag_mode",
  tag_prefix: "tags.tag_prefix",
  tag_batch_minutes: "tags.tag_batch_minutes",
  health_check: "tags.health_check",
  after_deploy: "tags.after_deploy",
  after_deploy_hours: "tags.after_deploy_hours",
  after_deploy_auto_fix: "tags.after_deploy_auto_fix",
  release_notes: "release_notes.enabled",
  reminders_enabled: "reminders.enabled",
  reminder_cooldown_hours: "reminders.cooldown_hours",
};

export default function ReviewerConfigGuarded() {
  return (
    <RoleGuard need={ANY_CHANGE}>
      {/* The open section comes from ?section= (useSearchParams), which a static export reads inside Suspense. */}
      <Suspense fallback={<Page><Skeleton className="h-40 w-full" /></Page>}>
        <ReviewerConfigPage />
      </Suspense>
    </RoleGuard>
  );
}

const DEFAULTS: ReviewerConfig = {
  enabled: false,
  label: "ch-review",
  trigger: "label",
  killed: false,
  instructions: "",
  // CoderHelm's defaults (the server's `review_config::FOLLOWS_DEFAULT`):
  // a value nobody chose follows them.
  auto_merge: true,
  merge_method: "squash",
  require_human_approval: true,
  auto_tag: false,
  tag_mode: "semver",
  tag_prefix: "v",
  tag_batch_minutes: 15,
  health_check: false,
  after_deploy: "coderhelm",
  after_deploy_hours: 24,
  after_deploy_auto_fix: false,
  verify_tests: false,
  require_tests: false,
  auto_labels: false,
  auto_label_allow: "",
  auto_label_requires: "",
  auto_label_guide: "",
  release_notes: false,
  release_notes_branch: "",
  release_notes_confluence_space: "",
  release_notes_confluence_parent_id: "",
  release_notes_confluence_container: "Changelog",
  release_notes_email_webhook_url: "",
  release_notes_guide: "",
  release_notes_instructions: "",
  deploy_label: "",
  deploy_workflows: "",
  health_log_groups: [],
  reminders_enabled: true,
  reminder_cooldown_hours: 4,
  channels: draftFrom(undefined),
};

type Key = keyof ReviewerConfig;

/** Log groups the backend keeps per repo; more are dropped on save. */
const MAX_LOG_GROUPS = 20;

/** Log groups CoderHelm reads for one change. */
const READ_LOG_GROUPS = 4;

const AFTER_DEPLOY = [
  { value: "off", label: "None" },
  { value: "coderhelm", label: "CoderHelm's" },
  { value: "every", label: "All" },
];
const AFTER_DEPLOY_HOURS = [
  { value: "6", label: "6 hours" },
  { value: "24", label: "24 hours" },
  { value: "72", label: "3 days" },
];

/** The three choices, and the hours already set when setup or the API set others. */
const hoursOptions = (h: number) => (AFTER_DEPLOY_HOURS.some((o) => o.value === String(h)) ? AFTER_DEPLOY_HOURS : [...AFTER_DEPLOY_HOURS, { value: String(h), label: `${h} hours` }]);

const MERGE_METHODS = [
  { value: "squash", label: "Squash" },
  { value: "merge", label: "Merge commit" },
  { value: "rebase", label: "Rebase" },
];

/** What starts a review, one short line for each. */
const TRIGGER_HELP: Record<ReviewTrigger, string> = {
  label: "Only pull requests someone adds the label to are reviewed, and again on each push.",
  every_pr: "Every pull request is reviewed when it is opened, marked ready or pushed to. Drafts wait until they are ready.",
};

const TAG_MODES = [
  { value: "semver", label: "Version number" },
  { value: "date", label: "Date and time" },
];

/** The page's repo sections, in order, as tabs; one shows at a time (?section=). */
const SECTIONS = [
  { id: "reviews", title: "Reviews" },
  { id: "tests", title: "Tests" },
  { id: "labels", title: "CI labels" },
  { id: "merge", title: "Auto-merge" },
  { id: "after-merge", title: "After merge" },
  { id: "release-notes", title: "Release notes" },
  { id: "reminders", title: "Review reminders" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];
/** The repo section open under the tabs. "All repositories" (?scope=all) shows the review standards instead. */
type View = SectionId;
const VIEWS: View[] = SECTIONS.map((s) => s.id);
const isView = (v: string | null): v is View => !!v && (VIEWS as string[]).includes(v);
/** Older links: ?section=standards is now ?scope=all, ?section=stale the Stale PRs page's settings. */
const OLD_STANDARDS = "standards";
const OLD_STALE = "stale";
/** Stop everything sits at the foot of Reviews as its danger zone; ?section=stop (older links) opens Reviews there. */
const STOP_SECTION = "stop";

/** Which settings each section holds, for its tab's unsaved dot. */
const SECTION_KEYS: Record<SectionId, Key[]> = {
  reviews: ["enabled", "trigger", "label", "instructions", "killed"],
  tests: ["verify_tests", "require_tests"],
  labels: ["auto_labels", "auto_label_allow", "auto_label_requires", "auto_label_guide"],
  merge: ["auto_merge", "merge_method", "require_human_approval", "deploy_label", "deploy_workflows"],
  "after-merge": ["auto_tag", "tag_mode", "tag_prefix", "tag_batch_minutes", "health_check", "after_deploy", "after_deploy_hours", "after_deploy_auto_fix", "health_log_groups"],
  "release-notes": [
    "release_notes", "release_notes_branch", "release_notes_confluence_parent_id", "release_notes_confluence_container",
    "release_notes_confluence_space", "release_notes_email_webhook_url", "release_notes_email_webhook_secret",
    "release_notes_email_webhook_secret_clear", "release_notes_guide", "release_notes_instructions",
  ],
  reminders: ["reminders_enabled", "channels", "reminder_cooldown_hours"],
};

/** What the backend refuses with a bare 400, said before saving. */
function configProblem(cfg: ReviewerConfig): string | null {
  // Reminders may be on with no channel: they post nothing until one is
  // connected, and the section says so.
  if (!draftValid(cfg.channels, cfg.webhooks, false)) {
    return "Check the reminder webhook addresses: a Teams Workflows address or a Slack incoming webhook (https://hooks.slack.com/services/…).";
  }
  const email = cfg.release_notes_email_webhook_url.trim();
  if (email && !email.startsWith("https://")) return "The automation webhook URL for release notes must start with https://.";
  if (!/^\d*$/.test(cfg.release_notes_confluence_parent_id.trim())) return "The Confluence parent page id must be digits only.";
  if (cfg.instructions.length > 20_000) return "The review focus is too long (20,000 characters at most).";
  return null;
}

/** Turn a failed save into words: these endpoints answer with bare status codes. */
function saveError(e: unknown): string {
  const msg = e instanceof Error ? e.message : "";
  if (/\b403\b/.test(msg)) return "Only admins can change reviewer settings.";
  if (/\b400\b/.test(msg)) return "A value was not accepted. Check the webhook URLs and the Confluence page id.";
  if (/\b413\b/.test(msg)) return "The text is too long to save.";
  return msg && !/^API \d+/.test(msg) ? msg : "Could not save. Try again.";
}

/** The reviewer's state on this repo as one word. */
function stateOf(cfg: ReviewerConfig): StatusLook {
  if (cfg.killed) return { label: "Stopped", tone: "danger" };
  if (!cfg.enabled) return { label: "Off", tone: "muted" };
  return { label: "On", tone: "success" };
}

/** What the reviewer does on this repo, one plain sentence per area. */
function summaryLines(cfg: ReviewerConfig): string[] {
  if (cfg.killed) return ["Every reviewer action on this repo is stopped, whatever else is set below."];
  if (!cfg.enabled) return ["The reviewer ignores this repo. Turn it on under Reviews."];
  const lines = [
    cfg.trigger === "every_pr"
      ? `Reviews every pull request, and any labelled “${cfg.label || DEFAULTS.label}”.`
      : `Reviews pull requests labelled “${cfg.label || DEFAULTS.label}”.`,
  ];
  if (cfg.verify_tests) lines.push(`Runs the affected tests before it reviews${cfg.require_tests ? ", and requests changes when a behavior change comes without tests" : ""}.`);
  else lines.push(`Reads the code without running tests${cfg.require_tests ? ", and requests changes when a behavior change comes without tests" : ""}.`);
  if (cfg.auto_labels) lines.push("Adds the CI labels each pull request needs.");
  if (cfg.auto_merge) {
    const method = MERGE_METHODS.find((m) => m.value === cfg.merge_method)?.label.toLowerCase() ?? cfg.merge_method;
    lines.push(
      `Merges its own pull requests (${method}) once the branch's rules are met${cfg.require_human_approval ? "; people's pull requests also wait for a person's approval" : ""}.`,
    );
  } else {
    lines.push("Leaves merging to people.");
  }
  const after: string[] = [];
  if (cfg.auto_tag) after.push("tags a release");
  if (cfg.health_check) after.push("checks that the deploy passes");
  if (cfg.after_deploy === "every") after.push("watches every change after it deploys");
  if (after.length) lines.push(`After a merge it ${new Intl.ListFormat("en").format(after)}.`);
  if (cfg.release_notes) {
    const where = ["GitHub"];
    if (cfg.release_notes_confluence_parent_id) where.push("Confluence");
    if (cfg.release_notes_email_webhook_url) where.push("your automation webhook");
    lines.push(`Writes release notes for each tag (${where.join(", ")}).`);
  }
  if (cfg.reminders_enabled) {
    const where = channelsSummary(cfg.webhooks);
    lines.push(
      where
        ? `Reminds waiting reviewers in ${where}, at most every ${cfg.reminder_cooldown_hours} hours.`
        : "Reminds waiting reviewers once a Slack or Teams channel is connected for this repo.",
    );
  }
  return lines;
}

// ── Building blocks ─────────────────────────────────────────────────

const shortInput = "sm:w-64";

/** ?repo= (or ?scope=all) in the address, so a refresh or a shared link opens the same settings (the tabs carry ?section=). */
function writeParams(next: { repo?: string; scope?: string; section?: string }) {
  const url = new URL(window.location.href);
  for (const [k, v] of Object.entries(next)) {
    if (v) url.searchParams.set(k, v);
    else url.searchParams.delete(k);
  }
  window.history.replaceState(null, "", url.toString());
}

// ── The page ────────────────────────────────────────────────────────

function ReviewerConfigPage() {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [repos, setRepos] = useState<Repo[]>([]);
  const params = useSearchParams();
  // ?repo=owner/name keeps a refresh or a shared link on the same repo, read
  // on the first render with ?section= so the section opens on its repo.
  const [repo, setRepo] = useState(() => (params.get("section") === OLD_STANDARDS ? "" : params.get("repo") ?? ""));
  // "Settings for": All repositories (?scope=all, or no repo picked yet) or one repo.
  const [allScope, setAllScope] = useState(() => params.get("scope") === "all" || params.get("section") === OLD_STANDARDS || !params.get("repo"));
  const [loading, setLoading] = useState(false);
  // A failed load must not show the defaults as if they were saved: saving
  // them would overwrite the repo's real settings.
  const [loadFailed, setLoadFailed] = useState(false);
  // The edited settings against what the backend holds. A failed load counts
  // nothing as unsaved, so nothing can be saved over the real settings.
  const form = useDirtyForm<ReviewerConfig>(DEFAULTS, { disabled: loadFailed });
  const { values: cfg, reset: resetForm } = form;
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Reviewer settings are agent settings; null while your role loads.
  const { ready: meReady, can } = useCan();
  const isAdmin = meReady ? can("agent_settings") : null;
  const [logGroups, setLogGroups] = useState<string[]>([]);
  const [loadingLogGroups, setLoadingLogGroups] = useState(false);
  const [logGroupFilter, setLogGroupFilter] = useState("");
  // Org-wide review standards — team-level, applied to every repo's review.
  const [orgInstructions, setOrgInstructions] = useState("");
  const [orgSaved, setOrgSaved] = useState("");
  const [orgState, setOrgState] = useState<"loading" | "ready" | "error">("loading");
  const [savingOrg, setSavingOrg] = useState(false);
  const asked = params.get("section");
  const view: View = isView(asked) ? asked : "reviews";

  // Older links keep working: the shared standards are "All repositories" now,
  // and stale pull requests have their own page under Code review.
  useEffect(() => {
    if (asked === OLD_STALE) {
      const r = params.get("repo");
      window.location.replace(`/reviewer/stale?view=settings${r ? `&repo=${encodeURIComponent(r)}` : ""}`);
    } else if (asked === OLD_STANDARDS) {
      writeParams({ section: "", repo: "", scope: "all" });
    }
    // Only the address the page opened on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Members can read these settings; only admins can save them.
    api.listRepos().then((d) => setRepos(d.repos)).catch(() => {});
    // Load the connected AWS account's log groups for the health-check picker
    // (no free text — pick from the real list). Best-effort; empty if no account.
    setLoadingLogGroups(true);
    api
      .listAwsConnections()
      .then(async (d) => {
        const conn = d.connections[0];
        if (!conn) return;
        const lg = await api.discoverLogGroups(conn.connection_id);
        setLogGroups(lg.log_groups.map((g) => g.name));
      })
      .catch(() => {})
      .finally(() => setLoadingLogGroups(false));
  }, []);

  // Team-wide review standards (applies to every repo). Until they load, the
  // box stays read-only so a blank box can never be saved over them.
  const loadOrg = () => {
    setOrgState("loading");
    api
      .getOrgReviewInstructions()
      .then((d) => {
        setOrgInstructions(d.instructions || "");
        setOrgSaved(d.instructions || "");
        setOrgState("ready");
      })
      .catch(() => setOrgState("error"));
  };
  useEffect(loadOrg, []);

  useEffect(() => {
    if (!repo) return;
    let current = true;
    setLoading(true);
    setLoadFailed(false);
    setProblem(null);
    api
      .getReviewerConfig(repo)
      .then((c) => {
        if (!current) return;
        const next = { ...DEFAULTS, ...c, channels: draftFrom(c.webhooks) };
        resetForm(next);
      })
      .catch(() => {
        if (!current) return;
        resetForm(DEFAULTS);
        setLoadFailed(true);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [repo, reloadKey, resetForm]);

  const set = form.set;

  const unsavedKeys = form.dirtyKeys;
  const dirty = form.dirty;
  const orgDirty = orgState === "ready" && orgInstructions !== orgSaved;
  const isChanged = (...ks: Key[]) => ks.some((k) => !sameSetting(cfg[k], DEFAULTS[k]));
  // Only what the person just changed is marked; "differs from the default"
  // would sit on nearly every row of a configured repo.
  // Setup's opinion on the first field of a row: "Recommended" or "Custom".
  const setupMarks = useSetupMarks(repo);
  const marks = (...ks: Key[]) => ({ unsaved: form.isDirty(...ks), setup: ks[0] && SETUP_IDS[ks[0]] ? setupMarks.mark(SETUP_IDS[ks[0]]!, cfg[ks[0]]) : null });

  // Leaving with unsaved repo edits asks first (useDirtyForm); so do unsaved standards.
  useLeaveWarning(orgDirty);

  // Select a repo AND reflect it in the URL so the choice survives a refresh /
  // is shareable, mirroring /runs/detail?id= and /reviewer/detail?sk=.
  const selectRepo = async (r: string) => {
    if (r === repo) return;
    if (dirty) {
      const ok = await confirm({
        title: "Leave without saving?",
        message: `Your changes to ${repo} are not saved yet. Switching to ${r} drops them.`,
        confirmLabel: "Drop changes",
        cancelLabel: "Keep editing",
        destructive: true,
      });
      if (ok !== "primary") return;
    }
    setRepo(r);
    setAllScope(false);
    writeParams({ repo: r, scope: "" });
  };

  // The one scope control: "" is All repositories.
  const pickScope = async (r: string) => {
    if (r) {
      if (r !== repo) return selectRepo(r);
      setAllScope(false);
      writeParams({ repo: r, scope: "" });
      return;
    }
    if (allScope) return;
    if (dirty) {
      const ok = await confirm({
        title: "Leave without saving?",
        message: `Your changes to ${repo} are not saved yet. Switching to All repositories drops them.`,
        confirmLabel: "Drop changes",
        cancelLabel: "Keep editing",
        destructive: true,
      });
      if (ok !== "primary") return;
      form.discard();
    }
    setAllScope(true);
    writeParams({ scope: "all", section: "" });
  };

  const save = async () => {
    if (!repo || loadFailed) return;
    const found = configProblem(cfg);
    setProblem(found);
    if (found) return;
    setSaving(true);
    try {
      const { channels, webhooks, ...rest } = cfg;
      await api.updateReviewerConfig(repo, { ...rest, ...channelsPayload(channels, webhooks) });
      toast("Reviewer settings saved");
      // Re-read so a new webhook secret shows as saved and the form matches
      // what the backend kept (it trims and caps some values).
      setReloadKey((k) => k + 1);
    } catch (e) {
      const msg = saveError(e);
      setProblem(msg);
      toast(msg, "error");
    }
    setSaving(false);
  };

  const discard = () => {
    form.discard();
    setProblem(null);
  };

  const saveOrg = async () => {
    if (orgState !== "ready") return;
    setSavingOrg(true);
    try {
      await api.updateOrgReviewInstructions(orgInstructions);
      setOrgSaved(orgInstructions);
      toast("Review standards saved");
    } catch (e) {
      toast(saveError(e), "error");
    }
    setSavingOrg(false);
  };

  const readOnly = isAdmin === false;
  // A refused save reveals every option, so the field it names is in view.
  const reveal = (on: boolean) => on || !!problem;
  const state = stateOf(cfg);

  const repoReady = !!repo && !loading && !loadFailed;
  const viewTitle = SECTIONS.find((s) => s.id === view)?.title ?? "";
  // The tabs keep the repo, so each one opens the same repo's section and can be shared.
  const tabHref = (id: View) => {
    const q = new URLSearchParams({ ...(repo && !allScope ? { repo } : {}), ...(id === "reviews" ? {} : { section: id }) }).toString();
    return q ? `/reviewer/config?${q}` : "/reviewer/config";
  };
  // A dot on a tab with unsaved edits, as the save bar counts them. The
  // repo's own state (On, Off, Stopped) sits beside the repository picker and
  // the summary on Reviews says what each section does there.
  const tabs = SECTIONS.map((s) => {
    const unsaved = SECTION_KEYS[s.id].some((k) => unsavedKeys.includes(k));
    return {
      value: s.id,
      label: s.title,
      href: tabHref(s.id),
      count: unsaved ? <span aria-label="unsaved" className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn-solid" /> : undefined,
      countText: unsaved ? "unsaved" : undefined,
    };
  });

  // ?section=stop (older links) opens Reviews scrolled to Stop everything, once the settings are in.
  useEffect(() => {
    if (asked === STOP_SECTION && repoReady) document.getElementById(STOP_SECTION)?.scrollIntoView({ block: "center" });
  }, [asked, repoReady]);

  return (
    <Page>
      <PageHeader
        title="Reviewer settings"
        lead="What the pull request reviewer does. The review standards apply to all repositories; everything else is set one repository at a time."
      />

      <div className="mt-6">
        <SettingsScope
          repos={repos}
          value={allScope ? "" : repo}
          onChange={pickScope}
          after={
            allScope ? (
              orgDirty ? <span aria-label="unsaved" className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn-solid" /> : null
            ) : repoReady ? (
              <>
                <StatusText look={state} />
                <ScopeBadge state="per-repo" />
              </>
            ) : null
          }
        />
      </div>

      {!allScope && <ReviewInSetup repo={repo} available={setupMarks.available && !!repo} />}

      {!allScope && <Tabs label="Settings sections" value={view} items={tabs} />}

      <div className="mt-6 min-w-0">
        <div className="min-w-0" data-testid="reviewer-config-view" data-view={allScope ? "all" : view}>
          {readOnly && (
            <div className="mb-4">
              <Callout variant="neutral" title="You can view these settings">
                <p>Only admins can change them. Ask an admin on your team if something should be different.</p>
              </Callout>
            </div>
          )}
          {allScope ? (
            <>
            <StandardsSection
              state={orgState}
              value={orgInstructions}
              onChange={setOrgInstructions}
              onRetry={loadOrg}
              onSave={saveOrg}
              onDiscard={() => setOrgInstructions(orgSaved)}
              saving={savingOrg}
              dirty={orgDirty}
              readOnly={readOnly}
            />
            <p className="mt-6 max-w-prose text-sm text-fg-muted" data-testid="per-repo-note">
              Reviews, tests, CI labels, auto-merge, tags, release notes and reminders are set per repository: pick one under Settings for. Stale
              pull requests have their own settings on the{" "}
              <Link href="/reviewer/stale?view=settings" className={linkButton}>
                Stale PRs
              </Link>{" "}
              tab.
              <KeepReadyAccountLink />
            </p>
            </>
          ) : (
            <>
              {!repo ? null : loading ? (
                <div className="mt-6 space-y-4" aria-busy="true" aria-label="Loading settings">
                  <Skeleton className="h-28 w-full" />
                  <Skeleton className="h-40 w-full" />
                </div>
              ) : loadFailed ? (
                <div className="mt-6">
                  <Problem title={`Could not load the settings for ${repo}`} onRetry={() => setReloadKey((k) => k + 1)}>
                    Nothing is shown until they load, so the saved settings can&apos;t be overwritten by mistake. Try again.
                  </Problem>
                </div>
              ) : (
                <>
                  {view === "reviews" && (
                    <section aria-labelledby="rc-summary" className="mt-6 rounded-lg border border-line bg-surface p-4" data-testid="reviewer-summary">
                      <h2 id="rc-summary" className="min-w-0 wrap-anywhere text-sm font-semibold text-fg">
                        On {repo}
                      </h2>
                      <ul className="mt-2 space-y-1 text-sm text-fg-secondary">
                        {summaryLines(cfg).map((l) => (
                          <li key={l} className="flex gap-2">
                            <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-neutral-solid" />
                            <span className="min-w-0">{l}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-3 border-t border-line pt-3 text-sm text-fg-muted" data-testid="standards-also-apply">
                        The review standards for all repositories also apply here.{" "}
                        <button type="button" onClick={() => pickScope("")} className={`${linkButton} !text-sm`}>
                          Edit them
                        </button>
                      </p>
                    </section>
                  )}

                  <fieldset disabled={readOnly} className="mt-6 min-w-0">
                    <legend className="sr-only">
                      {viewTitle} settings for {repo}
                    </legend>

              {view === "reviews" && (
              <SettingsSection id="reviews" title="Reviews" description="Whether the reviewer looks at pull requests here, and what it pays attention to.">
                <SettingsRow
                  label="Enable reviewer for this repo"
                  help="Off: the reviewer ignores this repo entirely."
                  {...marks("enabled")}
                  layout="toggle"
                  control={({ labelId, helpId, inputId }) => <Switch id={inputId} checked={cfg.enabled} onChange={(v) => set("enabled", v)} labelledBy={labelId} describedBy={helpId} />}
                />
                <SettingsRow
                  layout="stacked"
                  label="Review"
                  help={TRIGGER_HELP[cfg.trigger] ?? TRIGGER_HELP.label}
                  {...marks("trigger")}
                  control={({ helpId }) => (
                    <div aria-describedby={helpId} data-testid="review-trigger">
                      <Segmented
                        label="Review"
                        options={[
                          { value: "label", label: `When labelled ${cfg.label || DEFAULTS.label}` },
                          { value: "every_pr", label: "Every pull request" },
                        ]}
                        value={cfg.trigger === "every_pr" ? "every_pr" : "label"}
                        onChange={(v: ReviewTrigger) => set("trigger", v)}
                      />
                    </div>
                  )}
                />
                <SettingsRow
                  layout="stacked"
                  label="Trigger label"
                  help={
                    cfg.trigger === "every_pr"
                      ? "Add this label to ask for a review by hand, for example on a commit already reviewed."
                      : "Add this label to a pull request to have it reviewed."
                  }
                  {...marks("label")}
                  control={({ inputId, helpId }) => (
                    <input id={inputId} aria-describedby={helpId} value={cfg.label} onChange={(e) => set("label", e.target.value)} placeholder="ch-review" className={monoInputClass} />
                  )}
                />
                <SettingsRow
                  layout="stacked"
                  label="Review focus"
                  help="Optional. What to look at closely on this repo, on top of the team standards and the repo's AGENTS.md. A line written with MUST, MUST NOT, NEVER, REQUIRED or ALWAYS in capitals is a required rule: a change that breaks it gets changes requested. Other lines are advice."
                  {...marks("instructions")}
                  control={({ inputId, helpId }) => (
                    <MarkdownEditor
                      id={inputId}
                      aria-describedby={helpId}
                      variant="instructions"
                      value={cfg.instructions}
                      onChange={(v) => set("instructions", v)}
                      minRows={4}
                      readOnly={readOnly}
                      emptyText="No extra focus for this repo."
                      previewNote="The reviewer reads this as written, on top of the team standards."
                      placeholder="For example: pay special attention to auth changes and database migrations."
                      testId="review-focus"
                    />
                  )}
                />
              </SettingsSection>
              )}

              {view === "tests" && (
              <SettingsSection id="tests" title="Tests">
                <SettingsRow
                  label="Check the change by running tests"
                  help="Runs the affected tests and build in a sandbox; a clear failure requests changes. Slower, and uses build minutes."
                  {...marks("verify_tests")}
                  layout="toggle"
                  control={({ labelId, helpId, inputId }) => <Switch id={inputId} checked={cfg.verify_tests} onChange={(v) => set("verify_tests", v)} labelledBy={labelId} describedBy={helpId} />}
                />
                <SettingsRow
                  label="Require tests"
                  help="Requests changes when new or changed behavior comes without tests."
                  more={
                    <p>
                      New features need new tests; changed or fixed behavior needs its tests added or updated. CoderHelm writes those tests itself
                      when it plans and codes a change (following your AGENTS.md / CLAUDE.md test conventions). The reviewer requests changes for a
                      missing or stale test and says what to test, where, and with which case. A package with no test runner is not exempt: the
                      review says which runner, script and config to add, matching the rest of the repo, and on CoderHelm&apos;s own pull
                      requests its fix round adds them. Only these are exempt, checked against the changed files: docs only, config or
                      dependency versions only, generated files only, tests only, and a refactor with the existing test that covers it.
                    </p>
                  }
                  {...marks("require_tests")}
                  layout="toggle"
                  control={({ labelId, helpId, inputId }) => <Switch id={inputId} checked={cfg.require_tests} onChange={(v) => set("require_tests", v)} labelledBy={labelId} describedBy={helpId} />}
                />
              </SettingsSection>
              )}

              {view === "labels" && (
              <SettingsSection id="labels" title="CI labels">
                <SettingsRow
                  label="Add CI labels from what the PR changes"
                  help="Adds the labels a pull request needs, such as e2e areas or a staging deploy, from the files it touches. It only adds labels, never removes them."
                  more={
                    <p>
                      It works from the repo itself: the labels your AGENTS.md / CLAUDE.md document, their GitHub descriptions, and any mapping files
                      the docs point to, so documenting a new label is all it takes. The review says why each label was added.
                    </p>
                  }
                  {...marks("auto_labels")}
                  layout="toggle"
                  control={({ labelId, helpId, inputId }) => <Switch id={inputId} checked={cfg.auto_labels} onChange={(v) => set("auto_labels", v)} labelledBy={labelId} describedBy={helpId} />}
                >
                  {reveal(cfg.auto_labels) && (
                    <SettingsDisclosure summary="Overrides (optional)" defaultOpen={isChanged("auto_label_allow", "auto_label_requires", "auto_label_guide") || !!problem}>
                      <Field
                        label="Labels it may add"
                        {...marks("auto_label_allow")}
                        help={
                          <>
                            Empty: the labels the repo&apos;s AGENTS.md / CLAUDE.md name (production labels are never picked that way). Set this to pin an
                            exact list, comma separated names or <Code>PREFIX*</Code>; nothing outside it is ever added.
                          </>
                        }
                        mono
                        value={cfg.auto_label_allow}
                        onChange={(e) => set("auto_label_allow", e.target.value)}
                        placeholder="E2E:*, CI:E2E, CI:DEPLOY_STAGING"
                      />
                      <Field
                        as="textarea"
                        label="Required companions"
                        {...marks("auto_label_requires")}
                        help={
                          <>
                            Usually not needed: the reviewer follows what your docs say. Use this to guarantee it, one rule per line,{" "}
                            <Code>label -&gt; label, label</Code> (<Code>PREFIX*</Code> works on the left).
                          </>
                        }
                        mono
                        rows={3}
                        value={cfg.auto_label_requires}
                        onChange={(e) => set("auto_label_requires", e.target.value)}
                        placeholder={"E2E:join -> CI:DEPLOY_STAGING"}
                      />
                      <Field as="custom" label="Guidance" {...marks("auto_label_guide")} help="When to use which label, in your own words.">
                        {(ids) => (
                          <MarkdownEditor
                            {...ids}
                            variant="instructions"
                            value={cfg.auto_label_guide}
                            onChange={(v) => set("auto_label_guide", v)}
                            minRows={3}
                            readOnly={readOnly}
                            emptyText="No guidance."
                            placeholder="For example: areas and the code they cover are in e2e/test-map.json."
                          />
                        )}
                      </Field>
                    </SettingsDisclosure>
                  )}
                </SettingsRow>
              </SettingsSection>
              )}

              {view === "merge" && (
              <SettingsSection id="merge" title="Auto-merge" description="On by default. CoderHelm merges its own pull request once the repo's own rules are met: the approvals the branch requires and every check green. It never bypasses branch protection or required reviews; when the repo needs a person's approval, it waits for it. It only merges the exact commit it reviewed; a later push blocks the merge.">
                <SettingsRow
                  label="Auto-merge on approve"
                  help="Merges once the review approves, the branch's required approvals are in and every check has passed."
                  {...marks("auto_merge")}
                  layout="toggle"
                  control={({ labelId, helpId, inputId }) => <Switch id={inputId} checked={cfg.auto_merge} onChange={(v) => set("auto_merge", v)} labelledBy={labelId} describedBy={helpId} />}
                >
                  {reveal(cfg.auto_merge) && (
                    <>
                      <Field as="custom" label="Merge method" {...marks("merge_method")}>
                        {() => <Segmented label="Merge method" options={MERGE_METHODS} value={cfg.merge_method} onChange={(v) => set("merge_method", v)} />}
                      </Field>
                      <Field
                        label="Deploy labels (optional)"
                        {...marks("deploy_label")}
                        help={
                          <>
                            Added to CoderHelm&apos;s own pull requests when it opens them, and to people&apos;s once they are cleared to merge, so your
                            deploy, preview or e2e CI runs. Auto-merge waits for that CI too. Comma separate several, for example{" "}
                            <Code>E2E:IOS,E2E:ANDROID</Code>. Empty: skip.
                          </>
                        }
                        mono
                        value={cfg.deploy_label}
                        onChange={(e) => set("deploy_label", e.target.value)}
                        placeholder="deploy-staging"
                      />
                    </>
                  )}
                </SettingsRow>
                <SettingsRow
                  label="Also require a person's approval on people's pull requests"
                  help="A person's pull request also waits for an approval from a person. CoderHelm's own pull requests follow the branch's rules: they wait for a person exactly when the branch requires a review."
                  recommended
                  {...marks("require_human_approval")}
                  layout="toggle"
                  control={({ labelId, helpId, inputId }) => (
                    <Switch id={inputId} checked={cfg.require_human_approval} onChange={(v) => set("require_human_approval", v)} labelledBy={labelId} describedBy={helpId} />
                  )}
                />
                {/* A row's padding, so the field sits inside the box like the rows above it. */}
                <div className="min-w-0 px-4 py-4">
                <Field
                  label="Deploy workflows (optional)"
                  {...marks("deploy_workflows")}
                  help={
                    <>
                      Analytics counts a deploy when a workflow job declares an environment, or the workflow&apos;s name says deploy. Name any
                      other workflow that deploys, with where it goes, for example <Code>apply.yml=production</Code>. Comma separate several.
                    </>
                  }
                  mono
                  value={cfg.deploy_workflows ?? ""}
                  onChange={(e) => set("deploy_workflows", e.target.value)}
                  placeholder="apply.yml=production"
                />
                </div>
              </SettingsSection>
              )}

              {view === "after-merge" && (
              <SettingsSection id="after-merge" title="After merge" description="What happens once a pull request has merged.">
                <SettingsRow
                  label="Tag after merge"
                  help="Cuts a release tag on the merged commit."
                  {...marks("auto_tag")}
                  layout="toggle"
                  control={({ labelId, helpId, inputId }) => <Switch id={inputId} checked={cfg.auto_tag} onChange={(v) => set("auto_tag", v)} labelledBy={labelId} describedBy={helpId} />}
                >
                  {reveal(cfg.auto_tag) && (
                    <>
                      <Field as="custom" label="Tag style" {...marks("tag_mode")}>
                        {() => <Segmented label="Tag style" options={TAG_MODES} value={cfg.tag_mode} onChange={(v) => set("tag_mode", v)} />}
                      </Field>
                      <Field
                        label="Tag prefix"
                        {...marks("tag_prefix")}
                        help={
                          cfg.tag_mode === "date"
                            ? <>Tags look like <Code>{cfg.tag_prefix}YYYYMMDD-HHMMSS</Code> (a timestamp, not a version).</>
                            : <>Tags look like <Code>{cfg.tag_prefix}1.2.4</Code>: the next patch after the latest <Code>{cfg.tag_prefix}X.Y.Z</Code>.</>
                        }
                        mono
                        controlClassName="sm:w-32"
                        value={cfg.tag_prefix}
                        onChange={(e) => set("tag_prefix", e.target.value)}
                        placeholder="v"
                      />
                      <Field
                        label="Batch window (minutes)"
                        {...marks("tag_batch_minutes")}
                        help={
                          cfg.tag_batch_minutes === 0
                            ? "0: every merge gets its own tag right away."
                            : `Merges within ${cfg.tag_batch_minutes} minutes share one tag, on the latest commit.`
                        }
                        type="number"
                        min={0}
                        max={360}
                        value={cfg.tag_batch_minutes}
                        onChange={(e) => set("tag_batch_minutes", Math.max(0, Math.min(360, Math.floor(Number(e.target.value) || 0))))}
                        controlClassName="sm:w-32"
                        placeholder="15"
                      />
                    </>
                  )}
                </SettingsRow>
                <SettingsRow
                  label="Health check after merge"
                  help="Says whether the deploy itself passed: it follows the merge's checks and jobs until they finish and names any new failure. It never rolls back."
                  {...marks("health_check")}
                  layout="toggle"
                  control={({ labelId, helpId, inputId }) => <Switch id={inputId} checked={cfg.health_check} onChange={(v) => set("health_check", v)} labelledBy={labelId} describedBy={helpId} />}
                />
                <SettingsRow
                  label="Watch changes after they deploy"
                  help="Starts once the change is in production: says whether the problem it was for stopped, and whether anything got worse. It never merges or reverts by itself."
                  more={
                    <p>
                      It holds the errors in your logs against the same hours of earlier days, and reads your alerts and error tracker. When something got
                      worse, the person who merged the change is told once, and can start a fix or open a revert.
                    </p>
                  }
                  {...marks("after_deploy")}
                  testId="after-deploy-setting"
                  control={() => (
                    <Segmented
                      label="Whose merged pull requests to watch"
                      options={AFTER_DEPLOY}
                      value={cfg.after_deploy}
                      onChange={(v) => set("after_deploy", v as ReviewerConfig["after_deploy"])}
                    />
                  )}
                >
                  {cfg.after_deploy !== "off" && (
                    <>
                    <Field as="custom" label="How long to watch" {...marks("after_deploy_hours")}>
                      {() => (
                        <Segmented
                          label="How long to watch"
                          options={hoursOptions(cfg.after_deploy_hours)}
                          value={String(cfg.after_deploy_hours)}
                          onChange={(v) => set("after_deploy_hours", Number(v))}
                        />
                      )}
                    </Field>
                    <div className="min-w-0">
                      <div className="mb-1.5 flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-fg">Log groups to read</p>
                        <RowMarks {...marks("health_log_groups")} />
                      </div>
                      {logGroups.length === 0 ? (
                        <p className="text-sm text-fg-muted">
                          {loadingLogGroups ? (
                            "Loading log groups…"
                          ) : (
                            <>
                              No AWS account connected. <Link href="/settings/integrations/aws/" className={linkButton}>Connect one</Link> so
                              CoderHelm can say whether errors rose. Alerts and the error tracker are read without it.
                            </>
                          )}
                        </p>
                      ) : (
                        <>
                          <input
                            type="search"
                            aria-label="Search log groups"
                            value={logGroupFilter}
                            onChange={(e) => setLogGroupFilter(e.target.value)}
                            placeholder={`Search ${logGroups.length} log groups…`}
                            className={`${inputClass} mb-2`}
                          />
                          {(() => {
                            const q = logGroupFilter.trim().toLowerCase();
                            const shown = q ? logGroups.filter((lg) => lg.toLowerCase().includes(q)) : logGroups;
                            return (
                              <div className="max-h-48 overflow-y-auto rounded-lg border border-line bg-canvas">
                                {shown.length === 0 ? (
                                  <p className="px-3 py-2 text-sm text-fg-muted">No log groups match “{logGroupFilter}”.</p>
                                ) : (
                                  shown.map((lg) => {
                                    const on = cfg.health_log_groups.includes(lg);
                                    const full = !on && cfg.health_log_groups.length >= MAX_LOG_GROUPS;
                                    return (
                                      <label key={lg} className={`flex min-h-9 items-center gap-3 px-3 py-1.5 text-sm text-fg-secondary ${full ? "opacity-50" : "cursor-pointer hover:bg-hover"}`}>
                                        <input
                                          type="checkbox"
                                          checked={on}
                                          disabled={full}
                                          onChange={() => set("health_log_groups", on ? cfg.health_log_groups.filter((g) => g !== lg) : [...cfg.health_log_groups, lg])}
                                          className="h-4 w-4 shrink-0 accent-fg"
                                        />
                                        <span className="min-w-0 wrap-anywhere font-mono text-xs">{lg}</span>
                                      </label>
                                    );
                                  })
                                )}
                              </div>
                            );
                          })()}
                          {cfg.health_log_groups.length > 0 && (
                            <p className="mt-1.5 text-xs text-fg-muted">
                              {cfg.health_log_groups.length} chosen
                              {cfg.health_log_groups.length > READ_LOG_GROUPS && `. CoderHelm reads the first ${READ_LOG_GROUPS} for each change.`}
                              {cfg.health_log_groups.length >= MAX_LOG_GROUPS && ". Clear one to pick another."}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                    <div className="flex min-w-0 items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p id="after-deploy-auto-fix" className="text-sm font-medium text-fg">Start a fix when something got worse</p>
                          <RowMarks {...marks("after_deploy_auto_fix")} />
                        </div>
                        <p id="after-deploy-auto-fix-help" className="mt-0.5 max-w-prose text-sm text-fg-muted">
                          Off, a person starts it. On, CoderHelm starts one by itself, within your token limits, and opens a pull request for your team to review.
                        </p>
                      </div>
                      <Switch checked={cfg.after_deploy_auto_fix} onChange={(v) => set("after_deploy_auto_fix", v)} labelledBy="after-deploy-auto-fix" describedBy="after-deploy-auto-fix-help" />
                    </div>
                    </>
                  )}
                </SettingsRow>
              </SettingsSection>
              )}

              {view === "release-notes" && (
              <SettingsSection id="release-notes" title="Release notes">
                <SettingsRow
                  label="Write release notes for each release tag"
                  help="Writes GitHub release notes and a short summary for stakeholders from the pull requests and tickets since the last tag."
                  more={
                    <>
                      <p>
                        It runs when a release tag is created on the release branch, by CoderHelm (Tag after merge), a person or CI. It follows your
                        repo&apos;s release notes guide when it has one. CoderHelm only tags after an approved, green merge, so the tag is the approval.
                      </p>
                      <p>Changes it can&apos;t explain from the pull request or ticket are listed as written, never guessed.</p>
                    </>
                  }
                  {...marks("release_notes")}
                  layout="toggle"
                  control={({ labelId, helpId, inputId }) => <Switch id={inputId} checked={cfg.release_notes} onChange={(v) => set("release_notes", v)} labelledBy={labelId} describedBy={helpId} />}
                >
                  {reveal(cfg.release_notes) && (
                    <>
                      <Field
                        label="Release branch"
                        {...marks("release_notes_branch")}
                        help={<>Only tags on merges into this branch get notes, for example <Code>main</Code> when features merge into <Code>develop</Code>. Empty: the default branch.</>}
                        mono
                        value={cfg.release_notes_branch}
                        onChange={(e) => set("release_notes_branch", e.target.value)}
                        placeholder="main"
                      />

                      <SettingsDisclosure
                        summary="Publish to Confluence"
                        defaultOpen={isChanged("release_notes_confluence_parent_id", "release_notes_confluence_container", "release_notes_confluence_space") || !!problem}
                      >
                        <p className="text-sm text-fg-muted">
                          Entries go under the parent page, in a &ldquo;{cfg.release_notes_confluence_container || "Changelog"}&rdquo; page with one page per
                          year, newest at the top, through the CoderHelm app in Jira (it needs Confluence access). Leave the parent empty to skip Confluence.
                        </p>
                        <div className="grid min-w-0 gap-4 sm:grid-cols-3">
                          <Field label="Parent page id" {...marks("release_notes_confluence_parent_id")} mono inputMode="numeric" value={cfg.release_notes_confluence_parent_id} onChange={(e) => set("release_notes_confluence_parent_id", e.target.value.replace(/\D/g, ""))} placeholder="123456789" />
                          <Field label="Changelog page title" {...marks("release_notes_confluence_container")} value={cfg.release_notes_confluence_container} onChange={(e) => set("release_notes_confluence_container", e.target.value)} placeholder="Changelog" />
                          <Field label="Space key (for reference)" {...marks("release_notes_confluence_space")} mono value={cfg.release_notes_confluence_space} onChange={(e) => set("release_notes_confluence_space", e.target.value)} placeholder="ENG" />
                        </div>
                      </SettingsDisclosure>

                      <SettingsDisclosure
                        summary="Send to an automation webhook"
                        defaultOpen={isChanged("release_notes_email_webhook_url") || !!cfg.release_notes_email_webhook_secret_set || !!problem}
                      >
                        <Field
                          label="Automation webhook URL"
                          {...marks("release_notes_email_webhook_url")}
                          help={
                            <>
                              After the Confluence entry, CoderHelm POSTs <Code>subject</Code>, <Code>summary_html</Code>, <Code>summary_markdown</Code>,{" "}
                              <Code>confluence_url</Code>, <Code>release_url</Code>, <Code>repo</Code>, <Code>tag</Code> and <Code>date</Code> here, for
                              example to an Atlassian Automation rule that emails your IT list. Failures post to the reminder channels below.
                            </>
                          }
                          mono
                          value={cfg.release_notes_email_webhook_url}
                          onChange={(e) => set("release_notes_email_webhook_url", e.target.value)}
                          placeholder="https://api-private.atlassian.com/automation/webhooks/…"
                        />
                        <Field
                          as="custom"
                          label="Webhook secret (optional)"
                          {...marks("release_notes_email_webhook_secret", "release_notes_email_webhook_secret_clear")}
                          help={<>Sent as the <Code>X-Automation-Webhook-Token</Code> header and never shown again.</>}
                        >
                          {({ id, "aria-describedby": describedBy }) => (
                            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                              <input
                                id={id}
                                aria-label="Automation webhook secret"
                                aria-describedby={describedBy}
                                type="password"
                                autoComplete="off"
                                value={cfg.release_notes_email_webhook_secret ?? ""}
                                onChange={(e) => set("release_notes_email_webhook_secret", e.target.value)}
                                className={`${monoInputClass} ${shortInput}`}
                                placeholder={cfg.release_notes_email_webhook_secret_set ? "Saved. Type to replace" : "None saved"}
                              />
                              {cfg.release_notes_email_webhook_secret_set && (
                                <label className="flex items-center gap-2 text-sm text-fg-muted">
                                  <input
                                    type="checkbox"
                                    checked={!!cfg.release_notes_email_webhook_secret_clear}
                                    onChange={(e) => set("release_notes_email_webhook_secret_clear", e.target.checked)}
                                    className="h-4 w-4 accent-fg"
                                  />
                                  Remove saved secret
                                </label>
                              )}
                            </div>
                          )}
                        </Field>
                      </SettingsDisclosure>

                      <SettingsDisclosure summary="How it writes (optional)" defaultOpen={isChanged("release_notes_guide", "release_notes_instructions")}>
                        <Field label="Writing guide" {...marks("release_notes_guide")} help="A file in the repo to follow. Empty: found on its own, for example RELEASE_NOTES.md." mono value={cfg.release_notes_guide} onChange={(e) => set("release_notes_guide", e.target.value)} placeholder="docs/RELEASE_NOTES.md" />
                        <Field as="custom" label="Instructions" {...marks("release_notes_instructions")}>
                          {(ids) => (
                            <MarkdownEditor
                              {...ids}
                              variant="instructions"
                              value={cfg.release_notes_instructions}
                              onChange={(v) => set("release_notes_instructions", v)}
                              minRows={3}
                              readOnly={readOnly}
                              emptyText="No instructions."
                              placeholder="For example: the audience is the IT help desk."
                            />
                          )}
                        </Field>
                      </SettingsDisclosure>
                    </>
                  )}
                </SettingsRow>
              </SettingsSection>
              )}

              {view === "reminders" && (
              <SettingsSection id="reminders" title="Review reminders">
                <SettingsRow
                  label="Remind reviewers in Microsoft Teams or Slack"
                  help={
                    cfg.webhooks && channelsSummary(cfg.webhooks)
                      ? "About every 20 minutes, posts open pull requests still waiting on their requested reviewers."
                      : "On by default. About every 20 minutes, posts open pull requests still waiting on their requested reviewers, once a Slack or Teams channel is connected below. With none connected, nothing is posted."
                  }
                  {...marks("reminders_enabled")}
                  layout="toggle"
                  control={({ labelId, helpId, inputId }) => <Switch id={inputId} checked={cfg.reminders_enabled} onChange={(v) => set("reminders_enabled", v)} labelledBy={labelId} describedBy={helpId} />}
                >
                  {reveal(cfg.reminders_enabled) && (
                    <>
                      <div className="min-w-0">
                        <ChannelPicker
                          idPrefix="reminders"
                          draft={cfg.channels}
                          saved={cfg.webhooks}
                          onChange={(d) => set("channels", d)}
                          destination={{ destination: "reviewer", repo }}
                        />
                      </div>
                      <Field
                        label="Wait before reminding again (hours)"
                        {...marks("reminder_cooldown_hours")}
                        help="It also reminds again after a new commit."
                        type="number"
                        min={1}
                        max={168}
                        value={cfg.reminder_cooldown_hours}
                        onChange={(e) => set("reminder_cooldown_hours", Math.max(1, Math.min(168, Number(e.target.value) || 1)))}
                        controlClassName="sm:w-32"
                      />
                    </>
                  )}
                </SettingsRow>
              </SettingsSection>
              )}

              {view === "reviews" && (
              <div className="mt-10 empty:hidden">
                <KeepReadyRepoSetting repo={repo} readOnly={readOnly} />
              </div>
              )}

              {/* The danger zone, last on Reviews: it overrides every section. */}
              {view === "reviews" && (
              <div className="mt-10">
              <SettingsSection id={STOP_SECTION} title="Stop everything" danger>
                <SettingsRow
                  label="Stop everything"
                  help="Stops every reviewer action on this repo at once, whatever the other sections say. Use it if something goes wrong."
                  {...marks("killed")}
                  layout="toggle"
                  control={({ labelId, helpId, inputId }) => <Switch id={inputId} checked={cfg.killed} onChange={(v) => set("killed", v)} labelledBy={labelId} describedBy={helpId} />}
                />
              </SettingsSection>
              </div>
              )}
                  </fieldset>

                  {/* One save bar for the repo's settings, whichever section is open. */}
                  {!readOnly && (
                    <SaveBar
                      persistent
                      count={unsavedKeys.length}
                      context={repo}
                      problem={problem}
                      onSave={save}
                      onDiscard={discard}
                      saving={saving}
                      saveLabel="Save settings"
                    />
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </Page>
  );
}

/** Team-wide standards: one text for every repo, its own view with its own save bar. */
function StandardsSection({
  state,
  value,
  onChange,
  onRetry,
  onSave,
  onDiscard,
  saving,
  dirty,
  readOnly,
}: {
  state: "loading" | "ready" | "error";
  value: string;
  onChange: (v: string) => void;
  onRetry: () => void;
  onSave: () => void;
  onDiscard: () => void;
  saving: boolean;
  dirty: boolean;
  readOnly: boolean;
}) {
  return (
    <section id="standards" aria-labelledby="standards-heading" className="min-w-0">
      <h2 id="standards-heading" className="text-sm font-semibold text-fg">All repositories</h2>
      <p className="mt-1 max-w-prose text-sm text-fg-muted">Shared by all of your repos and saved here, separately from each repo&apos;s own settings.</p>
      <div className="mt-3 rounded-lg border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="org-standards" className="text-sm font-medium text-fg">Review standards for every repo</label>
          <RowMarks unsaved={dirty} />
        </div>
        <p id="org-standards-help" className="mt-0.5 mb-3 max-w-prose text-sm text-fg-muted">
          Applied to every repo&apos;s review, on top of each repo&apos;s own focus and its AGENTS.md. Put shared conventions here: error handling,
          auth, naming, security expectations.
        </p>
        {state === "error" ? (
          <Problem title="Could not load the review standards" onRetry={onRetry}>
            Saving is off until they load, so they can&apos;t be replaced by a blank box. Try again.
          </Problem>
        ) : (
          <MarkdownEditor
            id="org-standards"
            aria-describedby="org-standards-help"
            variant="instructions"
            value={value}
            onChange={onChange}
            disabled={state !== "ready"}
            readOnly={readOnly}
            minRows={5}
            emptyText="No standards yet."
            previewNote="The reviewer reads this as written, on every repo."
            placeholder={state === "loading" ? "Loading…" : "For example: use our error handling wrapper in every handler. Flag any new dependency. Never log secrets."}
            testId="org-standards"
          />
        )}
      </div>
      {!readOnly && state === "ready" && (
        <SaveBar
          persistent
          count={dirty ? 1 : 0}
          context="all repositories"
          onSave={onSave}
          onDiscard={onDiscard}
          saving={saving}
          saveLabel="Save standards"
          testId="standards-save-bar"
        />
      )}
    </section>
  );
}
