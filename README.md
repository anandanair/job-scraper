# Shortlisted — Your AI Job Search Agent

<div align="center">

[![GitHub stars](https://img.shields.io/github/stars/anandanair/shortlisted?style=flat-square&logo=github)](https://github.com/anandanair/shortlisted/stargazers)
[![GitHub release](https://img.shields.io/github/v/release/anandanair/shortlisted?style=flat-square&color=indigo)](https://github.com/anandanair/shortlisted/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16%20(React%2019)-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

**Shortlisted finds jobs for you through the day, scores each one against your resume, tailors your resume and cover letter for the best matches, and keeps track of every application.**
It runs on your own computer as a desktop app for Windows and Mac. You bring your own AI key (Gemini has a free tier), and your data stays with you.

*Formerly **JobTrack** (`anandanair/job-scraper`). Existing installs keep working and move over by themselves.*

[Quick start](#-quick-start) • [Screenshots](#-screenshots) • [Features](#-features) • [Demo mode](#-demo-mode) • [Daily use & updates](#-daily-use--updates) • [For developers](docs/DEVELOPMENT.md) • [Contributing](CONTRIBUTING.md)

<br />

[![Download the app](https://img.shields.io/badge/⬇️%20Download-Desktop%20%26%20Portable%20App-2563EB?style=for-the-badge)](https://github.com/anandanair/shortlisted/releases/latest)

<br />

<img src="docs/images/demo.gif" alt="A tour of Shortlisted: Daily Apply, matches, Company Intel, a tailored resume, the application tracker and analytics" width="900" />

<sub>All screenshots show demo mode: a made-up person and fictional companies.</sub>

</div>

> **Like it?** A **⭐ star** helps other job seekers find Shortlisted.

---

## ✨ Why Shortlisted?

- **It does the searching for you.** Shortlisted checks LinkedIn, company career pages (Greenhouse, Lever, Ashby), RemoteOK and Singapore's CareersFuture every hour, for any job title and any country.
- **It tells you what's worth your time.** Every job gets a match score against your resume, with the skills you have, the ones you're missing and anything to watch out for.
- **Every application gets its own resume.** For the jobs you like it writes a tailored resume that keeps your real history, plus a cover letter, screening answers and interview prep.
- **One calm daily routine.** Pick today's jobs, apply step by step with everything ready to copy, and build a streak.
- **Your data stays yours.** Everything is kept on your computer by default. No account to sign up for, and the AI runs with your own key: Gemini, OpenAI, Anthropic, Fireworks, or a local model through Ollama.

---

## 🚀 Quick start

> **You'll need one thing:** an AI key. A free [Google AI Studio](https://aistudio.google.com/) Gemini key works, and so do OpenAI, Anthropic, Fireworks or a local **Ollama**. The setup screens walk you through it.
>
> Want to look around first? Pick **Try a demo first** on the first setup screen to explore with sample data.

### Option 1: Desktop app *(recommended)*

Open the **[latest release](https://github.com/anandanair/shortlisted/releases/latest)** and download **one** file. The "Which file do I download?" table on that page links straight to it:

| Your computer | Download this |
| --- | --- |
| **Windows** 10 or 11 | `Shortlisted-Setup-<version>.exe`, then run it |
| **Mac with an Apple chip** (M1, M2, M3, M4…) | `Shortlisted-<version>-Mac-Apple-Chip.dmg`, then drag **Shortlisted** to **Applications** |
| **Mac with an Intel chip** | `Shortlisted-<version>-Mac-Intel.dmg`, then drag **Shortlisted** to **Applications** |

Not sure which Mac you have? Apple menu → **About This Mac**: "Chip: Apple M…" means Apple chip, "Processor: … Intel" means Intel. Ignore the other files on the release page; the app uses them to update itself.

Prefer not to install? The **portable app** runs from a folder and opens in your browser:

- **Windows:** unzip `Shortlisted-portable-win-x64.zip` and double-click `Shortlisted.bat`
- **macOS:** unzip `Shortlisted-portable-mac-arm64.zip` (or `mac-x64.zip`) and double-click `Shortlisted.command`

> **First launch:** releases aren't code-signed yet. On Windows, click **More info → Run anyway**. On macOS, right-click the app and choose **Open**, or allow it under **System Settings → Privacy & Security**.

### Option 2: One-line install *(Linux, or if you already have Node.js)*

- **Windows (PowerShell):**
  ```powershell
  irm https://raw.githubusercontent.com/anandanair/shortlisted/main/install.ps1 | iex
  ```
- **macOS / Linux:**
  ```bash
  curl -fsSL https://raw.githubusercontent.com/anandanair/shortlisted/main/install.sh | bash
  ```

This installs Shortlisted into `~/Shortlisted`, adds a shortcut and opens `http://localhost:3000/setup`.

### Option 3: Free cloud deploy *(Vercel + Supabase)*

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fanandanair%2Fshortlisted&env=NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY,SUPABASE_SERVICE_ROLE_KEY)

Runs the app on Vercel, keeps your data in a free [Supabase](https://supabase.com) project and looks for jobs every hour with GitHub Actions on your fork.

### Using more than one computer?

In setup, choose **Sync across devices** to keep your data in a free Supabase project instead of on this computer. This also lets GitHub run your searches in the cloud when your computer is off. You can move your data either way later in **Settings → Data**.

---

## 📸 Screenshots

<details open>
<summary><strong>Daily Apply: pick today's jobs</strong></summary>
<br />
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/daily-apply-dark.png" />
    <img src="docs/images/daily-apply-light.png" alt="Daily Apply: triage today's new matches with why you fit and what to watch out for" width="900" />
  </picture>
</p>
Go through fresh matches one at a time: lock in the ones you want, pass on the rest, and set a daily goal.
</details>

<details open>
<summary><strong>Apply Kit: everything ready to copy</strong></summary>
<br />
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/apply-kit-dark.png" />
    <img src="docs/images/apply-kit-light.png" alt="Apply sprint with the Apply Kit: contact details, screening answers and cover letter" width="900" />
  </picture>
</p>
Apply step by step. Your tailored resume, contact details, screening answers and cover letter sit next to the job, ready to paste into the form.
</details>

<details open>
<summary><strong>Matches: scores, skill gaps and next steps</strong></summary>
<br />
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/top-matches-dark.png" />
    <img src="docs/images/top-matches-light.png" alt="A match with match score, matching and missing skills, and steps to apply" width="900" />
  </picture>
</p>
See how well each job fits, which skills you have and which you're missing, and what's left to do before you apply.
</details>

<details>
<summary><strong>Company Intel: know who you're applying to</strong></summary>
<br />
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/company-intel-dark.png" />
    <img src="docs/images/company-intel-light.png" alt="Company Intel with ratings, recent news, what people like and complain about" width="900" />
  </picture>
</p>
A summary of the last 30 days from public sources: news, Hacker News, Reddit, GitHub and job boards, plus employee ratings and what people like or complain about.
</details>

<details>
<summary><strong>Tailored resume: edit with a live PDF preview</strong></summary>
<br />
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/tailored-resume-dark.png" />
    <img src="docs/images/tailored-resume-light.png" alt="Tailored resume editor beside a live ATS-friendly PDF preview" width="900" />
  </picture>
</p>
Each top match gets its own resume. Edit it section by section and see the ATS-friendly PDF update as you type.
</details>

<details>
<summary><strong>Applied: track every application</strong></summary>
<br />
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/applied-dark.png" />
    <img src="docs/images/applied-light.png" alt="Application tracker with interview steps, journey and people" width="900" />
  </picture>
</p>
Follow each application from Applied to Interviewing to Offer. Log interview steps and contacts, and get reminded when it's time to follow up.
</details>

<details>
<summary><strong>Analytics: streaks and progress</strong></summary>
<br />
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/analytics-dark.png" />
    <img src="docs/images/analytics-light.png" alt="Analytics with streak, weekly goal, activity heatmap and application outcomes" width="900" />
  </picture>
</p>
Your streak, weekly goal, a year of activity and how your applications are going.
</details>

---

## 🌟 Features

### Finding jobs
- **Sources:** LinkedIn, company career pages on **Greenhouse**, **Lever** and **Ashby**, **RemoteOK**, and Singapore's **CareersFuture** (used only when you target Singapore).
- **Any job, any country:** search for any job title in the places you choose, including remote.
- **Add any job by link:** paste a job URL and Shortlisted reads the posting for you.
- **Your own search plan:** the AI asks what you want next and makes one plan that every search and score follows.
- **Gentle on job sites:** a little every hour, with a daily limit per site that drops when a site asks to slow down.

### Scoring and research
- **One score, two halves:** can you get the job, and is it what you want? Jobs that break one of your limits, like your lowest pay, never count as good matches. Close ones wait in a **Maybe** tab with the reason.
- **Skill gaps and red flags:** see what you have, what you're missing and what to watch out for in every job.
- **Company Intel:** ratings, company facts, recent news and discussions, and an AI summary of the company's culture and risks.

### Applying
- **Tailored resumes:** a three-step AI process picks the most relevant experience and rewrites your bullet points for the job, without inventing anything or changing your dates and titles.
- **Resume Studio:** keep your main resume, choose a design, and download ATS-friendly PDFs.
- **Cover letters, outreach and interview prep:** generate a cover letter in the tone you want, a LinkedIn note or cold email, and a prep guide with likely questions and STAR answers.
- **Screening answers:** answers to common application questions, saved so you can reuse them.
- **Daily Apply and streaks:** a daily goal, a sprint through today's jobs and an Apply Kit with everything to copy.
- **Application tracker:** statuses, interview steps, contacts, notes and follow-up reminders.

### Running in the background
- **Looks every hour:** the desktop app checks for new jobs from the system tray (with **Launch at Login**). Other installs use Windows Task Scheduler, a macOS LaunchAgent or cron. You can also run searches with GitHub Actions in the cloud.
- **One-click updates:** Shortlisted tells you when a new version is out and updates itself, keeping your data and settings.
- **Backups:** download a backup of your data and restore it in **Settings → Data**.
- **Themes:** light, dark or system, plus five color themes.

---

## 🧪 Demo mode

Show Shortlisted without showing your own data. That's handy for screenshots, tutorials or showing the app to a friend.

- Turn it on in **Settings → Demo mode**, or pick **Try a demo first** on the first setup screen.
- You'll see a made-up person with sample jobs, tailored resumes, cover letters and applications at fictional companies. Your own data stays hidden and untouched.
- Try anything. **Reset sample data** puts it all back. AI features use your own AI settings.
- Only the browser you turned it on in shows the demo. Add `?capture=1` to the address to hide the demo banner in that tab while you take screenshots.

Demo mode isn't available on Vercel deployments.

---

## ☀️ Daily use & updates

- **Desktop app:** open **Shortlisted** from the Start menu or Applications. Closing the window keeps it in the system tray or menu bar so the background searches keep running. Use the tray menu for **Launch at Login** or **Run Pipeline Now**.
- **Portable app:** double-click `Shortlisted.bat` (Windows) or `Shortlisted.command` (macOS). It opens in your browser.
- **Installed with the one-line script:** use the desktop shortcut, or [`start.bat`](start.bat) / [`start.sh`](start.sh).
- **Updates:** when a new release is out, you'll see a notice and a dot in the footer. Open **What's new** and click **Update**. Your data and settings are kept, and database changes apply automatically.

---

## 🛠 For developers

Architecture, running from source, the GitHub Actions workflows, commands and the screenshot script are in **[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)**. To contribute, see [CONTRIBUTING.md](CONTRIBUTING.md).

AI coding agents: read [`AGENTS.md`](AGENTS.md) and [`memory/context.md`](memory/context.md) first.

---

## 📄 License

Open source under the [MIT License](LICENSE).
