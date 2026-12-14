import { PRICING_LIVE } from "../flags";
import { termsWithBilling } from "./billing";
// The Terms of Service. It renders as HTML at /terms/ and is served as-is at
// /terms.md. Section 6 is replaced by billing.ts when pricing is live.
const body = `# Terms of Service

**Effective date:** July 14, 2025

**Last updated:** December 13, 2026

These Terms of Service ("Terms") are an agreement between you and CoderHelm ("CoderHelm", "we", "us"). They cover the CoderHelm website at coderhelm.com, the hosted service at app.coderhelm.com and api.coderhelm.com, CoderHelm's GitHub App, Jira app and other apps, the documentation at docs.coderhelm.com, and the hosted parts a self-hosted install can use (the "relay"). Together these are the "Service".

If you use the Service for a company or other organization, you accept these Terms for it and confirm you may do so. In these Terms, "you" then means that organization. If you don't agree, don't use the Service.

## 1. Who may use the Service

You must be at least 18 and able to enter into a contract. The Service is built for businesses and professional developers, not for personal or household use. You may not use it if you are barred from doing so under the laws of the United States or where you live (see section 17).

## 2. What the Service does

CoderHelm is an AI engineering platform. Depending on what you turn on, it:

- reads the repositories, tickets and documents you connect, and opens pull requests with code changes on its own branches
- reviews pull requests, fixes failing checks and answers review comments
- answers questions in Chat and through its API and MCP server
- reads logs, alerts, data sources and AWS resources you connect, read only, to find and fix problems
- keeps memories, a code graph, an app map and knowledge bases so its later work fits your code
- sends email and messages about its work

What runs and what it touches is described in the [documentation](https://docs.coderhelm.com) and on the [Trust](/security/) page.

### 2.1 Hosted and self-hosted

- **Hosted.** CoderHelm runs the Service in its own AWS account. These Terms and the [Privacy Policy](/privacy/) cover it in full.
- **Self-hosted.** You can run CoderHelm's software in your own AWS account under its source license, [FSL-1.1-ALv2](https://github.com/CoderHelm/coderhelm/blob/main/LICENSE.md). The license, not these Terms, governs the software you run. Your data then stays in your account, and CoderHelm has no access to it.
- **The relay.** A self-hosted install can choose to use hosted parts of CoderHelm: a coderhelm.com address, CoderHelm's GitHub App, Jira app or other apps, email sent through CoderHelm, and support tickets. These Terms cover those parts. What passes through CoderHelm for each is listed in [Hybrid](https://docs.coderhelm.com/self-host/hybrid/#trust-model).

## 3. Accounts and security

- Keep your sign-in details safe and use two-factor sign-in where you can. Admins on your team decide who can join and what each role may do.
- You are responsible for what happens under your team's accounts, API keys and connected apps, unless it is caused by a flaw in the Service.
- Tell us right away at [support@coderhelm.com](mailto:support@coderhelm.com) if you think an account or key was misused.
- We may suspend access to protect you, other customers or the Service if we reasonably believe an account was compromised.

## 4. Your model provider

CoderHelm uses Claude models. You connect your own model provider: an Anthropic API key on the hosted Service, or Amazon Bedrock in your own AWS account (or an Anthropic key) when self-hosted. Prompts and the code and text CoderHelm works on are sent to that provider under your account and your agreement with it. Your provider bills you for model usage. CoderHelm does not pay for, resell or mark up model usage.

## 5. Your responsibilities

- **Review before you merge.** AI output can be wrong, insecure or incomplete. CoderHelm never merges a pull request it wrote without a person's approval, and you are responsible for reviewing, testing and deciding what you merge, deploy or run.
- **Rights to what you connect.** You confirm you may let CoderHelm read the repositories, tickets, documents, logs, data sources and accounts you connect, and that doing so doesn't break any agreement or law.
- **Third-party terms.** You follow the terms of the services you connect, such as GitHub, Atlassian, Slack, Microsoft, Google, Notion, Figma, Okta, Anthropic and AWS.
- **Acceptable use.** You follow the [Acceptable Use Policy](/acceptable-use/).
- **Sensitive data.** Don't use the Service to process payment card data, health records or other special categories of personal data unless we have agreed to it in writing.

## 6. Plans and fees

The hosted Service is free today. Paid plans are coming soon: the planned prices are on the [pricing page](/pricing/). Before we charge anything, we will update these Terms with how billing works and give you at least 30 days' notice. Nobody is charged unless an admin chooses a paid plan. Usage limits, such as monthly token limits your admins set, apply and are shown in the dashboard. Self-hosting is free.

## 7. Your content

### 7.1 You own it

"Your content" means the code, tickets, documents, messages, logs and other data you or your connected apps give the Service, and the output it makes for you: pull requests, code, reviews, answers, plans and release notes. As between you and CoderHelm, you own your content. We claim no rights in it beyond the license below.

### 7.2 What we may do with it

You give CoderHelm a limited, non-exclusive license to host, copy, process and send your content only to run the Service for you, keep it secure, support you and meet the law. This includes sending it to your model provider and to the sub-processors listed in the [Privacy Policy](/privacy/#sub-processors).

### 7.3 No training

CoderHelm does not use your content to train AI models, and does not let its sub-processors do so. The learning features (memories, lessons and scores of which ways of working do well) are kept for your team only, are shown to your admins, and can be deleted or turned off.

### 7.4 Output can look like other code

AI output may resemble existing code, including open-source code. You are responsible for checking that code you merge meets the licenses that apply.

## 8. Our Service

CoderHelm owns the Service, its name and brand, and everything it is built from, except your content and open-source parts under their own licenses. If you send us feedback, we may use it freely, with no obligation to you.

## 9. Confidentiality

Each side will protect the other's non-public information with at least reasonable care, use it only for this agreement, and share it only with people who need it and are bound to protect it. This doesn't cover information that is public, already known, independently developed or rightfully received from someone else. Either side may disclose information when the law requires, after giving notice where allowed.

## 10. Data protection

The [Privacy Policy](/privacy/) explains what we collect and why. When CoderHelm processes personal data in your content for you, we do so as your processor. We offer a Data Processing Agreement, including the EU Standard Contractual Clauses and the UK addendum, to customers who need one: ask at [support@coderhelm.com](mailto:support@coderhelm.com).

## 11. Beta features

Some features are marked beta or preview. They may change or end at any time, may be less reliable, and are provided as they are. You can choose not to use them.

## 12. Changes to the Service

We improve the Service often and may change or remove features. If we remove a feature you rely on in a way that matters, we will try to tell you ahead of time. If we stop offering the hosted Service, we will give at least 30 days' notice so you can export your data or move to a self-hosted install.

## 13. Suspension and termination

- **By you.** You can stop using the Service at any time. A team admin can remove CoderHelm's GitHub App and other apps, and ask us to delete the team at [support@coderhelm.com](mailto:support@coderhelm.com).
- **By us.** We may suspend or end access if you seriously break these Terms or the Acceptable Use Policy, if your use puts the Service, other customers or anyone else at risk, or if the law requires it. Where we can, we will tell you first and give you a chance to fix the problem.
- **Your data afterwards.** After a team ends, you have 30 days to ask for an export. We then delete the team's data as the [Privacy Policy](/privacy/#retention) describes.
- Sections 7, 8, 9, 14, 15, 16 and 18 continue after the agreement ends.

## 14. Disclaimer

THE SERVICE AND ALL OUTPUT ARE PROVIDED "AS IS" AND "AS AVAILABLE". TO THE EXTENT THE LAW ALLOWS, CODERHELM DISCLAIMS ALL WARRANTIES, EXPRESS OR IMPLIED, INCLUDING MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE AND NON-INFRINGEMENT. WE DO NOT PROMISE THAT THE SERVICE WILL BE UNINTERRUPTED OR ERROR-FREE, OR THAT OUTPUT WILL BE CORRECT, SECURE OR FIT FOR YOUR PURPOSE.

## 15. Limitation of liability

TO THE EXTENT THE LAW ALLOWS:

- NEITHER SIDE IS LIABLE FOR INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL OR PUNITIVE DAMAGES, OR FOR LOST PROFITS, REVENUE, DATA OR GOODWILL, EVEN IF TOLD THEY WERE POSSIBLE.
- EACH SIDE'S TOTAL LIABILITY FOR ALL CLAIMS UNDER THESE TERMS IS LIMITED TO THE GREATER OF THE AMOUNT YOU PAID CODERHELM FOR THE SERVICE IN THE 12 MONTHS BEFORE THE EVENT THAT GAVE RISE TO THE CLAIM, OR ONE HUNDRED US DOLLARS ($100).
- THESE LIMITS DO NOT APPLY TO YOUR PAYMENT OBLIGATIONS, YOUR BREACH OF THE ACCEPTABLE USE POLICY, EITHER SIDE'S INDEMNITY OBLIGATIONS, OR LIABILITY THAT CANNOT BE LIMITED BY LAW, SUCH AS FOR FRAUD OR WILLFUL MISCONDUCT.

## 16. Indemnity

You will defend CoderHelm against claims by third parties arising from your content, your use of the Service in breach of these Terms or the law, or code you chose to merge or deploy, and pay the resulting costs, damages and reasonable legal fees. CoderHelm will tell you promptly about the claim, let you control the defense, and help reasonably at your cost.

## 17. Export and sanctions

You may not use the Service in breach of US or other applicable export control and sanctions laws, from a country under comprehensive US sanctions, or if you are on a US government restricted party list.

## 18. Governing law and disputes

These Terms are governed by the laws of the State of New York, without regard to its conflict of law rules. We will first try to settle any dispute in good faith by talking. If that fails within 30 days, the state and federal courts in New York County, New York have exclusive jurisdiction, and both sides agree to them. Either side may ask any court for urgent relief to protect its confidential information or intellectual property.

## 19. Changes to these Terms

We may update these Terms. For a material change we will tell your team's admins by email or in the dashboard at least 30 days before it takes effect, unless the change is required by law sooner. The date at the top shows the latest version. If you don't agree to a change, stop using the Service before it takes effect.

## 20. General

- These Terms, the Privacy Policy, the Acceptable Use Policy and any order or Data Processing Agreement you sign with us are the whole agreement about the Service. A signed agreement wins over these Terms where they differ.
- If a part of these Terms can't be enforced, the rest still applies.
- Not enforcing a right is not giving it up.
- You may not transfer these Terms without our written consent. We may transfer them as part of a merger, acquisition or sale of the business, with notice to you.
- Neither side is liable for delays caused by events beyond its reasonable control.
- We may send notices by email to your team's admins or in the dashboard. Send notices to us at [support@coderhelm.com](mailto:support@coderhelm.com).

## 21. Contact

Questions about these Terms: [support@coderhelm.com](mailto:support@coderhelm.com).
`;
export default PRICING_LIVE ? termsWithBilling(body) : body;
