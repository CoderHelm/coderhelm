import { PRICING_LIVE } from "../flags";
import { privacyWithBilling } from "./billing";
// The Privacy Policy. It renders as HTML at /privacy/ and is served as-is at
// /privacy.md. Every statement here is checked against the code: the facts
// and where each comes from are in the pull request that last changed it.
// billing.ts adds Stripe to the sub-processors when pricing is live.
const body = `# Privacy Policy

**Effective date:** July 14, 2025

**Last updated:** December 14, 2026

This policy explains what CoderHelm ("CoderHelm", "we", "us") collects, why, who it shares it with, how long it keeps it and the choices you have. It covers coderhelm.com, docs.coderhelm.com, the hosted service at app.coderhelm.com and api.coderhelm.com, CoderHelm's GitHub App, Jira app and other apps, and the hosted parts a self-hosted install can use (together, the "Service").

## 1. Hosted, self-hosted and the relay

- **Hosted.** CoderHelm runs the Service in its own AWS account, in the United States (us-east-1). This policy covers everything below.
- **Self-hosted.** When you run CoderHelm in your own AWS account, your code, tickets, runs, logs, model calls and data stay in that account. CoderHelm has no access to them. Your company controls that data, and this policy does not cover it.
- **The relay.** A self-hosted install can choose to use hosted parts of CoderHelm: a coderhelm.com address, CoderHelm's GitHub App, Jira app or other apps, email sent through CoderHelm, and support tickets. Only what those parts need passes through CoderHelm, mostly in transit. [Hybrid](https://docs.coderhelm.com/self-host/hybrid/#trust-model) lists each part, what passes through and what CoderHelm keeps, and for how long. A fully private install sends CoderHelm no GitHub, Jira or app traffic; it only reports its progress while it installs (kept 14 days) and sends a support ticket if someone opens one.

## 2. What we collect on the hosted Service

### 2.1 Accounts and sign-in

- Your name, email address and, if you use them, your password (kept by Amazon Cognito as a salted hash; CoderHelm never sees it), your two-factor settings, and your team and role.
- If you sign in with Google, GitHub, Microsoft or your team's Okta: your email, name, profile picture and that account's id. We use them only to sign you in. CoderHelm keeps your GitHub user id and login and drops the sign-in token. Signing in this way gives CoderHelm no access to your other Google, GitHub or Microsoft data.

### 2.2 What you connect

CoderHelm reads only what your team connects, through the permissions you grant:

- **GitHub:** the repositories you install CoderHelm's GitHub App on: their files, history, pull requests, issues, checks and comments.
- **Jira:** the issues, comments and projects of the sites you link.
- **Knowledge sources** (Notion, Confluence, Google Drive, Sanity, GitHub, websites, files you upload): the pages and files you choose, read only.
- **Data sources and AWS accounts:** logs, alarms, databases, APIs and AWS resources you connect, read only, through roles and credentials you create.
- **Figma, Slack, Microsoft Teams and MCP servers:** what you set up for them. Slack and Teams get the messages your team chooses to send there.

### 2.3 What CoderHelm makes and keeps for your team

So you can see and build on past work, CoderHelm keeps:

- **Runs and their logs.** Each run's plan, steps, results and a log of every model call it made, including the code, tickets and other text the agents read and wrote. Values that look like secrets are replaced with \`[redacted]\` before a log is written.
- **Pull requests and reviews:** the changes, review comments and their outcomes.
- **Chat:** your conversations, and the answers with their citations.
- **Memories and learning:** short facts CoderHelm learned about each repository (they can quote small pieces of code), lessons, and scores of how much of its work was kept. Admins can see, delete or turn off each of them.
- **Code graph and App map:** symbol names, file paths, references and short descriptions of your code, not whole source files.
- **Knowledge bases:** the text of the pages and files you chose, and search indexes made from it.
- **Findings:** alert and log investigations, security findings and their fixes. From logs, CoderHelm keeps findings and error patterns, not raw log lines, except where a run read lines while working (then they are in that run's log, as above).
- **Settings, audit log and support tickets.**

### 2.4 Source code

To work on your code, CoderHelm reads files through GitHub's API. For builds and tests, it puts a copy of the repository in a private storage bucket for a sandbox that holds no credentials; that copy is deleted within one day. CoderHelm does not keep copies of your repositories. It does keep the parts of your code that appear in run logs, pull requests, reviews, Chat, memories and the code graph, as described in 2.3, for as long as your team keeps them.

### 2.5 Model provider

Hosted teams connect their own Anthropic API key. Prompts, and the code and text CoderHelm works on, are sent to Anthropic with your key, under your account and your agreement with Anthropic. Your key is stored encrypted with AWS KMS and sealed again with a key tied to your team; only its last four characters are ever shown.

CoderHelm also turns knowledge text, memories and search queries into embeddings with Amazon Titan on Amazon Bedrock, in CoderHelm's own AWS account, so they can be searched. That is the only model use CoderHelm pays for itself.

### 2.6 Usage, email and support

- **Usage:** token counts by model and feature, run and review counts, and limits your admins set.
- **Email:** CoderHelm sends email about its work and your account through Amazon SES, and keeps delivery status. We do not send marketing email.
- **Support:** what you write to us, and, only while your team grants it, read-only access for our support staff for 24 hours, 72 hours or 7 days. Every read under that access is recorded in your audit log.

### 2.7 Visits to our websites

- Our servers and our content delivery network log requests (IP address, page, time, browser, the page you came from and your approximate country) for up to 30 days. We use these logs to keep the sites secure and working, and to count visits: how many pages were viewed, roughly how many people visited, and which sites sent them. The count needs no cookie and nothing runs in your browser for it, so it works the same whether you accept or reject analytics cookies. Visitors are told apart by a one-way code made from the IP address and browser with a random value that is never stored, and only the totals are kept. The logs are not shared with anyone.
- If you accept analytics cookies, Google Analytics counts page views: the page's address without anything after \`?\` or \`#\`, the page before it, your browser and device, approximate location from your IP address, and a random id kept in a cookie. Google signals and ad personalization are off. Nothing you type, and nothing about your install, is sent. If you reject analytics cookies, Google's tag never loads. See section 9.

## 3. How we use it

- To run the Service: do the work your team asks for, show it in the dashboard and send the email and messages you set up
- To keep it secure: sign-in, abuse and fraud prevention, rate limits, audit logs
- To support you and tell you about changes to the Service or these policies
- To count visits to our sites from our own server logs (only totals are kept), and to understand which pages are useful with Google Analytics, only with your consent
- To meet legal obligations

We do not sell or rent personal data, share it for cross-context behavioral advertising, or use your content to train AI models.

## 4. Legal bases (EEA, UK and Switzerland)

- **Contract:** to provide the Service you or your company signed up for (GDPR article 6(1)(b))
- **Legitimate interests:** to keep the Service secure, prevent abuse and improve it, where those interests are not overridden by your rights (article 6(1)(f))
- **Consent:** for analytics cookies (article 6(1)(a)); you can withdraw it at any time from Cookie settings
- **Legal obligation:** where the law requires us to keep or disclose data (article 6(1)(c))

For personal data inside your team's content (for example names in tickets or commit history), your company is the controller and CoderHelm processes it on your company's behalf.

## 5. Sharing

We share personal data only:

- with the sub-processors in section 6, to run the Service
- with the services your team connects, at your team's direction (section 6.2)
- when the law requires it, or to protect the rights, property or safety of our users, CoderHelm or others
- in a merger, acquisition or sale of the business, with notice to you

## 6. Sub-processors

### 6.1 Who processes data for CoderHelm

| Sub-processor | What for | Data | Where |
| --- | --- | --- | --- |
| Amazon Web Services | Hosting, databases, storage, build sandboxes, sign-in (Amazon Cognito), email (Amazon SES), embeddings (Amazon Bedrock) | All Service data | United States |
| Google (Analytics) | Counting page views on our websites, only if you accept analytics cookies | Page address, browser and device, approximate location, a cookie id | United States |

When we add or replace a sub-processor, we update this list and its date first. Customers with a Data Processing Agreement get at least 30 days' email notice and can object.

### 6.2 Services your team chooses

These services receive data because your team connects them, under your own account and agreement with each: Anthropic (your model provider), GitHub, Atlassian (Jira and Confluence), Google (sign-in and Drive), Microsoft (sign-in and Teams), Okta, Slack, Notion, Figma, Sanity, the AWS accounts and data sources you connect, and any MCP server you add. They act under their own terms and privacy policies.

## 7. Where data is stored and international transfers

The hosted Service stores data in the United States (AWS us-east-1). If you use it from elsewhere, your data is transferred to the United States. For personal data from the EEA, the UK and Switzerland, we rely on the European Commission's Standard Contractual Clauses and the UK addendum, which we include in our Data Processing Agreement. Ask for one at [support@coderhelm.com](mailto:support@coderhelm.com).

## 8. Retention

- **Your team's content** (runs and their logs, pull requests, reviews, Chat, memories, knowledge, findings, settings) is kept while your team exists, so you can see past work. Admins can delete knowledge sources, memories and lessons at any time; disconnecting a knowledge source deletes its indexed content and tokens.
- **Build sandbox copies** of a repository are deleted within one day; sandbox build logs within 7 days.
- **Service logs** are deleted after 30 days, and so are the request logs of our websites. Visit totals made from them hold no personal data and are kept.
- **Relay events** are held only while a forward is retried (at most 24 hours); delivery records are kept 14 days. Install progress reports are kept 14 days.
- **Database backups** (point-in-time recovery) roll off after 35 days; replaced versions of stored files after 30 days.
- **Deleting a team.** Removing CoderHelm's GitHub App only unlinks the repositories. To delete a team and its data, a team owner writes to [support@coderhelm.com](mailto:support@coderhelm.com). We confirm the request, delete the team's data within 30 days, and its backups roll off within 35 days after that. You can ask for an export first.
- **Billing records**, once paid plans start, are kept as long as tax and accounting law requires.

## 9. Cookies

On coderhelm.com, docs.coderhelm.com and app.coderhelm.com, a small Cookie settings card asks before any analytics cookie is set. Reject all and Accept all are equal choices, Customize lets you turn analytics on or off, and the sites work the same either way. Change your choice at any time from **Cookie settings** in the site footer, the docs sidebar and the install guide, or the account menu and sign-in page of the dashboard. Each site keeps its own choice. Self-hosted installs load no analytics and show no card.

| Name | Site | What it does | How long | Consent |
| --- | --- | --- | --- | --- |
| \`__Host-coderhelm_session\` | api.coderhelm.com | Keeps you signed in. Host-only, secure, not readable by scripts | 7 days, renewed while you use it | Strictly necessary |
| \`__Host-oauth_state_*\`, \`__Host-oauth_flow_*\` | api.coderhelm.com | Protects a Google, GitHub, Microsoft or Okta sign-in from forgery | 10 minutes | Strictly necessary |
| \`__Host-coderhelm_link_intent\` | api.coderhelm.com | Remembers an account link you started | 15 minutes | Strictly necessary |
| \`__Host-coderhelm_support\` | api.coderhelm.com | CoderHelm support staff only: their read-only view of a team that granted it | Until the grant ends | Strictly necessary |
| \`coderhelm.cookie-consent\` (browser storage) | each site | Remembers your cookie choice | Until you change it or clear it | Strictly necessary |
| \`coderhelm-install:*\` (browser storage) | docs.coderhelm.com | The install guide's progress, so you can come back to it. Stays in your browser | Until you clear it | Strictly necessary |
| Dashboard preferences (browser storage, names starting \`coderhelm\` or \`ch-\`) | app.coderhelm.com | Remembers views, drafts, folded sections and similar choices you make | Until you clear it | Strictly necessary |
| \`theme\` (browser storage) | docs.coderhelm.com | Light or dark, if you switch | Until you clear it | Strictly necessary |
| \`_ga\` | each site, host-only | Google Analytics: tells visits apart with a random id | 2 years (browsers may shorten it, such as Chrome's 400 days) | Only if you accept |
| \`_ga_<id>\` | each site, host-only | Google Analytics: keeps the state of a visit | 2 years (browsers may shorten it) | Only if you accept |

Google Analytics runs with Google's Consent Mode: every kind of storage is denied by default, and only analytics storage is granted when you accept. Ads storage is never granted. Analytics cookies are host-only, so they are never sent to other coderhelm.com addresses, including a self-hosted install's coderhelm.com address. We do not use advertising cookies or cross-site tracking. Because nothing tracks you across sites, we do not respond to Do Not Track signals; Reject all cookies in that card turns analytics off.

## 10. Security

- Data is encrypted in transit (TLS 1.2 or newer) and at rest with AWS KMS keys.
- Model keys, tokens and connection secrets are sealed with AWS KMS; secrets of data sources carry your team in their encryption context, so they cannot be opened for another team.
- Every request is scoped to its team, and roles decide who can see and change what.
- Builds run in a sandbox that holds no credentials.
- Our AWS account keeps an unchangeable audit trail of every API call for a year, with threat detection.

The [Trust](/security/) page has more. No system is perfectly secure, but we work to protect your data and will tell you if something goes wrong (section 11).

## 11. Breach notification

If a breach of security leads to the loss, change, disclosure of or access to your personal data, we will tell the affected team owners and admins without undue delay, and within 72 hours of confirming it where the law requires: what happened, what data was involved, what we are doing and what you can do.

## 12. Your rights

Depending on where you live, you can ask us to:

- give you a copy of your personal data, in a portable format
- correct it
- delete it
- restrict or object to how we use it
- withdraw consent, such as for analytics cookies, at any time

You can also complain to your data protection authority. California residents have the right to know, delete and correct, and the right not to be discriminated against for using them; we do not sell or share personal information, so there is nothing to opt out of.

Write to [support@coderhelm.com](mailto:support@coderhelm.com) with "Privacy request" in the subject. We answer within 30 days, or sooner where the law requires. If the data is part of your company's content, we may refer you to your company, which decides about it.

## 13. Children

The Service is for businesses and is not meant for anyone under 18. We do not knowingly collect personal data from children. If we learn we have, we delete it.

## 14. Google user data

CoderHelm's use and transfer of information received from Google APIs to any other app will adhere to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.

When a team admin connects Google Drive as a knowledge source, CoderHelm asks for the read-only scope \`https://www.googleapis.com/auth/drive.readonly\` and reads only the folders and files the admin selects, so that changes there stay in sync. It never creates, edits, shares or deletes files. It keeps the Google tokens encrypted and the text of the selected files indexed for that team only, to answer the team's questions in Chat and give its agents context, with a citation each time. Google user data is never shared with other customers, sold, used for advertising or used to train AI models. It is transferred to others only to provide these features (the team's own model provider processes it to answer), to comply with law, or in a merger or acquisition with notice. No person at CoderHelm reads it unless the team gives permission for a support request, it is needed for security such as investigating abuse, or the law requires it. Disconnecting Drive stops syncing and deletes its indexed content and tokens; you can also remove access from your Google account settings.

## 15. Changes to this policy

We may update this policy. For a material change we will tell your team's admins by email or in the dashboard before it takes effect. The date at the top shows the latest version.

## 16. Contact

Questions or requests about privacy: [support@coderhelm.com](mailto:support@coderhelm.com), with "Privacy request" in the subject.
`;
export default PRICING_LIVE ? privacyWithBilling(body) : body;
