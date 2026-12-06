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
- For haptics, use `find-haptic-opportunities` to choose meaningful actions and `web-haptics` for implementation guidance. Reuse the shared feedback helper. Keep ordinary taps quiet.

If a skill is missing from the current catalog, read its instructions from ~/.agents/skills/<skill>/SKILL.md in WSL Ubuntu. Report any unavailable skill.

Follow the user's check limits. Run browser checks or start servers only when requested. State which layouts and interactions remain unverified.
