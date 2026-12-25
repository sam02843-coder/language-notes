# Repository instructions

This repository publishes the study website via GitHub Pages.

- For quiz creation, grading-result publication, and other study-site updates, publish only the necessary frontend files and intended public study content here.
- Never commit Cloudflare Worker source, server-side authentication, membership management, server-side grading, synchronization implementations, deployment secrets, API keys, or private user data to this public repository. This applies to new files, copies, backups, generated files, and commit history.
- Keep backend source exclusively in the owner's designated private GitHub backend repository. Verify that the destination repository is private before writing any backend source. If the private repository is unavailable, ask the owner rather than using this public repository.
- Keep runtime secrets in Cloudflare Secrets or other authorized secret storage, not in GitHub source code (including private repositories).
- Preserve existing client-side functionality, published quiz content, and deployed backend configuration. Do not rewrite existing Git history without separate owner approval.
