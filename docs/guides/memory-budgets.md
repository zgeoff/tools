# Memory budgets

When [`diet`](../../packages/diet/README.md) can cap memory, it reports peak memory and keeps
out-of-memory failures within the run. By default, `diet` derives the cap from the host.
Use the targets below to budget memory for a test suite, a pre-push job and any fixtures they start.

- A 2 GiB host: one pre-push job, its database included, within 1.2 GB.
- A shared workstation: one pre-push job within 2 GB, and one full test suite within 4 GB.
- CI: one full test suite within 8 GB.
