// The Acceptable Use Policy. It renders as HTML at /acceptable-use/ and is
// served as-is at /acceptable-use.md.
const body = `# Acceptable Use Policy

**Effective date:** July 14, 2025

**Last updated:** December 13, 2026

This policy is part of the [Terms of Service](/terms/). It applies to everyone who uses CoderHelm's hosted service, its apps, its API and MCP server, and the hosted parts a self-hosted install can use (together, the "Service"). Running CoderHelm's software in your own AWS account is governed by its license, but the hosted parts it uses follow this policy.

## 1. What you may not do

### 1.1 Harmful code and attacks

- Build or spread malware, ransomware or code meant to damage systems or steal data
- Get into systems, accounts or data you are not allowed to access, or help anyone else do so
- Attack or test systems you don't own or have no permission to test

Defensive security work on your own systems is fine: finding and fixing vulnerabilities in your code and infrastructure is what CoderHelm's security features are for.

### 1.2 The Service itself

- Probe, scan or test the Service's security, except as described in section 4
- Get around usage limits, rate limits, team boundaries, sign-in, permissions or other controls
- Interfere with the Service or put an unreasonable load on it
- Copy, scrape or reverse engineer the Service, or extract its prompts, except as the software license or the law allows
- Use the Service to build a competing hosted product, or to train AI models
- Share accounts or keys with people outside your team, or resell access

### 1.3 Law and other people's rights

- Break the law, or help anyone else break it
- Infringe anyone's copyright, trademark, trade secrets or other rights
- Process personal data without a lawful basis, or collect it without the notice and consent the law requires
- Send spam or unwanted messages through CoderHelm's email or integrations
- Harass, threaten or harm anyone
- Pass AI output off as written entirely by a person where disclosure is required

### 1.4 Abuse of the free plan

- Create teams or accounts to get around limits
- Create fake tickets, pull requests or reviews to use up or inflate usage

## 2. What you put in

You are responsible for what you and your connected apps send to the Service. Keep secrets such as passwords and keys out of tickets and prompts; CoderHelm masks likely secrets where it can, but it can't catch everything. Don't try to make CoderHelm's agents act against this policy through crafted tickets, comments or files.

## 3. What we do about it

We may look into suspected breaches of this policy. Depending on how serious it is, we may warn you, remove content, limit or pause a feature, suspend access or end the account. Where we can, we tell you first and give you a chance to fix it. We may report illegal activity to the authorities.

If you think we got it wrong, write to [support@coderhelm.com](mailto:support@coderhelm.com) within 30 days with "Appeal" in the subject. A person reviews every appeal and answers within 14 business days.

## 4. Reporting

- **Abuse or a breach of this policy:** [support@coderhelm.com](mailto:support@coderhelm.com) with "Abuse report" in the subject.
- **A security vulnerability:** [support@coderhelm.com](mailto:support@coderhelm.com) with "Security report" in the subject. We welcome good-faith research. Test only against your own team or install, don't access or change other people's data, don't degrade the Service, don't send real email or heavy load, and give us reasonable time to fix the problem before you share it. We won't take action against research that follows these rules.
- **Copyright (DMCA):** [support@coderhelm.com](mailto:support@coderhelm.com) with "DMCA notice" in the subject. Include the work, where the infringing material is, your contact details, a statement of good-faith belief, and a statement under penalty of perjury that the notice is accurate and you are authorized to act for the owner.

## 5. Changes

We may update this policy. For a material change we will tell your team's admins at least 14 days before it takes effect. The date at the top shows the latest version.
`;
export default body;
