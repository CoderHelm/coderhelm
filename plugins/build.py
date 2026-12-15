#!/usr/bin/env python3
"""Sibling manifests for the CoderHelm plugin, from one source.

The source is the Claude Code plugin in plugins/coderhelm: its
.claude-plugin/plugin.json and the fixed CoderHelm server in .mcp.json.
This writes, next to them:

- mcp.json: the one MCP address as `streamable-http`, for Agent Plugins 1.0,
  Codex and Copilot;
- plugin.json: the Agent Plugins 1.0 manifest at the plugin's root;
- .codex-plugin/plugin.json and .cursor-plugin/plugin.json;
- gemini-extension.json, with the server under `mcpServers`.

Every target uses the same skills folder unchanged (the Agent Skills
fields: name and description). Hooks, agents and the monitor stay Claude
Code only. Run with --check in CI: it fails when a written file is stale.
No dependencies beyond Python 3.
"""

import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent / "coderhelm"
HOSTED = "coderhelm"


def source():
    manifest = json.loads((ROOT / ".claude-plugin" / "plugin.json").read_text())
    servers = json.loads((ROOT / ".mcp.json").read_text())["mcpServers"]
    url = servers[HOSTED]["url"]
    if not url.startswith("https://"):
        raise SystemExit(f"The {HOSTED} server must be a fixed https address, not {url}")
    return manifest, url


def outputs():
    m, url = source()
    common = {
        "name": m["name"],
        "version": m["version"],
        "description": m["description"],
        "author": m["author"],
        "homepage": m["homepage"],
        "repository": m["repository"],
        "license": m["license"],
        "keywords": m["keywords"],
    }
    mcp = {"mcpServers": {HOSTED: {"type": "streamable-http", "url": url}}}
    agent_plugin = dict(common, skills="./skills/", mcpServers="./mcp.json")
    codex = dict(common, displayName=m["displayName"], skills="./skills/", mcpServers="./mcp.json")
    cursor = dict(common, displayName=m["displayName"], skills="./skills/", mcpServers="./mcp.json")
    gemini = {
        "name": m["name"],
        "version": m["version"],
        "description": m["description"],
        "mcpServers": {HOSTED: {"httpUrl": url}},
    }
    return {
        "mcp.json": mcp,
        "plugin.json": agent_plugin,
        ".codex-plugin/plugin.json": codex,
        ".cursor-plugin/plugin.json": cursor,
        "gemini-extension.json": gemini,
    }


def render(v):
    return json.dumps(v, indent=2, ensure_ascii=False) + "\n"


def main(argv):
    check = "--check" in argv
    stale = []
    for rel, value in outputs().items():
        path = ROOT / rel
        text = render(value)
        if check:
            if not path.exists() or path.read_text() != text:
                stale.append(rel)
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text)
    if stale:
        print("Out of date, run python3 plugins/build.py: " + ", ".join(stale))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
