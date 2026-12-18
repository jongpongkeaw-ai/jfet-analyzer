# SDD ledger — plan: docs/superpowers/plans/2026-05-22-jfet-self-bias.md

Pre-flight: no shared interfaces (linear pipeline: parse_inputs -> solve_self_bias -> plot helpers -> GUI). No conflicts.
Ruling: git is not installed on this machine and repo is not a git repo — cannot create branch or make commits. Will proceed with file changes and ledger tracking only; user should init git/commit if desired. — avoids blocking on unavailable tool — cost if wrong: no version history until user commits.
Ruling: Python runtime is `py -3` (Python 3.15.3) with tkinter and matplotlib installed; Windows Store `python` stub is not usable. Will use `py -3` for all test/run commands. — verified by command output — cost if wrong: commands fail (low).
