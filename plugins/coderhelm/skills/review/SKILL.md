---
name: review
description: Ask CoderHelm's reviewer to review a pull request now, and read its findings. Use when someone asks for a review of their pull request or wants CoderHelm's verdict on one.
argument-hint: "[pull request address, or owner/repo#number]"
---

# Ask for a review

1. Find the pull request: `$ARGUMENTS` if given, else the open pull request for the current branch (`gh pr view --json url` if the GitHub CLI is there), else ask.
2. Call `request_review` (`mcp__plugin_coderhelm_coderhelm__request_review`) with it. The review runs on CoderHelm and posts on the pull request.
3. Say it was asked for and where it will appear. If the person wants to wait for it, call `get_review` (`mcp__plugin_coderhelm_coderhelm__get_review`) a little later and summarize: the verdict, then each finding with its file and line, most serious first.
