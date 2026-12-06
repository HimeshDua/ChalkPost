<p align="center"><img src="public/dot/icon-192.png" width="80" height="80" alt="" /></p>

<h1 align="center">ChalkPost</h1>

<p align="center">Classroom tests, marks and student progress.</p>

<p align="center"><a href="#run-locally">Run locally</a> · <a href="#classroom-workflow">Classroom workflow</a> · <a href="#contributor-skills">Contributor skills</a></p>

## Classroom workflow

| Teachers | Students |
| --- | --- |
| Write MCQs, short answers, long answers and numerical questions | Open assigned tests and print a question paper |
| Duplicate a test or reuse questions from saved tests in the same subject | See how many questions to attempt |
| Assign to a class or selected students | Submit an overall score for teacher review |
| Approve marks individually or in bulk and record absences | Track pending marks, recent results and subject trends |
| Review class performance and download results as PDF or Excel-compatible CSV | Read assignment and approval notifications inside the app |

For a five-question paper, choose **Any 4 of 5** to let students skip one question. Set the total marks for the four attempted questions. The teacher still reviews one overall score.

The editor keeps recovery copies on the current device for up to seven days. Save a draft to keep it in Supabase. On shared devices, use separate browser profiles. Notification read state is also local. The installed app needs a connection for classroom data. Offline navigation shows a retry page.

## Install on a phone

Open the deployed HTTPS site. On Android, use the browser menu to install ChalkPost. On iPhone, use Safari’s Share menu and **Add to Home Screen**. The installed app uses the same classroom and permissions.

Keep the editor open if the connection drops. For offline reading, open Profile while online, turn on **Offline reading**, and wait for **Ready for offline reading** before disconnecting. Reopen the production site or installed app on the same device and browser profile. The local Vite development server does not support offline reloads. **Try again** returns to the original route once the connection is back. Saving, assigning and submitting marks require a connection. The app does not queue marks for later submission.

## Run locally

