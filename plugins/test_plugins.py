"""Checks for the CoderHelm plugin (plugins/coderhelm), run in CI:

    python3 -m unittest discover -s plugins -p test_plugins.py

- every JSON file parses, and the manifest keeps the keys Claude Code
  reads strictly (userConfig options, monitors);
- each skill has its name and description, and the README lists every
  skill, the monitor and every hook script;
- the directory's checklist: a README over 40 words, a LICENSE, https MCP,
  hook paths from ${CLAUDE_PLUGIN_ROOT}, no bin/, no file over 256 KiB, no
  credential read from the environment;
- each hook script exits 0, on and off, with odd input, and calls nothing
  that reaches the network (shims for curl, wget, nc, ssh and gh record any
  call); shellcheck passes when it is installed;
- the sibling manifests are what plugins/build.py writes.
"""

import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent
PLUGIN = HERE / "coderhelm"
REPO = HERE.parent
sys.path.insert(0, str(HERE))
import build  # noqa: E402

USER_CONFIG_KEYS = {"type", "title", "description", "required", "default", "options", "multiple", "sensitive", "min", "max"}
MONITOR_KEYS = {"name", "command", "description", "when"}
NETWORK = ["curl", "wget", "nc", "ssh", "gh", "http", "telnet"]


def frontmatter(text):
    m = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    if not m:
        return {}
    out = {}
    for line in m.group(1).splitlines():
        if ":" in line and not line.startswith(" "):
            k, v = line.split(":", 1)
            out[k.strip()] = v.strip()
    return out


def scripts():
    return sorted((PLUGIN / "scripts").glob("*.sh"))


class Manifest(unittest.TestCase):
    def test_every_json_file_parses(self):
        for p in list(HERE.rglob("*.json")) + list((REPO / ".claude-plugin").glob("*.json")):
            with self.subTest(p=str(p)):
                json.loads(p.read_text())

    def test_plugin_json(self):
        m = json.loads((PLUGIN / ".claude-plugin" / "plugin.json").read_text())
        self.assertEqual(m["name"], "coderhelm")
        self.assertRegex(m["version"], r"^\d+\.\d+\.\d+$")
        for k in ["description", "author", "license", "homepage"]:
            self.assertIn(k, m)
        uc = m["userConfig"]
        for k in ["server_url", "team", "monitor_runs", "stop_hint", "session_hint", "push_review_hint"]:
            self.assertIn(k, uc)
        for k, opt in uc.items():
            with self.subTest(option=k):
                self.assertLessEqual(set(opt), USER_CONFIG_KEYS)
                for f in ["type", "title", "description"]:
                    self.assertIn(f, opt)
        for k in ["monitor_runs", "stop_hint", "session_hint", "push_review_hint"]:
            self.assertEqual(uc[k]["type"], "boolean")
            self.assertIs(uc[k]["default"], False, f"{k} is off by default")

    def test_mcp_is_https_and_self_hosted_is_the_option(self):
        servers = json.loads((PLUGIN / ".mcp.json").read_text())["mcpServers"]
        self.assertEqual(servers["coderhelm"]["url"], "https://api.coderhelm.com/mcp")
        self.assertEqual(servers["coderhelm-selfhosted"]["url"], "${user_config.server_url}")
        for s in servers.values():
            self.assertEqual(s["type"], "http")
            self.assertTrue(s["url"].startswith(("https://", "${user_config.")))

    def test_monitor(self):
        mons = json.loads((PLUGIN / "monitors" / "monitors.json").read_text())
        self.assertEqual([m["name"] for m in mons], ["coderhelm-runs"])
        for m in mons:
            self.assertLessEqual(set(m), MONITOR_KEYS)
            self.assertNotIn("${user_config", m["command"])
            self.assertTrue(m["command"].startswith('"${CLAUDE_PLUGIN_ROOT}"/scripts/'))
            self.assertIn("status --follow --json", (PLUGIN / "scripts" / "monitor_runs.sh").read_text())

    def test_hooks_run_from_the_plugin_root(self):
        hooks = json.loads((PLUGIN / "hooks" / "hooks.json").read_text())["hooks"]
        self.assertIn("Stop", hooks)
        named = set()
        for groups in hooks.values():
            for g in groups:
                for h in g["hooks"]:
                    self.assertEqual(h["type"], "command")
                    self.assertTrue(h["command"].startswith('"${CLAUDE_PLUGIN_ROOT}"/scripts/'), h["command"])
                    named.add(h["command"].rsplit("/", 1)[1])
        self.assertTrue(named <= {p.name for p in scripts()})

    def test_marketplaces(self):
        m = json.loads((REPO / ".claude-plugin" / "marketplace.json").read_text())
        self.assertEqual((m["name"], m["plugins"][0]["source"]), ("coderhelm", "./plugins/coderhelm"))
        beta = json.loads((HERE / "beta" / ".claude-plugin" / "marketplace.json").read_text())
        self.assertEqual(beta["name"], "coderhelm-beta")
        self.assertEqual(
            beta["plugins"][0]["source"],
            {"source": "git-subdir", "url": "CoderHelm/coderhelm", "path": "plugins/coderhelm", "ref": "beta"},
        )


