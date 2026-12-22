---
date: 2026-12-22
title: An optional firewall for self-hosted installs
short: Optional firewall
area: Security
summary: An AWS admin can add a firewall in front of a self-hosted install with one CloudFormation stack, and it never replaces a web ACL of your own.
link: https://docs.coderhelm.com/self-host/firewall/
---

- **A firewall you can add.** An AWS admin creates one CloudFormation stack and
  the install's CloudFront distribution gets AWS WAF rules: known attacks,
  addresses with a bad name, limits per address and a size limit. It only counts
  until you tell it to refuse, and it never refuses a request for the code, SQL
  or shell text in it. It costs about $15 a month in your AWS bill, so it is off
  until you add it ([#1319](https://github.com/CoderHelm/coderhelm-platform/pull/1319)).
- **Your own web ACL stays.** The stack attaches the firewall only when nothing
  is attached, never puts back one that someone took off, and tells you once if
  that happens.
- **Requests that skip CloudFront.** With the stack, CoderHelm can log, and then
  refuse, requests sent straight to the API's AWS address.

[How to add it](https://docs.coderhelm.com/self-host/firewall/).
