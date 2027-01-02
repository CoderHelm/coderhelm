// The dashboard reads runs, plans and review sessions through the public API, whose schemas
// are generated from the gateway's code (src/lib/openapi-fields.ts lists their
// fields). Each line below fails `npm run typecheck` when the dashboard's type
// reads a field the gateway's schema does not have, naming the field, so a
// field dropped on the server can't quietly render as an empty value.
// Nothing here runs; it is checked by the compiler only.

import type { OpenApiFields } from "./openapi-fields";
import type { ActivityGroup, ActivityItem, AnswerRunResult, OverviewFile, ReviewMovedCode, ReviewReadingGroup, Plan, Review, ReviewOverview, ReviewSession, Run, RunAnswer, RunListItem, RunCheck, RunChecks, RunPrReview, RunDetail, RunDraftHold, RunDraftHoldReason, RunMergeStanding, RunOutsideCause, RunPreview, RunPreviewCheck, RunPreviewShot, RunQuestion, RunUiProof, RunUiProofAssertion, RunUiProofCriterion, RunUiProofGap, RunUiProofLeg, RunUiProofLook, RunUiProofSide, RunTrigger, SessionCheck, SessionStep, SessionVerification, Task, api } from "./api";

type Answer<K extends keyof typeof api> = Awaited<ReturnType<(typeof api)[K]>>;

/** The dashboard type's fields the schema lacks; `never` when it has them all. */
type Undocumented<T, S extends keyof OpenApiFields> = Exclude<keyof T, OpenApiFields[S]>;

/** Compiles only when given `never`. */
type None<T extends never> = T;

// The runs list and one run (the run detail page).
export type RunsPageContract = None<Undocumented<Answer<"listRuns">, "RunsPage">>;
export type RunListContract = None<Undocumented<RunListItem, "RunSummary">>;
// `questions_closed` is newer than the committed schema: a server without it leaves the page as it was.
export type RunContract = None<Undocumented<Omit<RunDetail, "questions_closed">, "Run">>;
// The checks on a run's pull request, and the reviewer's verdict on it.
export type RunChecksContract = None<Undocumented<RunChecks, "RunChecks">>;
export type RunCheckContract = None<Undocumented<RunCheck, "RunCheck">>;
export type RunCheckCountsContract = None<Undocumented<RunChecks["counts"], "RunCheckCounts">>;
export type RunPrReviewContract = None<Undocumented<RunPrReview, "RunPrReview">>;
// How a run was started (the runs list and the run page's header).
export type RunTriggerContract = None<Undocumented<RunTrigger, "RunTrigger">>;
// What a run asked, the answers given in CoderHelm, and answering.
export type RunQuestionContract = None<Undocumented<RunQuestion, "RunQuestion">>;
export type RunAnswerContract = None<Undocumented<RunAnswer, "RunAnswer">>;
export type AnswerRunContract = None<Undocumented<AnswerRunResult, "AnswerRunResult">>;
// Why a finished run's pull request is still a draft, and what to do about each reason.
export type RunDraftHoldContract = None<Undocumented<RunDraftHold, "RunDraftHold">>;
export type RunDraftHoldReasonContract = None<Undocumented<RunDraftHoldReason, "RunDraftHoldReason">>;
// Where a finished run's pull request stands on its way to merge, and whether a person has to act.
export type RunMergeStandingContract = None<Undocumented<RunMergeStanding, "RunMergeStanding">>;
// What a failing check waits on outside the code.
export type RunOutsideCauseContract = None<Undocumented<RunOutsideCause, "RunOutsideCause">>;
// Where the preview of a web change stands: its deploy, its end-to-end checks and the pages captured.
export type RunPreviewContract = None<Undocumented<RunPreview, "RunPreview">>;
export type RunPreviewCheckContract = None<Undocumented<RunPreviewCheck, "RunPreviewCheck">>;
export type RunPreviewShotContract = None<Undocumented<RunPreviewShot, "RunPreviewShot">>;
// The UI proof of the pull request's head: each criterion on the head and the base, with its frames, video and trace.
export type RunUiProofContract = None<Undocumented<RunUiProof, "RunUiProof">>;
export type RunUiProofLookContract = None<Undocumented<RunUiProofLook, "RunUiProofLook">>;
export type RunUiProofCriterionContract = None<Undocumented<RunUiProofCriterion, "RunUiProofCriterion">>;
export type RunUiProofLegContract = None<Undocumented<RunUiProofLeg, "RunUiProofLeg">>;
export type RunUiProofAssertionContract = None<Undocumented<RunUiProofAssertion, "RunUiProofAssertion">>;
export type RunUiProofSideContract = None<Undocumented<RunUiProofSide, "RunUiProofSide">>;
export type RunUiProofGapContract = None<Undocumented<RunUiProofGap, "RunUiProofGap">>;

