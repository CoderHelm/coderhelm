---
date: 2026-12-21
title: A ticket across several repositories runs on your Mac
short: Several repositories on your Mac
area: Your machine
link: /runs/
summary: A ticket whose plan changes more than one repository now plans and codes on your Mac when it is ready for every one of them, with one copy of each and one pull request per repository.
---

- **Several repositories on your Mac.** A ticket whose plan changes more than one repository used to always code in CoderHelm's cloud. Now it goes to your Mac when your Mac is ready for every repository it changes: each picked there, its copy ready, and your GitHub access able to read it. Your Mac makes one copy of each, side by side, and writes the code in all of them; CoderHelm checks each again and opens one pull request per repository, as before. It needs runner 0.1.12 or newer on the Mac ([#1288](https://github.com/CoderHelm/coderhelm-platform/pull/1288)).
- **Which repository isn't ready, said.** When your Mac isn't ready for one of them, the run codes in the cloud at once and the run page names that repository and why, such as "Your Mac isn't ready for orders-api".
- **The run page names the repositories.** While it reads such a ticket the run page says "Choosing repositories", then "Your Mac takes the plan and code for storefront and orders-api next".
