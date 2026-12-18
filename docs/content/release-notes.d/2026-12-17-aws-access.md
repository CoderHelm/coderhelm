---
date: 2026-12-17
title: Choose what CoderHelm may read in AWS
---

- **AWS access on the AWS data source.** Each connected account now has **Choose what CoderHelm may read**: a checklist of read-only scopes in plain words (API Gateway, Security Hub findings, CloudWatch, Lambda, ECS, RDS and Aurora metadata, S3 bucket settings, CloudFront and WAF, IAM, Cost Explorer), named buckets, and **Add access** to pick any AWS read action from AWS's own reference or paste a statement. Anything that writes, changes permissions or reads secret values or stored data is refused, with the reason. Saving shows the exact policy diff, and an AWS admin applies it with one CloudFormation update; CoderHelm never edits IAM. A role made by hand can be adopted as it is ([#1212](https://github.com/CoderHelm/coderhelm-platform/pull/1212)).
- **Runs ask for AWS access in one plain line.** When a run needs a read that isn't granted, it asks "To fix this, CoderHelm needs to read API Gateway in account …" with **Grant API Gateway read** or **I'll attach an export instead**, and carries on by itself once the access is in place. Every AWS read a run makes is listed on its Activity tab.
