// Unit tests for the one answer to "does my machine run my tickets":
// the server's verdict said verbatim, and the answer made from an older
// server's fields, in the server's order. `node --test
// scripts/machine-status.test.mjs`. Invented data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fromVerdict, machineStatus, meanwhile, personStatus, runsTickets } from "../src/lib/machine-status.ts";

const mac = (over = {}) => ({ device_id: "dev_mac", machine_name: "Dana's MacBook", os: "macos", state: "ready", readiness: [], repos: [], running: [], last_seen: "", ...over });
const me = (over = {}) => ({ team: { policy_on: true, paused: false }, settings: { on: true, paused: false, repos: [] }, github_linked: true, machines: [], ...over });

test("the server's verdict is said word for word, on the machine and for the person", () => {
  const verdict = { state: "not_ready", headline: "Not running tickets", reason: "Disk encryption is off on this Mac.", fix: "Turn on FileVault.", fix_command: "coderhelm fix" };
  const m = mac({ state: "ready", verdict });
  const s = machineStatus(m, me());
  assert.equal(s.headline, verdict.headline);
  assert.equal(s.reason, verdict.reason);
  assert.equal(s.fix_command, "coderhelm fix");
  assert.equal(s.short, "Your Mac: not ready");
  assert.equal(s.derived, false);
  const person = { state: "off", headline: "Not running tickets", reason: "Your team runs tickets in CoderHelm's cloud.", fix: "Ask an admin.", fix_command: "" };
  assert.equal(personStatus(me({ verdict: person }), m).reason, person.reason);
  assert.equal(personStatus(me({ verdict: person }), m).short, "Your Mac: off");
});

test("an older server: a machine that is online but whose person turned runs off is not ready to run tickets", () => {
  const s = machineStatus(mac(), me({ settings: { on: false, paused: false, repos: [] } }));
  assert.equal(s.state, "off");
  assert.match(s.reason, /Run my tickets on my machine is off/);
});

test("an older server: the team's switch and the GitHub link come before the machine", () => {
  assert.equal(machineStatus(mac(), me({ team: { policy_on: false, paused: false } })).state, "off");
  assert.equal(machineStatus(mac(), me({ team: { policy_on: true, paused: true, paused_by: "Priya" } })).state, "paused");
  assert.equal(machineStatus(mac(), me({ github_linked: false })).state, "not_ready");
});

test("an older server: offline says to wake the machine, never to resume it", () => {
  const s = machineStatus(mac({ state: "offline" }), me());
  assert.equal(s.state, "offline");
  assert.notEqual(s.fix_command, "coderhelm resume");
  assert.equal(s.fix_command, "coderhelm status");
});

test("an older server: disk encryption says how to turn FileVault on, not coderhelm fix", () => {
  const s = machineStatus(mac({ state: "not_ready", readiness: ["disk_not_encrypted"] }), me());
  assert.equal(s.state, "not_ready");
  assert.match(s.fix, /FileVault/);
  assert.equal(s.fix_command, "");
});

test("an older server: ready says so in the same words as the CLI", () => {
  const s = machineStatus(mac(), me());
  assert.equal(s.headline, "Ready: tickets run on this Mac.");
  assert.equal(s.short, "Your Mac: ready");
  assert.equal(machineStatus(mac({ os: "linux" }), me()).headline, "Ready: tickets run on this machine.");
});

test("no machine: no answer", () => {
  assert.equal(personStatus(me(), null), null);
});

test("the run page says the viewer's own reason, not 'reported a problem', with the way to the fix", async () => {
  const { whereWords } = await import("../src/lib/run-where.ts");
  const p = { stage: "after_plan", executor: "cloud", why: "machine_not_ready", mine: true, machine_os: "macos", machine_name: "Dana's MacBook", person_name: "Dana Ortiz", can_local: false, can_cloud: false };
  const w = whereWords(p, { ownReason: "Your team requires disk encryption, and this Mac's disk isn't encrypted." });
  assert.equal(w.reason, "Your Mac isn't ready: Your team requires disk encryption, and this Mac's disk isn't encrypted");
  assert.deepEqual(w.fix, { label: "See the fix", href: "/machine" });
  // Someone else's machine: no private reason.
  assert.equal(whereWords({ ...p, mine: false }).reason, "Dana's Mac reported a problem");
});

test("the inbox's verdict alone: Mac or machine from its words, and couldn't check still runs tickets", () => {
  const v = { state: "couldnt_check", headline: "Ready: tickets run on this Mac, but CoderHelm couldn't check disk encryption.", reason: "", fix: "", fix_command: "" };
  const s = fromVerdict(v);
  assert.equal(s.short, "Your Mac: ready, check");
  assert.ok(runsTickets(s));
  assert.ok(!runsTickets(fromVerdict({ ...v, state: "paused", headline: "Paused: new tickets run in CoderHelm's cloud." })));
  assert.equal(fromVerdict({ ...v, state: "offline", headline: "Not running tickets: this machine isn't connected." }).short, "Your machine: offline");
});

test("an older server's words match the server's: offline, off and not ready", () => {
  assert.equal(machineStatus(mac({ state: "offline" }), me()).headline, "Not running tickets: this Mac isn't connected.");
  assert.equal(machineStatus(mac(), me({ settings: { on: false, paused: false, repos: [] } })).fix_command, "coderhelm settings set run-here on");
  assert.match(machineStatus(mac({ state: "not_ready", readiness: ["claude_signed_out"] }), me()).headline, /^Not running tickets: claude is signed out/i);
});

test("the verdict's os names the machine; its words only when os is absent", () => {
  const v = { state: "not_ready", headline: "Not running tickets: Claude is signed out for CoderHelm runs.", reason: "", fix: "", fix_command: "" };
  assert.equal(fromVerdict({ ...v, os: "macos" }).short, "Your Mac: not ready");
  assert.equal(fromVerdict({ ...v, os: "linux" }).short, "Your machine: not ready");
  assert.equal(fromVerdict({ ...v, os: "linux", headline: "Ready: tickets run on this Mac." }).short, "Your machine: not ready");
  assert.equal(fromVerdict(v).short, "Your machine: not ready");
});

test("where tickets go meanwhile follows the router: a problem is the cloud at once, offline waits by the machine's choice", () => {
  const mac = (state) => ({ state, short: "Your Mac: x" });
  assert.equal(meanwhile(mac("ready"), undefined, 10), null);
  assert.equal(meanwhile(mac("couldnt_check"), undefined, 10), null);
  assert.equal(meanwhile(mac("not_ready"), "wait", 10), "Tickets run in CoderHelm's cloud until it's fixed.");
  assert.equal(meanwhile(mac("offline"), undefined, 10), "Tickets wait for this Mac, then run in CoderHelm's cloud after 10 minutes.");
  assert.equal(meanwhile(mac("offline"), "cloud_now", 10), "Tickets run in CoderHelm's cloud right away.");
  assert.equal(meanwhile(mac("offline"), "wait", 10), "Tickets wait for this Mac until it's back.");
  assert.match(meanwhile(mac("paused"), undefined, 10), /while it's paused/);
  assert.match(meanwhile(mac("off"), undefined, 10), /while runs here are off/);
});
