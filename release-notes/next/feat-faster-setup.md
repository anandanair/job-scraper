---
lead: true
title: Set up in minutes, see jobs right away
summary: Setup is now four short steps, fills itself in from your resume, and finds your first matching jobs in a few minutes.
---

### What's New

<!-- icon: rocket -->
- Shorter setup — Four steps instead of six: database, AI, resume, and what to look for.
<!-- icon: file-text -->
- Resume first — Drop in your resume and see what we read from it: your latest role, jobs and skills. Fix the details now or later in Resume Studio.
<!-- icon: search -->
- Tell us what you want — Describe the job you're after in your own words. JobTrack suggests 5 job titles from that and your resume, and keeps it in mind when scoring jobs. Change it anytime in Settings → Job search.
<!-- icon: zap -->
- Your first jobs in minutes — "Find my first jobs" now does a quick first search on all your job sites at once, so your first matches are usually ready in a few minutes instead of half an hour. You see each site's progress, every job as it's found and scored, and how much time is left. The ready screen shows your 3 best matches, and the full search keeps going in the background.
<!-- icon: bell -->
- Leave it and come back — You don't have to watch the first search. The desktop app lets you know when your first matches are ready.
<!-- icon: list-checks -->
- Live activity — See what JobTrack is doing in the background, whenever it runs: which sites it's searching, which job it's scoring, which resume it's writing, and how long is left. Open it from the button at the top of any page while something is running.

### Improved

- Download without opening — The Jobs page and Applied now have a Download button for a tailored resume, so you don't have to open it first.
- Run history in plain words — Every run now says what it did, like "14 new jobs from 3 sites" or "3 tailored resumes ready". Open one to see each job it handled with its score, which sites it searched and anything worth a look. The raw log is still there under Technical details.
- Your resume, word for word — JobTrack now copies your resume exactly as written, custom sections included. The AI only works out which line is what, so long resumes read faster and nothing gets reworded.
- Your contact details stay private — Your email, phone number and links are never sent to the AI, not when reading your resume and not when scoring or tailoring.
- Safer re-uploads — Uploading a new resume now asks first before replacing one you've already edited.
- Up-to-date Supabase steps — The database step now matches Supabase's current token page, keeps the default expiry, and explains that the token is only used during setup and never saved.
- Easier AI keys — Each AI service now shows how to get a key in three short steps, and your key is tested as soon as you paste it.
- Fewer choices up front — Job types, job sites and the daily schedule start with sensible defaults. Change them under "More options" or in Settings.
- One job title is enough — You no longer need at least three job titles to finish setup.
- New dropdowns and checkboxes — Every dropdown and checkbox in the app now matches the rest of JobTrack, in light and dark mode.
- GitHub when you want it — Running JobTrack in the cloud with GitHub now opens as a guided window, from setup or from Settings → Schedule.

### Fixed

- Same file name everywhere — A tailored resume now downloads as Name_Company_Job_Title.pdf wherever you download it, not only from the home page.
- Runs no longer show as Stopped while they're still working — Searches started by setup, the daily schedule or the desktop app now show as running until they finish.
- Testing a free Gemini key works again — It no longer gives up with "This operation was aborted", and slow answers now show a clear message.
- Daily limits are now real daily limits — If you set 20 jobs and 4 resumes a day, JobTrack now scores 20 and tailors 4 every day, also when it runs on your computer once a day. Before, it only did a sixth of that.
- More honest AI usage estimate — It now counts a tailored resume as 3–4 AI requests and keeps room in a free plan for things you do yourself, like cover letters and answers.

### Before you update

- JobTrack adds one small column to your database on its next run. Nothing to do.
