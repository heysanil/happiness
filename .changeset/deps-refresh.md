---
'happiness': patch
---

Dependency refresh within existing ranges: Next.js 16.5, React 19.3, mysql2 3.27, `@upstash/redis` 1.41, Playwright 1.66 and others. Unused `yargs`, `@types/yargs` and `react-markdown` are removed, and build and release tooling moves to `devDependencies`. mysql2 3.27 refuses caching_sha2 public key retrieval over a non-TLS connection by default: a self-hosted `DATABASE_DRIVER=mysql2` deployment on MySQL 8 without TLS adds `?allowPublicKeyRetrieval=true` to `DATABASE_URL`.
