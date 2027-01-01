---
date: 2027-01-01
title: Read and write to a run from a program
short: Talk to a run from a program
area: Your machine
summary: Two commands for a program that follows runs. One gives what people and CoderHelm said and did on a run, the other sends it a message and says whether it was read.
link: https://docs.coderhelm.com/run-on-your-machine/#follow-runs-from-a-program
---

- **What was said and done.** `coderhelm talk <run> --json` gives messages, replies, questions, answers and steps in order, for runs in the cloud and on machines. With `--after` it gives only what is new.
- **Send a message.** `coderhelm say <run> --json` reads the text from standard input and gives the message's id.
- **Sent or read.** A message counts as read once the run's agent has answered or worked on with it, not when the run takes it.
- **Sent again, kept once.** When the connection ends before an answer, the same words can be sent again without arriving twice.
- **Steps that fail later.** A step on your machine that failed after you were told of it is named in `changed`.
- **Lighter to ask often.** The commands on a machine share one sign-in and renew it only when it runs out. Ending a command in the middle of that no longer costs the machine its sign-in.
- `say --json` now ends with the same exit codes as `answer --json`: a refusal is 5, where it was 1. `error` and `said` are left out where they were `null`.
- Needs runner 0.1.41: `coderhelm update` installs it.