Use Node.js 24 and npm. For a new backend, complete [Supabase setup](#use-supabase-free) first.

```sh
npm ci
cp .env.example .env.local
# Fill in the public Supabase values before starting Vite.
npm run dev
```

## Contributor skills

[AGENTS.md](AGENTS.md) and [CLAUDE.md](CLAUDE.md) describe the project conventions. The [bundled skills](.agents/skills) include [interface skills by Jakub Krehel](https://jakub.kr/skills) and shadcn. Run `npm run lint:ui` to check the frontend with Oxlint and the recommended Outtrue design-system rules. [skills-lock.json](skills-lock.json) records their sources. Additional local skills such as Impeccable, mobile-responsive, mobile-native and pwa-review are optional development tools. Running ChalkPost requires none of them.

## Frontend

ChalkPost uses React, Vite, Tailwind CSS and shadcn/ui. The starting preset was `b1FQgLctU` (Base Nova). Inter is bundled locally. Icons come from the free Hugeicons set. The browser uses the same Supabase project for teachers and students.

Press Ctrl+K or Command+K to find a page, class or test. Search follows the signed-in account’s classroom access. On phones, use the search button in the header and the sidebar drawer.

| Folder | Responsibility |
| --- | --- |
| `src/app` | Session, workspace navigation, search and classroom loading |
| `src/features/accounts` | Sign-in, profile and shared account validation |
| `src/features/classes` | Class lists and student account management |
| `src/features/tests` | Test editor, assignment, marks, review and results |
| `src/domain` | Classroom types, grading, result status and avatar keys |
| `src/data` | Supabase calls and database types |
| `src/components` | Shared classroom controls, icons, mascots and shadcn primitives |
| `src/lib` | Shared field-error mapping and utilities |
| `src/styles` | App-wide styles and mobile overrides |

Each feature keeps its Zod schemas in `validation.ts`. Class roster forms reuse the account schemas. Parse raw form values before saving and send the parsed values to Supabase. Preserve password whitespace. Check for blank marks before converting them to numbers so an empty field cannot become a zero.

Keep authoritative permissions and data checks in Supabase. Browser validation gives earlier feedback and can be bypassed.

Run `npm run typecheck` and the relevant files under `tests/` with `node --experimental-strip-types --test`. For form changes, check invalid input, keyboard focus, correction and successful submission on a phone-sized screen.

## Teacher password recovery

When teacher email recovery is enabled, teachers can request a single-use code from the sign-in screen and enter it in the app with a new password. Students still ask their teacher for a reset. See [email delivery and rollout](docs/teacher-password-recovery.md) before enabling recovery in a web or Android release.

## Use Supabase Free

1. Create a Supabase project on the Free plan. In its SQL Editor, apply the files in `supabase/migrations` in filename order, once per migration.
2. Disable public sign-up in Supabase Authentication. Set the minimum password length to 12 and enable **Require current password** before serving the app. Profile changes rely on Auth enforcing `current_password`. Keep nonce-based reauthentication off until the app supports that flow. Enable leaked-password protection when the plan supports it. Create the initial teacher account in the dashboard. Teachers can add new student accounts from Classes. Give each student an individual account and issue credentials privately. Use separate teacher and student accounts.
3. For routine teacher onboarding, use the [single-page Add teacher workspace](docs/add-teacher.md). For initial setup, add the actual classes and memberships in the SQL Editor. Use account IDs from **Authentication → Users**. Repeat the membership insert for each teacher. Only add student memberships manually for accounts you have already verified.

```sql
insert into public.classes (name)
values ('Class A'), ('Class B')
returning id, name;

insert into public.memberships (class_id, user_id, role, display_name)
values
  ('<class-a-id>', '<teacher-user-id>', 'teacher', '<teacher-name>'),
  ('<class-b-id>', '<teacher-user-id>', 'teacher', '<teacher-name>'),
  ('<class-a-id>', '<student-user-id>', 'student', '<student-name>');
```

4. Apply the student password reuse migration before updating an existing installation. Deploy the teacher password reset Edge Function to the same linked Supabase project with `supabase functions deploy reset-student-password`. Keep JWT verification enabled. The function uses Supabase's server-side credentials and checks that the teacher manages all of the student's classes before resetting the account password.
5. Copy `.env.example` to `.env.local`. Fill in the project URL and the **publishable** key from Supabase. The `VITE_` values are included in the browser bundle. Keep secret keys and real rosters out of the source files.
6. Use Node 24 with `npm ci`, then run `npm run dev` for local use.

## Publish the web app

Create a static Cloudflare deployment on the Free plan. Use `npm run build` and serve `dist`. Set the same two public Supabase variables in the build environment. The app uses hash routes, so links open directly from the static site.

Deploy the enrollment function with `supabase functions deploy create-student` after applying the enrollment migration. Keep JWT verification enabled. Teachers should verify each login address with the student before creating an account. The app treats it as a teacher-issued login and sends no confirmation email. Share the initial password privately and have the student change it in Profile. If account creation succeeds but enrollment fails, the owner should verify the account ID and class before adding the missing membership. Never attach an existing login based on email alone.

For shared scores, open an assigned test and choose **Record shared marks**. Select at least two eligible students. Group mode gives each member the full mark with a group label. In Team mode, select the student who answered each question and enter the points earned. Unanswered questions count as zero. ChalkPost totals the points and saves the full team score separately for each member. Apply migration 20261205190000_team_question_points.sql before using this editor. Older results retain their original totals. Review the names and score before approval. Approved scores are final. Students see their own score and label. Only teachers of that class can read the answer attribution.

The Supabase dashboard owner creates initial accounts. Teachers can edit student names from their class roster. A teacher can reset a password when they teach every class that student attends. ChalkPost accounts keep the login email they were enrolled with. Save regular database exports securely. The Free plan can pause after a period of inactivity.

## Verify the first class

1. Sign in as a teacher, save a draft for selected students, reload it, and verify the same students are checked before assigning. An empty selection stays empty. Whole-class drafts use the roster at assignment time. Older drafts have no saved selection, so check their audience before assigning.
2. Sign in as that student and submit marks. Sign in as a peer and check that the test is unavailable to them.
3. Return to the teacher account, correct the score if needed, and approve it. Check that the student's approved marks, percentage, and Sindh grade match.
4. Open Profile as both roles, save a display name and mascot, and sign out there. Open a class as its teacher, verify the counts, rename a test student, and reset their password. Confirm the student signs in with the same email and the new password.

`npm run typecheck` checks the client. `npm test` runs grade checks, database checks with PGlite, and password reset handler checks with simulated Supabase requests.



## Optional question generation

Teachers can add notes or import text from PDF, Markdown and TXT in Subject library.
Each subject holds 10 MiB. Only extracted text is stored. Scans require OCR elsewhere.
In AI settings, enter a Gemini, Groq, xAI or OpenAI API key and load its available text models.
Choose a model and save. Each teacher can choose a different model for each provider,
even with a shared school key. You can change models without entering a saved key again.
ChalkPost checks the provider's list again before saving a change. If a model disappears,
refresh the list and choose another. Verification sends no questions or classroom material.
It does not guarantee generation quota, billing credit or permission to generate.
In Create test, generate and review questions before adding them. Manual editing works without a key.

The selected provider receives relevant excerpts, the topic, optional teacher instructions and snippets of existing questions to limit repetition.
Remove private student data first. Provider quotas and charges vary. ChalkPost never switches providers automatically.
The Answer key tab saves generated answers privately for the teacher and test. Generation sends question text and choices to the selected provider. Recheck with AI also sends the saved answers. A completed recheck replaces the previous key only after every answer is ready. Review suggestions before marking.

Generation runs in batches of up to ten, with up to 100 questions per test.
Before each batch, ChalkPost checks the selected model's current limits. It reserves
space for the instructions and answers, then fits relevant passages and previous
question hints into the remaining space. Token counts are conservative estimates.
When a provider omits a limit, the picker marks the fallback as estimated.
Recommended models are suggestions. Teachers keep their saved selection until they change it.

For a fresh Supabase installation apply migrations and deploy teacher-providers and generate-questions.
Set CHALKPOST_KEY_SECRET once as a server secret containing 32 random bytes encoded as base64.
Replacing it requires migrating saved keys or asking teachers to enter them again.
OpenAI uses the Responses API with store disabled. API usage is billed separately from ChatGPT subscriptions.
Optional shared defaults are GEMINI_API_KEY, GROQ_API_KEY, XAI_API_KEY and OPENAI_API_KEY.
GEMINI_MODEL, GROQ_MODEL, XAI_MODEL and OPENAI_MODEL set defaults for teachers without a saved choice.
Keep provider credentials out of VITE variables.
