// The contact page. It renders as HTML at /contact/ and is served as-is at
// /contact.md. Every kind of request goes to one address; the subject line
// routes it.
const body = `# Contact Us

Questions, feedback or a problem? Write to [support@coderhelm.com](mailto:support@coderhelm.com). A person reads every message. Signed in, you can also open a ticket from Help in the dashboard.

Put one of these in the subject so it reaches the right person quickly:

- **Support:** product questions, bug reports or account help
- **Privacy request:** a copy of your data, a correction, deletion or any other privacy right, or a Data Processing Agreement
- **Security report:** a vulnerability or a security concern ([how to report one](/acceptable-use/#reporting))
- **Abuse report:** a breach of the [Acceptable Use Policy](/acceptable-use/)
- **DMCA notice:** a copyright complaint
- **Legal:** anything about the [Terms](/terms/)

## Response times

We aim to answer within 2 business days. We answer privacy requests within 30 days, or sooner where the law requires.
`;
export default body;
