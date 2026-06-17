# Contributing

Thanks for helping improve Orrery.

## Local Setup

```sh
npm install
npm run dev:server
npm run dev:web
```

Run tests:

```sh
npm test
```

Build the frontend:

```sh
npm run build
```

## Principles

- Keep Orrery local-first.
- Bind to localhost by default.
- Treat project files and generated artifacts as potentially private.
- Keep loop autonomy explicit and confirm-gated.
- Prefer plain files over hidden databases.
- Keep generated specs readable by a human.

## Pull Requests

Please include:

- A short explanation of the behavior change.
- Tests for parser, trust, cadence, or triage changes where applicable.
- A note about security implications if the change touches auth, filesystem access, spawning, scheduling, or Claude tool grants.

Do not include personal project artifacts, logs, secrets, generated ledgers, or `.claude/orrery` output in commits.
