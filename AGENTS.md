# ChalkPost frontend and mobile design

Apply these skills automatically when designing, implementing, debugging or reviewing the student PWA. Read each relevant SKILL.md before starting. Combine matching skills without waiting for the user to name them.

- Never put dots in chips, pills or badges. Use the shared text-only Chip for status labels and categories. Use a number for counts.
- Use `impeccable` for all visible UI changes. Preserve existing components, typography, spacing and accessible interaction patterns.
- Use `better-layout` and `better-typography` for spacing, alignment and text. Use `better-ui` for radii. Follow DESIGN.md and run the Impeccable context launcher from the WSL project root.
- Add `design-taste-frontend` for new screens, redesigns and visual polish. Keep the result consistent with ChalkPost.
- Use `mobile-responsive` for every new screen and any layout or sizing change. Start at 320 CSS pixels. Let content guide breakpoints through tablet and desktop. Handle long titles, large text and overflow.
- Use `mobile-native` for new screens and mobile interactions. Account for touch, safe areas, browser bars, scrolling and the open keyboard. Keep actions reachable in browser and installed mode.
- Use both mobile skills for responsiveness fixes and reviews.
- Use `pwa-review` for PWA audits, release reviews and changes to installation, offline behavior, caching or standalone mode.

## Choosing a project skill

Prefer the version in `.agents/skills/<name>/SKILL.md`. Codex reads that directory and Claude Code uses the links in `.claude/skills/`. Follow `DESIGN.md` and the existing mobile checks.

- For haptics, use `find-haptic-opportunities` to choose meaningful actions and `web-haptics` for implementation guidance. Reuse the shared feedback helper. Keep ordinary taps quiet.
- Use `better-layout` for responsive structure, `better-typography` for text hierarchy, and `better-ui` for controls and surfaces.
- Use `better-colors` for semantic tokens and contrast, `better-accessibility` for keyboard and assistive technology, `better-writing` for interface copy, and `better-motion` when motion is part of the task.
- Use `better-interface` to review an existing screen or flow. Use `build-design` to implement a supplied design reference.
- Invoke these workflows on request. Use `/interface-review` for a change or PR, `/state-machine` to preview component states, `/break` to stress-test them, and `/variant` to compare alternatives. Use `/explain-interface` to study a reference, `/afk` for unattended work, and `/upskill` to suggest workflow improvements.

If a skill is missing from the current catalog, read its instructions from ~/.agents/skills/<skill>/SKILL.md in WSL Ubuntu. Report any unavailable skill.

Follow the user's check limits. Run browser checks or start servers only when requested. State which layouts and interactions remain unverified.
