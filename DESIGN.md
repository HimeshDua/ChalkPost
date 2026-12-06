# ChalkPost design

## Purpose

Teachers need to see which marks need attention. Students need to find an assigned test, submit marks and understand the result. Keep the next action visible on a 320px phone.

## Layout

The workspace header owns the visible page title on phones and desktops. Start the page body with the first useful section or action. When the header already names the page or record, keep its body H1 available to screen readers only and remove the space it occupied. Use the shared PageHeader or WorkspaceHeading to apply this automatically. Keep section headings, distinct record details, and titles on standalone pages and exported documents visible.

Use the available workspace width after the sidebar takes its share. Align headings, labels and actions to the same edges. Use 16–24px between groups and 4–8px within a group. Let long names wrap. Keep actions reachable with touch and a keyboard.

Give each task one main surface. Use the shared metric strip for related counts. Its labels share a row so wrapped labels keep the numbers aligned. Use progress only when the denominator is meaningful.

## Type

Use Inter. Set body text at 14–16px, metric labels at 13px and section headings at 16–18px. Use the shared page heading scale. Use tabular figures for marks. Keep editable mobile fields at 16px or larger.

Use foreground text for names, headings, grades and counts. Use muted foreground for supporting text. Emphasize important values with weight or a neutral chip. Reserve primary-colored text for links where color helps identify an action.

## Surfaces and controls

Never put dots in chips, pills or badges. Use the shared text-only Chip for status labels and categories. Use a number for counts.

Use the existing light and dark tokens. Keep the canvas neutral, panels distinct and borders quiet. Use the shared 0.875rem radius for controls and the derived XL radius for panels. Keep the light and dark OKLCH palettes in src/index.css authoritative. Use the lighter chart-1 blue for dark-mode links. Reserve fully rounded shapes for avatars and progress tracks.

Follow the Cloudflare-inspired action hierarchy. Use solid blue for the main action, outlined buttons for alternatives and quiet controls for navigation. Keep visible focus and 44px touch targets. Explain a status in words even when it has a color.

### Status chips and explanations

Use the shared Chip for states. Use `/oklch-skill` to choose meaningful colors and verify text contrast in both themes. Use sky for an assignment, amber for marks the student still needs to submit, lavender for marks in review, and mint for an approved result or a connected provider. Use neutral chips for counts, drafts and absence. Always name the state in text. Put optional explanations in an info popover that opens by keyboard or touch. Keep scores, errors and required actions visible.

### Grade colors

Use the shared GradeChip for every grade badge. Its first letter selects the class roster color in both themes. A is green, B blue, C purple, D amber and U red. Suffixes such as + and ++ keep the same color. Keep the full grade visible and ungraded results neutral. Grade colors do not change chip size, spacing or approval status colors.

### Exports

Use one shared **Export** button with a down chevron wherever a report or question paper can be downloaded. Offer PDF, CSV and both files together in a ZIP. Keep the Export label visible on mobile. Place the menu beside the content it exports and avoid duplicate controls. Generate files directly without a Print button or browser print dialog. Keep teacher-only answers and student records out of question papers.

## Motion

Render pages, forms and results in their final position. Avoid entrance slides and fades. Keep functional loading indicators.

### Accordions and disclosures

Open and close content immediately. Keep the same `DisclosureCaret` mounted in the trigger and rotate only that icon. Use 160 ms with `cubic-bezier(.2,.7,.2,1)` in both directions. Change direction instantly when the user prefers reduced motion.

Place the caret directly inside a native `summary` or a button with `aria-expanded`. Use down to up for sections and right to down for sidebar branches. Keep navigation arrows and action icons still.

## Copy

Use classroom terms. Remove repeated instructions, generic introductions and decorative icons that add no information. Keep useful empty states, errors and recovery actions. In ChalkPost, keep the provider logo in the selector. Use text alone for nearby attribution such as 'Saved with Google Gemini' so the same logo does not appear twice.

### Vibration on phones

Keep navigation, ordinary taps, typing, blur validation and background updates quiet. Give one short pulse for a confirmed, deliberate action and two short pulses for a blocked submit or a failed action. Keep inline errors and visible confirmations available with vibration off. Bind async feedback to the form or dialog that started the action. A batch gets one outcome, even if several rows or fields fail. Respect the device preference, Reduce motion and background visibility. Profile includes a Test vibration control.
