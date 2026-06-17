# Security Policy

Orrery is local-first software for a trusted owner machine. It is not designed to
be exposed directly to the public internet.

## Supported Use

- Run on `127.0.0.1` by default.
- Use `--tailscale` only on a private tailnet you control.
- Keep the printed access-token URL private.
- Review generated `.claude/orrery/`, `.claude/loops/`, `TRIAGE.md`, and ledger
  files before committing them anywhere.
- Run a one-time check and review the preflight before launching a loop into an
  automatic schedule.

## Sensitive Data

Orrery asks Claude Code to read local project files. Do not point it at projects
containing secrets, private databases, logs, credentials, or regulated data unless
you are comfortable with your local Claude Code setup reading those files.

Generated briefs and proposals may summarize private project details. Treat them
as local artifacts until reviewed.

## Reporting Vulnerabilities

If you find a vulnerability, please open a private security advisory on GitHub if
available. If that is not available, open an issue with a minimal description and
avoid posting working exploit details or secrets.

## Known Boundaries

- Orrery authenticates with a bearer token, not user accounts.
- Orrery is single-user and local-first.
- Orrery can start local Claude Code runs after confirmation.
- Orrery blocks automatic scheduling until launch preflight passes.
- Orrery's scheduler support is currently macOS-focused.
