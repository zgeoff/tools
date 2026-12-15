# Memory budgets

Budget memory for your test suite, your pre-push job and any fixtures they start. When
[`diet`](../../packages/diet/README.md) can cap memory, it reports peak memory and keeps
out-of-memory failures within the run. By default, `diet` derives the cap from the host.

- On a 2 GiB host, keep one pre-push job within 1.2 GB, including its database.
- On a shared workstation, keep one pre-push job within 2 GB and one full test suite within 4 GB.
- In CI, keep one full test suite within 8 GB.
