// Unit tests for the New voyage page's choices: the way in, the one primary
// button, and why the primary button is off.
import { test } from "node:test";
import assert from "node:assert/strict";
import { draftWay, ideaBlocker, ideaPrimary, issueNumbers, jiraKeys, readTokens, specBlocker, ticketsBlocker, wayOf } from "../src/lib/new-voyage.ts";

test("the way in comes from the address, an idea when missing or unknown", () => {
  assert.equal(wayOf("spec"), "spec");
  assert.equal(wayOf("tickets"), "tickets");
  assert.equal(wayOf(null), "idea");
  assert.equal(wayOf("files"), "idea");
});

test("a draft keeps the way it came from", () => {
  assert.equal(draftWay({ sources: [{ kind: "idea" }] }), "idea");
  assert.equal(draftWay({ sources: [], turns: [{ by: "person", text: "x" }] }), "idea");
  assert.equal(draftWay({ sources: [{ kind: "jira" }] }), "tickets");
  assert.equal(draftWay({ sources: [{ kind: "github" }] }), "tickets");
  assert.equal(draftWay({ sources: [{ kind: "markdown" }] }), "spec");
  assert.equal(draftWay({}), "spec");
});

test("from an idea there is one primary button at a time", () => {
  assert.equal(ideaPrimary(false, false), "start");
  assert.equal(ideaPrimary(false, true), "start");
  assert.equal(ideaPrimary(true, false), "send");
  assert.equal(ideaPrimary(true, true), "draft");
});

test("Start and Send say why they are off", () => {
  assert.equal(ideaBlocker("", false), "Write a sentence or two to start.");
  assert.equal(ideaBlocker("   ", true), "Answer above, or add detail here.");
  assert.equal(ideaBlocker("save addresses", false), null);
});

test("Read the spec says why it is off", () => {
  assert.equal(specBlocker({ sources: 0, pasted: "", mode: "upload", uploading: 0 }), "Add a file, a link or pasted text to read.");
  assert.equal(specBlocker({ sources: 0, pasted: "", mode: "paste", uploading: 0 }), "Paste the spec to read it.");
  assert.equal(specBlocker({ sources: 0, pasted: "notes", mode: "paste", uploading: 0 }), null);
  assert.equal(specBlocker({ sources: 0, pasted: "notes", mode: "upload", uploading: 0 }), "Add a file, a link or pasted text to read.");
  assert.equal(specBlocker({ sources: 2, pasted: "", mode: "upload", uploading: 1 }), "Waiting for 1 upload to finish.");
  assert.equal(specBlocker({ sources: 2, pasted: "", mode: "upload", uploading: 3 }), "Waiting for 3 uploads to finish.");
  assert.equal(specBlocker({ sources: 2, pasted: "", mode: "upload", uploading: 0 }), null);
});

test("ticket keys and issue numbers are read from loose typing", () => {
  assert.deepEqual(jiraKeys(" acme-1, ACME-2  acme-3,"), ["ACME-1", "ACME-2", "ACME-3"]);
  assert.deepEqual(jiraKeys(""), []);
  assert.deepEqual(issueNumbers("#212, 214 219 x -3 0"), [212, 214, 219]);
});

test("Read the tickets says why it is off", () => {
  const base = { from: "jira", epic: "", keys: "", repo: "", milestone: "", issues: "" };
  assert.equal(ticketsBlocker(base), "Add an epic or ticket keys.");
  assert.equal(ticketsBlocker({ ...base, epic: "ACME-500" }), null);
  assert.equal(ticketsBlocker({ ...base, keys: "ACME-501" }), null);
  const gh = { ...base, from: "github" };
  assert.equal(ticketsBlocker(gh), "Add the repository as owner/name.");
  assert.equal(ticketsBlocker({ ...gh, repo: "acme" }), "Add the repository as owner/name.");
  assert.equal(ticketsBlocker({ ...gh, repo: "acme/web" }), "Add a milestone or issue numbers.");
  assert.equal(ticketsBlocker({ ...gh, repo: "acme/web", issues: "212" }), null);
  assert.equal(ticketsBlocker({ ...gh, repo: "acme/web", milestone: "Saved addresses" }), null);
});

test("the token guess for reading a spec", () => {
  assert.equal(readTokens([]), 0);
  assert.equal(readTokens([{ kind: "markdown", pages: 1 }]), 50_000);
  assert.equal(readTokens([{ kind: "markdown", pages: 6 }, { kind: "pdf", pages: 6 }]), 150_000);
  assert.equal(readTokens([{ kind: "figma" }]), 50_000);
});
