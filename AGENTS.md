# ENKO Light Studio

The shared branch is `main` in the private repository `s-girich/enko-light`.
Use Russian with the user. Read `CLAUDE.md` for the file map and project conventions.

## Working across devices

- At the start of a development session, inspect `git status -sb` and the origin URL. On a clean main branch run `npm run sync` before editing. Read the latest commits and `ROADMAP.md` for context.
- Preserve any existing local edits. If offline, say the checkout may be stale. If histories diverge, compare both sides before reconciling. Never force-push, reset or discard work to sync.
- After completing a requested change on main, run the relevant checks, review the diff, stage only the intended files and commit them. Run `npm run sync` to publish completed commits to the private origin unless the user asks for local work only. On other branches preserve the user's branch workflow.
- Check that `git rev-parse HEAD` matches `git ls-remote origin refs/heads/main`. Report the commit and any changes still local. Retry pending pushes next session. No background sync runs between sessions.
- Keep `ROADMAP.md` current when decisions or priorities change. Never commit credentials, machine-specific files or generated test captures.