// Plans and their tasks (the plan pages and the runs they start).
export type PlansPageContract = None<Undocumented<Answer<"listPlans">, "PlansPage">>;
export type PlanContract = None<Undocumented<Answer<"getPlan">, "PlanWithTasks">>;
export type PlanListContract = None<Undocumented<Omit<Plan, "tasks">, "Plan">>;
export type TaskContract = None<Undocumented<Task, "PlanTask">>;

// A review's session (the page a PR's "CoderHelm review" check links to).
export type ReviewSessionContract = None<Undocumented<ReviewSession, "ReviewSession">>;
// One review (the review page), with the session that produced it.
export type ReviewContract = None<Undocumented<Review, "Review">>;
export type SessionStepContract = None<Undocumented<SessionStep, "SessionStep">>;
// What the reviewer did while it read the PR, and the overview it posted.
export type ActivityGroupContract = None<Undocumented<ActivityGroup, "ActivityGroup">>;
export type ActivityItemContract = None<Undocumented<ActivityItem, "ActivityItem">>;
export type ReviewOverviewContract = None<Undocumented<ReviewOverview, "ReviewOverview">>;
export type OverviewFileContract = None<Undocumented<OverviewFile, "OverviewFile">>;
export type ReviewReadingGroupContract = None<Undocumented<ReviewReadingGroup, "ReviewReadingGroup">>;
export type ReviewMovedCodeContract = None<Undocumented<ReviewMovedCode, "ReviewMovedCode">>;
// The checks the review ran on the change.
export type SessionVerificationContract = None<Undocumented<SessionVerification, "SessionVerification">>;
export type SessionCheckContract = None<Undocumented<SessionCheck, "SessionCheck">>;
// Voyages: the list, one voyage, its items and the item panel, Create's answer
// and a stuck item's replan page (src/lib/voyages.ts).
export type VoyageListContract = None<Undocumented<import("./voyages").VoyageList, "VoyageList">>;
export type VoyageSummaryContract = None<Undocumented<import("./voyages").VoyageSummary, "VoyageSummary">>;
export type VoyageContract = None<Undocumented<import("./voyages").Voyage, "Voyage">>;
export type VoyageItemContract = None<Undocumented<import("./voyages").Item, "Item">>;
export type VoyageMilestoneContract = None<Undocumented<import("./voyages").Milestone, "Milestone">>;
export type VoyageSettingsContract = None<Undocumented<import("./voyages").Settings, "Settings">>;
export type VoyageForecastContract = None<Undocumented<import("./voyages").Forecast, "Forecast">>;
export type VoyageItemDetailContract = None<Undocumented<import("./voyages").ItemDetail, "ItemDetail">>;
export type VoyageCreateResultContract = None<Undocumented<import("./voyages").CreateResult, "CreateResult">>;
export type VoyageReplanContract = None<Undocumented<import("./voyages").ReplanView, "ReplanView">>;
// A plan turned into a voyage: where the voyage came from, and CoderHelm's suggestion on a big plan.
export type VoyageMadeFromPlanContract = None<Undocumented<import("./voyages").MadeFromPlan, "MadeFromPlan">>;
export type VoyageSuggestionContract = None<Undocumented<import("./voyages").VoyageSuggestion, "VoyageSuggestion">>;
export type VoyageFromPlanContract = None<Undocumented<import("./voyages").FromPlan, "FromPlan">>;