class Skills(unittest.TestCase):
    def test_each_skill_has_its_name_and_description(self):
        names = []
        for d in sorted((PLUGIN / "skills").iterdir()):
            fm = frontmatter((d / "SKILL.md").read_text())
            with self.subTest(skill=d.name):
                self.assertEqual(fm.get("name"), d.name)
                self.assertGreater(len(fm.get("description", "")), 40)
            names.append(d.name)
        for want in ["ci", "sprint", "takeover", "review", "handoff", "implement", "voyage"]:
            self.assertIn(want, names)

    def test_new_skills_call_the_spec_tools(self):
        want = {
            "ci": ["ci_repro_brief", "send_evidence", "takeover"],
            "sprint": ["sprint_get", "sprint_propose", "sprint_apply", "sprint_undo"],
            "takeover": ["takeover", "get_plan", "recall"],
            "review": ["get_pr_review_brief", "person_review_note", "--here"],
            "implement": ["get_plan", "recall"],
            "runs": ["coderhelm runs --json", "coderhelm logs"],
        }
        for skill, tools in want.items():
            text = (PLUGIN / "skills" / skill / "SKILL.md").read_text()
            for t in tools:
                self.assertIn(t, text, f"{skill} names {t}")
        explainer = (PLUGIN / "agents" / "coderhelm-explainer.md").read_text()
        for t in ["recall", "knowledge_list", "navigator_item"]:
            self.assertIn(f"mcp__plugin_coderhelm_coderhelm__{t}", explainer)


class Directory(unittest.TestCase):
    def test_readme_lists_every_part(self):
        readme = (PLUGIN / "README.md").read_text()
        self.assertGreater(len(readme.split()), 40)
        for d in (PLUGIN / "skills").iterdir():
            self.assertIn(f"/coderhelm:{d.name}", readme)
        for p in scripts():
            self.assertIn(p.name, readme)
        self.assertIn("coderhelm-runs", readme)
        for event in ["SessionStart", "PreToolUse", "Stop"]:
            self.assertIn(event, readme)

    def test_license_no_bin_no_large_files(self):
        self.assertTrue((PLUGIN / "LICENSE.md").exists())
        self.assertFalse((PLUGIN / "bin").exists())
        for p in PLUGIN.rglob("*"):
            if p.is_file():
                self.assertLess(p.stat().st_size, 256 * 1024, str(p))

    def test_no_credentials_from_the_environment(self):
        bad = re.compile(r"\$\{?[A-Z_]*(TOKEN|SECRET|PASSWORD|API_KEY|CREDENTIAL)[A-Z_]*")
        for p in PLUGIN.rglob("*"):
            if p.is_file() and p.suffix in {".sh", ".json", ".md"}:
                self.assertIsNone(bad.search(p.read_text()), str(p))

    def test_hook_scripts_name_no_network_tool(self):
        for p in scripts():
            words = set(re.findall(r"[A-Za-z_]+", p.read_text()))
            with self.subTest(script=p.name):
                self.assertFalse(words & {"curl", "wget", "nc", "telnet"}, p.name)


