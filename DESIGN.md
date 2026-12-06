# ChalkPost design

## Purpose

Teachers need to see which marks need attention. Students need to find an assigned test, submit marks and understand the result. Keep the next action visible on a 320px phone.

## Layout

Use the available workspace width after the sidebar takes its share. Align headings, labels and actions to the same edges. Use 16–24px between groups and 4–8px within a group. Let long names wrap. Keep actions reachable with touch and a keyboard.

Give each task one main surface. Use the shared metric strip for related counts. Its labels share a row so wrapped labels keep the numbers aligned. Use progress only when the denominator is meaningful.

## Type

Use Inter. Set body text at 14–16px, metric labels at 13px and section headings at 16–18px. Use the shared page heading scale. Use tabular figures for marks. Keep editable mobile fields at 16px or larger.

## Surfaces and controls

Never put dots in chips, pills or badges. Use the shared text-only Chip for status labels and categories. Use a number for counts.

Use the existing light and dark tokens. Keep the canvas neutral, panels distinct and borders quiet. Use the shared 0.875rem radius for controls and the derived XL radius for panels. Keep the light and dark OKLCH palettes in src/index.css authoritative. Use the lighter chart-1 blue for dark-mode links. Reserve fully rounded shapes for avatars and progress tracks.

Follow the Cloudflare-inspired action hierarchy. Use solid blue for the main action, outlined buttons for alternatives and quiet controls for navigation. Keep visible focus and 44px touch targets. Explain a status in words even when it has a color.

## Motion

Render pages, forms and results in their final position. Avoid entrance slides and fades. Keep functional loading indicators.

## Copy

Use classroom terms. Remove repeated instructions, generic introductions and decorative icons that add no information. Keep useful empty states, errors and recovery actions.

### Vibration on phones

Keep navigation, ordinary taps, typing, blur validation and background updates quiet. Give one short pulse for a confirmed, deliberate action and two short pulses for a blocked submit or a failed action. Keep inline errors and visible confirmations available with vibration off. Bind async feedback to the form or dialog that started the action. A batch gets one outcome, even if several rows or fields fail. Respect the device preference, Reduce motion and background visibility. Profile includes a Test vibration control.
