#!/usr/bin/env node
import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { FrontendStack } from "../lib/frontend-stack";
import { AppStack } from "../lib/app-stack";
import { WafStack } from "../lib/waf-stack";
import { DocsStack } from "../lib/docs-stack";
import { SiteTrafficStack } from "../lib/site-traffic-stack";

const app = new cdk.App();

const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION ?? "us-east-1",
};

const stage = app.node.tryGetContext("stage") ?? "prod";
const prefix = `coderhelm-${stage}`;

// --- WAF (must be us-east-1 for CloudFront) ---

const waf = new WafStack(app, `${prefix}-landing-waf`, {
  env: { account: env.account, region: "us-east-1" },
  stage,
  target: "site",
  crossRegionReferences: true,
});

const appWaf = new WafStack(app, `${prefix}-app-waf`, {
  env: { account: env.account, region: "us-east-1" },
  stage,
  target: "app",
  crossRegionReferences: true,
});

// --- Landing Page ---

const site = new FrontendStack(app, `${prefix}-frontend`, {
  env,
  stage,
  webAclArn: waf.webAclArn,
  crossRegionReferences: true,
});

new AppStack(app, `${prefix}-app`, {
  env,
  stage,
  webAclArn: appWaf.webAclArn,
  crossRegionReferences: true,
});

// --- Developer docs (docs.coderhelm.com), behind the landing site's WAF ---

const docs = new DocsStack(app, `${prefix}-docs`, {
  env,
  stage,
  webAclArn: waf.webAclArn,
  crossRegionReferences: true,
});

// --- Visit counts for both, from their CloudFront access logs ---

new SiteTrafficStack(app, `${prefix}-site-traffic`, {
  env,
  stage,
  sites: [
    { folder: "site", distribution: site.distribution },
    { folder: "docs", distribution: docs.distribution },
  ],
});
