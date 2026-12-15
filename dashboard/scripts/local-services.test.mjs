// Unit tests for the run page's local services words: the latest services
// summary wins, and each state reads as one plain line for "What happened".
import { test } from "node:test";
import assert from "node:assert/strict";
import { latestServices, servicesLine } from "../src/lib/local-run-view.ts";

const used = (over = {}) => ({
  state: "running",
  engine: "Docker Desktop 4.52",
  source: "docker-compose.yml",
  services: [
    { name: "postgres", image: "postgres:16.4", state: "healthy", port: "127.0.0.1:55432", memory_mb: 312, peak_memory_mb: 312 },
    { name: "redis", image: "redis:7.4", state: "healthy", port: "127.0.0.1:56379", memory_mb: 9, peak_memory_mb: 9 },
  ],
  limits: { cpus: 2, memory_gb: 2, disk_gb: 5, max_minutes: 30 },
  minutes: 3,
  disk_mb: 0,
  ready_seconds: 9,
  ...over,
});

test("the latest services summary is the one shown", () => {
  const p = [
    { seq: 1, at: "2026-12-15T10:00:00Z", kind: "services", used: used() },
    { seq: 2, at: "2026-12-15T10:05:00Z", kind: "tests", passed: 1, failed: 0, skipped: 0, ok: true },
    { seq: 3, at: "2026-12-15T10:09:00Z", kind: "services", used: used({ state: "stopped" }) },
  ];
  assert.equal(latestServices(p).state, "stopped");
  assert.equal(latestServices([]), null);
});

test("each state reads as one line", () => {
  assert.equal(servicesLine(used()).text, "Started postgres and redis from docker-compose.yml: both healthy in 9 s");
  assert.equal(servicesLine(used({ state: "stopped" })).text, "Stopped and removed postgres and redis with their volumes");
  assert.equal(servicesLine(used({ state: "refused", services: [], note: "The compose file was refused: service web sets privileged." })).text, "The compose file was refused: service web sets privileged.");
  assert.match(servicesLine(used({ state: "unavailable", services: [], note: "Docker Desktop isn't running." })).text, /^Local services weren't started: Docker Desktop isn't running\./);
});
