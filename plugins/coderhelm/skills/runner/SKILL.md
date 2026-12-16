---
name: runner
description: Set up this machine to run the person's CoderHelm tickets in their own Claude Code (install), or say what it runs now (status). Use for /coderhelm:runner install or /coderhelm:runner status.
argument-hint: "install | status"
disable-model-invocation: true
---

# The CoderHelm runner

The argument is `$ARGUMENTS`.

## install

1. Check the machine: macOS or Linux (on Windows, WSL2), and not root. Say what is missing.
2. Show the person the command and what it does, then ask before running it:

   ```sh
   curl -fsSL https://coderhelm.com/install | sh -s -- --no-setup
   ```

   It installs only signed releases of the CoderHelm runner from GitHub, after checking the signature and the checksum, into `~/.coderhelm/bin`. If the person prefers Homebrew, the same runner installs with `brew tap coderhelm/tap && brew trust coderhelm/tap && brew install coderhelm` (Homebrew asks to trust a tap before it installs from it); then the setup command is `coderhelm setup`. On a self-hosted install, use the address the person's Your machine page shows, `https://<their CoderHelm address>/api/runner/install.sh`, with `--server https://<their CoderHelm address>`.
3. Then tell the person to run `~/.coderhelm/bin/coderhelm setup` themselves in a terminal. Setup opens a browser page with four digits to check against the terminal, and one Claude sign in for CoderHelm runs. Both need the person, so don't run setup for them.
4. When they're done, their Your machine page in CoderHelm says "Connected".

## status

Run `coderhelm status` (or `~/.coderhelm/bin/coderhelm status`) and show its lines: the machine and whether it is ready, what runs now, what waits, and each repository's state with its fix. If the runner isn't installed, say so and offer `/coderhelm:runner install`.

## Anything else

Say the two choices: `install` or `status`.