class HookScripts(unittest.TestCase):
    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, True)
        shims = self.tmp / "shims"
        shims.mkdir()
        self.calls = self.tmp / "calls"
        for name in NETWORK + ["coderhelm"]:
            s = shims / name
            s.write_text(f'#!/bin/sh\necho "{name} $*" >> "{self.calls}"\nexit 0\n')
            s.chmod(0o755)
        self.repo = self.tmp / "acme-web"
        self.repo.mkdir()
        g = ["git", "-C", str(self.repo), "-c", "user.email=dana@example.com", "-c", "user.name=Dana Ortiz"]
        subprocess.run(g[:3] + ["init", "-q", "-b", "main"], check=True)
        subprocess.run(g + ["commit", "-q", "--allow-empty", "-m", "start"], check=True)
        subprocess.run(g[:3] + ["update-ref", "refs/remotes/origin/HEAD", "HEAD"], check=True)
        subprocess.run(g[:3] + ["switch", "-q", "-c", "feature/ACME-412-save-cart"], check=True)
        subprocess.run(g + ["commit", "-q", "--allow-empty", "-m", "Save carts"], check=True)
        self.data = self.tmp / "data"
        self.env = {
            "PATH": f"{shims}:/usr/bin:/bin",
            "HOME": str(self.tmp),
            "CLAUDE_PLUGIN_ROOT": str(PLUGIN),
            "CLAUDE_PLUGIN_DATA": str(self.data),
        }

    def run_script(self, name, stdin, **opts):
        env = dict(self.env, **{f"CLAUDE_PLUGIN_OPTION_{k.upper()}": v for k, v in opts.items()})
        return subprocess.run(
            [str(PLUGIN / "scripts" / name)], input=stdin, cwd=self.repo, env=env,
            capture_output=True, text=True, timeout=20,
        )

    def network_calls(self):
        if not self.calls.exists():
            return []
        return [l for l in self.calls.read_text().splitlines() if not l.startswith("coderhelm ")]

    def test_every_hook_exits_zero_on_and_off(self):
        inputs = ['{"session_id":"s1","tool_input":{"command":"git push"}}', "", "not json", '{"session_id":"x\\"y"}']
        for p in scripts():
            if p.name == "monitor_runs.sh":
                continue
            for on in ["true", "false"]:
                for i in inputs:
                    with self.subTest(script=p.name, on=on, input=i):
                        r = self.run_script(p.name, i, session_hint=on, push_review_hint=on, stop_hint=on, monitor_runs=on)
                        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.network_calls(), [])

    def test_stop_hint_says_one_line_once_per_head(self):
        r = self.run_script("stop_hint.sh", '{"session_id":"s1"}', stop_hint="true")
        out = json.loads(r.stdout)
        self.assertIn("/coderhelm:handoff ACME-412", out["systemMessage"])
        self.assertNotIn("decision", out)
        again = self.run_script("stop_hint.sh", '{"session_id":"s1"}', stop_hint="true")
        self.assertEqual(again.stdout, "")
        off = self.run_script("stop_hint.sh", '{"session_id":"s2"}', stop_hint="false")
        self.assertEqual(off.stdout, "")

    def test_monitor_is_quiet_when_off_and_reads_only_the_runner(self):
        mon = PLUGIN / "scripts" / "monitor_runs.sh"
        env = dict(self.env)
        self.data.mkdir()
        (self.data / "monitor_runs").write_text("false")
        r = subprocess.run([str(mon), str(self.data)], cwd=self.repo, env=env, capture_output=True, text=True, timeout=20)
        self.assertEqual((r.returncode, r.stdout), (0, ""))
        self.assertFalse(self.calls.exists())
        # On: it asks the local runner, and prints the line of each event.
        shim = self.tmp / "shims" / "coderhelm"
        shim.write_text(
            f'#!/bin/sh\necho "coderhelm $*" >> "{self.calls}"\n'
            'printf \'%s\\n\' \'{"at":"2026-12-15T10:42:00Z","event":"started","ticket":"ACME-412","line":"ACME-412 started on this machine: \\"Save carts\\"."}\'\n'
        )
        subprocess.run(["git", "-C", str(self.repo), "remote", "add", "origin", "https://github.com/acme/web.git"], check=True)
        (self.data / "monitor_runs").write_text("true")
        r = subprocess.run([str(mon), str(self.data)], cwd=self.repo, env=env, capture_output=True, text=True, timeout=20)
        self.assertEqual(r.returncode, 0)
        self.assertEqual(r.stdout, 'ACME-412 started on this machine: "Save carts".\n')
        self.assertIn("coderhelm status --follow --json --repo acme/web", self.calls.read_text())
        self.assertEqual(self.network_calls(), [])

    def test_monitor_option_is_written_for_the_monitor(self):
        self.run_script("monitor_option.sh", "", monitor_runs="true")
        self.assertEqual((self.data / "monitor_runs").read_text(), "true")
        self.run_script("monitor_option.sh", "")
        self.assertEqual((self.data / "monitor_runs").read_text(), "false")

    @unittest.skipUnless(shutil.which("shellcheck"), "shellcheck isn't installed")
    def test_shellcheck(self):
        r = subprocess.run(["shellcheck", "-s", "sh", *map(str, scripts())], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout)


class SiblingManifests(unittest.TestCase):
    def test_built_files_are_current(self):
        self.assertEqual(build.main(["--check"]), 0)

    def test_every_target_has_the_one_address(self):
        out = build.outputs()
        self.assertEqual(set(out), {"mcp.json", "plugin.json", ".codex-plugin/plugin.json", ".cursor-plugin/plugin.json", "gemini-extension.json"})
        self.assertEqual(out["mcp.json"]["mcpServers"]["coderhelm"], {"type": "streamable-http", "url": "https://api.coderhelm.com/mcp"})
        self.assertEqual(out["gemini-extension.json"]["mcpServers"]["coderhelm"]["httpUrl"], "https://api.coderhelm.com/mcp")
        version = json.loads((PLUGIN / ".claude-plugin" / "plugin.json").read_text())["version"]
        for rel, v in out.items():
            if "version" in v or rel != "mcp.json":
                self.assertEqual(v["version"], version, rel)


if __name__ == "__main__":
    unittest.main()
