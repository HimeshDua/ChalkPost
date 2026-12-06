# Web Haptics skill source

`SKILL.md` and `LICENSE` are copied unchanged from [lochie/web-haptics at 7904ed1](https://github.com/lochie/web-haptics/tree/7904ed1e1c92e093c1861091e4d809f7d00b7d0d).
That revision stores the skill at the library repository root. ChalkPost vendors these two upstream files and locks this directory as a local skill.

When updating the skill, copy both files from the new revision, update the link above, and regenerate the lock entry with `npx skills add ./.agents/skills/web-haptics --agent codex claude-code -y`. Check the result with `npx skills install --frozen-lockfile --agent codex claude-code`.
