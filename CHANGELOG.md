# Changelog

All notable changes to **JobTrack** are documented in this file.

## [4.0.0](https://github.com/anandanair/shortlisted/compare/v3.8.1...v4.0.0) (2026-12-26)


### ⚠ BREAKING CHANGES

* **search:** remove the old search, scoring and first search

### Added

* **demo:** show the job queue, Maybe, the status line and the daily report ([6669666](https://github.com/anandanair/shortlisted/commit/66696662beaed9114f0aafc3b31b5ae153c979bd))
* **github:** make one visit an hour with the same workflow files ([3cdb50c](https://github.com/anandanair/shortlisted/commit/3cdb50c7ab4cb4279d946f9331623e7513662d2b))
* **github:** shorter connect dialog, and say it runs every hour ([27e435d](https://github.com/anandanair/shortlisted/commit/27e435db65172d4eb03f95af6f1d1d6c35fa40f8))
* **jobs:** one Matches tab and a Maybe tab ([330fabb](https://github.com/anandanair/shortlisted/commit/330fabb5e63f0cb1a889a52d85df0f78658842c4))
* **jobs:** replace Ready to apply with Interested, so each job is in one tab ([0bced9b](https://github.com/anandanair/shortlisted/commit/0bced9b41b1bad74cf598e4ea83b98dbe49d36a2))
* **jobs:** research a company from the job page and drop dream mode ([029cca7](https://github.com/anandanair/shortlisted/commit/029cca70ad5c1dae31a1a8e53553bb2be4b95e80))
* **plan:** ask about unclear kinds of work and keep a list of work to avoid ([911b254](https://github.com/anandanair/shortlisted/commit/911b25484678cd1cfb0c4cca953956386f31eede))
* **plan:** demo plan, results by direction and a baseline comparison script ([184ccf5](https://github.com/anandanair/shortlisted/commit/184ccf5042c939d8206085c43f705afd4f0db624))
* **plan:** draft plans with AI, propose changes, undo and require a first review ([958026c](https://github.com/anandanair/shortlisted/commit/958026cc1203698a86dd2d5350a407215afe0c92))
* **plan:** move the search plan into Settings ([6dc1d69](https://github.com/anandanair/shortlisted/commit/6dc1d69e05b35d57b01f34a969861c7d9020e7fc))
* **plan:** plan in a conversation where answers can be changed ([6307b76](https://github.com/anandanair/shortlisted/commit/6307b76b1c8317e2e106751daf5161a3c655dba5))
* **plan:** plan screen, setup from your own words, and limits on job pages ([b63175b](https://github.com/anandanair/shortlisted/commit/b63175bdb6c3db19854d63ebfd6abdbf3442635b))
* **plan:** plan the search in an interview, and score what the user would like ([0c32542](https://github.com/anandanair/shortlisted/commit/0c325429d895a525a612aa1c5246c98d32c6f06f))
* **plan:** score every job on both parts, with checked limits ([a21c295](https://github.com/anandanair/shortlisted/commit/a21c295b740b2887e6f3477dc5bc5bf4442fc383))
* **plan:** search plan model, storage and conversion from settings ([ed7b9d2](https://github.com/anandanair/shortlisted/commit/ed7b9d2bd03ea7bcfdb8a918ec8c741da3979826))
* **plan:** search with the plan, rotate search words and pause until it's approved ([ef61acb](https://github.com/anandanair/shortlisted/commit/ef61acb7048843c9e244fd3ab41131c6e1bdaad0))
* **plan:** show a suggested plan as cards, chips and facts ([20a4339](https://github.com/anandanair/shortlisted/commit/20a4339d26b10d78e0f5c55fd5f05ceb4495e527))
* **plan:** take languages from the resume and ask for them with the basics ([a3b4c3a](https://github.com/anandanair/shortlisted/commit/a3b4c3a9ac3a9f5feaedbba8045cd3bac57f3558))
* **queue:** add the job queue and its functions ([4cbcd50](https://github.com/anandanair/shortlisted/commit/4cbcd50b413a87da014748bab0409c2a0f3bc898))
* **queue:** add the visit ([6e989aa](https://github.com/anandanair/shortlisted/commit/6e989aa3fcc9e47751bfcec7aad0b2bdd3ac4d47))
* **queue:** choose what to search and read next ([15f794f](https://github.com/anandanair/shortlisted/commit/15f794fcd8a64c9802ab5e85242f5859e2826b32))
* **queue:** find jobs through visits ([fa78422](https://github.com/anandanair/shortlisted/commit/fa7842284d7cd028c25d48a84f9e48de8e188536))
* **queue:** put good and maybe jobs into the app ([332c297](https://github.com/anandanair/shortlisted/commit/332c297964c2af1eaccd18353c9776d0d6ca7802))
* **queue:** put what each site finds in the queue ([d303b84](https://github.com/anandanair/shortlisted/commit/d303b849d9c487e19463557f926b165c36a53a18))
* **queue:** read a job and check it against the plan ([492b988](https://github.com/anandanair/shortlisted/commit/492b988bf9c63ac1dcd42af3f723baea6d24a855))
* **queue:** show what is waiting and a report for each day ([e2213c8](https://github.com/anandanair/shortlisted/commit/e2213c8c3bb6613f570acb12d8a6f9ad38390eb9))
* **resume:** upload a new resume from Resume Studio ([b3be01d](https://github.com/anandanair/shortlisted/commit/b3be01d0d652ddd6134dd351c258f6443908f14a))
* **resume:** upload a new resume from Resume Studio ([db17be3](https://github.com/anandanair/shortlisted/commit/db17be3bcd7e09707a5962e8d550a9663dae13d5))
* **scoring:** explain a job when it is opened ([dd1fe4f](https://github.com/anandanair/shortlisted/commit/dd1fe4f273708ce10937329b6da3a282eb4ed5c5))
* **scoring:** use the sorter for rescoring, importing and tailoring ([e1bec50](https://github.com/anandanair/shortlisted/commit/e1bec5026f342400b72c5c8d5aae7b3ca95c5ca5))
* **scoring:** work out the full score from the sorter's answers ([2e83867](https://github.com/anandanair/shortlisted/commit/2e838679f97c59969bd7482099089a5b8a3eb932))
* **settings:** daily goals and the fast sorter's key ([52877ee](https://github.com/anandanair/shortlisted/commit/52877ee4a85395ccfc19128fbf311fe89dc247bb))
* **setup:** connect Google first, then choose the main AI ([983dd57](https://github.com/anandanair/shortlisted/commit/983dd575b6ae75d1f939a90816924d1714dbd54d))
* **sorter:** add the fast sorter with a Google and a main AI version ([4e8170d](https://github.com/anandanair/shortlisted/commit/4e8170dc05d7d575982040cddf986a3ba56ff7f4))
* **sorter:** ask whether a job is in a place the person can work ([3e36fa1](https://github.com/anandanair/shortlisted/commit/3e36fa17f304be3eb42d9b5e49d6133f873d63a0))
* **sorter:** save and test the sorter key ([c30e901](https://github.com/anandanair/shortlisted/commit/c30e9010c9b5061fa5f67c01b7690f12b97955a2))
* **tailoring:** tailor when a job is marked as interested ([339f191](https://github.com/anandanair/shortlisted/commit/339f19166816534c8b9eb44b6041f928705e6c26))
* **theme:** save and sync appearance settings in the database ([e16aaa6](https://github.com/anandanair/shortlisted/commit/e16aaa6726052922441615f4e6e26c566274b354))


### Fixed

* **analytics:** count how each search did from the job queue ([dcce2b1](https://github.com/anandanair/shortlisted/commit/dcce2b155aa5dbebc66a6d0dd9f6e6d9961e288c))
* don't blame the PDF when the AI service fails, and retry 5xx errors ([470762f](https://github.com/anandanair/shortlisted/commit/470762fa28a35528d93b01975958593b8c2e367e))
* **jobs:** answer the thumbs up at once and show the resume being written ([57644e8](https://github.com/anandanair/shortlisted/commit/57644e88d61b4fbe7f7cc5c3fc89fba9ffe286f0))
* **jobs:** say what the thumbs up does now ([9b34a05](https://github.com/anandanair/shortlisted/commit/9b34a050572bd9a03abab17e0961078f966f49d8))
* **phone:** make pages work while developing and explain setup on a phone ([bbd932a](https://github.com/anandanair/shortlisted/commit/bbd932a904614ad4e282ed1c5efa027785493688))
* **plan:** keep edits and answers safe while the AI is working ([4854d2e](https://github.com/anandanair/shortlisted/commit/4854d2e2d511ee0ee77471eb4ad1b09c1c55495d))
* **queue:** don't say we waited when LinkedIn refuses "Add anyway" ([67f74f9](https://github.com/anandanair/shortlisted/commit/67f74f9d8e0b4a8b32279fb9e824b97ba3f6e965))
* **queue:** keep a company's openings in different places ([2337117](https://github.com/anandanair/shortlisted/commit/2337117cd144de7cb2dadf45d8ffd19767f33a06))
* **queue:** read promising titles in unclear places before weak ones ([643dd13](https://github.com/anandanair/shortlisted/commit/643dd135590599645c8b7f0469c40077011b5838))
* **queue:** show the time left, search less before reading and say why a visit stopped ([e2085a8](https://github.com/anandanair/shortlisted/commit/e2085a89182435e3913a338e2fe0eeaccee04057))
* **scraper:** read Greenhouse descriptions without HTML tags ([275cb3c](https://github.com/anandanair/shortlisted/commit/275cb3c94ad3f73a5696de67ad4654ea83b8688e))
* **settings:** keep goals apart and put the planning buttons at the bottom ([f71ff29](https://github.com/anandanair/shortlisted/commit/f71ff29b3a7fa1825b9e927ddaa6d45df34bb6e1))
* **sorter:** give the main AI enough room to answer about posts ([7c51846](https://github.com/anandanair/shortlisted/commit/7c518469edaa1acda2f353992f138b053451b382))
* stop the Edge runtime warning from the startup timing log ([6373935](https://github.com/anandanair/shortlisted/commit/63739358642d89d6db22745c34a2a3baaba2b8d3))


### Changed

* **search:** remove the old search, scoring and first search ([c40c7c9](https://github.com/anandanair/shortlisted/commit/c40c7c9e50368aa943bbdce1e62f5bca98119cd5))

## [3.8.1](https://github.com/anandanair/shortlisted/compare/v3.8.0...v3.8.1) (2026-12-23)


### Performance

* **startup:** keep background work out of the loading screen ([7002ae2](https://github.com/anandanair/shortlisted/commit/7002ae22702193b9b7c3ad1e6c320e0cda87632c))
* **startup:** keep background work out of the loading screen ([5e115e8](https://github.com/anandanair/shortlisted/commit/5e115e89dea1f4e9c0acf8338e1c6a459f03425a))
* **startup:** log how long each part of a start takes ([551dce9](https://github.com/anandanair/shortlisted/commit/551dce90b4e43e72c43075511a4f2bd07015a90c))

## [3.8.0](https://github.com/anandanair/shortlisted/compare/v3.7.0...v3.8.0) (2026-12-23)


### Added

* **phone:** tell us why you passed ([70a3dc7](https://github.com/anandanair/shortlisted/commit/70a3dc7c2b4aa6b4c12ca79bf277d3b35251e81e))


### Fixed

* **analytics:** copy search stats on a phone over Wi-Fi ([7af4f88](https://github.com/anandanair/shortlisted/commit/7af4f8875cd547f44d75e684edb6445ed80bad05))
* **jobs:** keep and undo work before the database update has run ([fd2b2b6](https://github.com/anandanair/shortlisted/commit/fd2b2b6953334d8e715b594ee72bcd16cf291a7d))
* **scoring:** count spot checks towards the daily limit ([73923f3](https://github.com/anandanair/shortlisted/commit/73923f3680310cc5460c417ec518c3ae2eeb7285))
* **system:** don't run outdated workers for searches started in the app ([775fff0](https://github.com/anandanair/shortlisted/commit/775fff0f0ef4cb34bef53d3ccb8bccf7d917e6ad))

## [3.7.0](https://github.com/anandanair/shortlisted/compare/v3.6.1...v3.7.0) (2026-12-23)


### Added

* **apply:** remember unfinished applications on this phone ([8be8165](https://github.com/anandanair/shortlisted/commit/8be816550ce0dc7d5298f704049ccf5ade5b926b))
* **phone:** bottom bar with Home, Jobs, Applied and More ([c51e7cb](https://github.com/anandanair/shortlisted/commit/c51e7cb798fb36629735310dd6f692f0ea682dcf))
* **phone:** job page built around deciding ([2de71ec](https://github.com/anandanair/shortlisted/commit/2de71ec0ea396d5a8f2fc928bae59e1fe39df781))
* **phone:** jobs list with search, filters and Add a job in sheets ([a7e5274](https://github.com/anandanair/shortlisted/commit/a7e5274aa7130ef717b3e7989f9433c156de1595))
* **phone:** keep your place in the jobs list ([313066b](https://github.com/anandanair/shortlisted/commit/313066b238a7d9a17ef97d6ae2cebd6c3cc21e76))
* **phone:** know when the app is open on a paired phone ([f281901](https://github.com/anandanair/shortlisted/commit/f28190140859b172e40383f1ea6ba3ebef577033))
* **phone:** offer a job search on Home at all times ([e6adc38](https://github.com/anandanair/shortlisted/commit/e6adc38f8ff1674191e47707acc2a0a8631c2c01))
* **phone:** one screen to apply for a job ([2b432ff](https://github.com/anandanair/shortlisted/commit/2b432ffb7d9e6b30ab10f8409babddb73b42405b))
* **phone:** page fits the visible screen ([6b69256](https://github.com/anandanair/shortlisted/commit/6b692568e505cba736dbfa301484d6b4d41d5c68))
* **phone:** sort new jobs one card at a time ([ffe0e44](https://github.com/anandanair/shortlisted/commit/ffe0e443c83dd0781d86fdfd19273bbd28b4b518))
* **phone:** start and stop a job search from your phone ([fa46150](https://github.com/anandanair/shortlisted/commit/fa46150962c85a89fe44a4aa2104f1e5d9854a87))
* **phone:** Today list on Home ([3b919ee](https://github.com/anandanair/shortlisted/commit/3b919eec0c8708df759aac116cd162e5cc73e9e5))
* **resume:** download your base resume as a PDF ([568f482](https://github.com/anandanair/shortlisted/commit/568f4822fc1840c42297bcce4a35abdf091a0a6c))
* use Shortlisted from your phone ([5b8cd8a](https://github.com/anandanair/shortlisted/commit/5b8cd8a9b0be4b78957140bf6db23925b455de2e))
* use Shortlisted from your phone ([ef6ffab](https://github.com/anandanair/shortlisted/commit/ef6ffab874265cfc261c8f0f857ed66bd13b49f6))


### Fixed

* **jobs:** full job page refresh called itself forever ([17be6c8](https://github.com/anandanair/shortlisted/commit/17be6c8ec61f576944db9a3e6912f23a78bd7802))

## [3.6.1](https://github.com/anandanair/shortlisted/compare/v3.6.0...v3.6.1) (2026-12-21)


### Fixed

* **release:** build only the job's chip in each Mac release job ([22b6202](https://github.com/anandanair/shortlisted/commit/22b6202699d3176f8949bd7343d8fbb34d7c83fa))
* **release:** build only the job's chip in each Mac release job ([660a056](https://github.com/anandanair/shortlisted/commit/660a0561d59e80404d1f60f682b831801e46e8a0))
* **release:** keep releases as drafts until every file is uploaded ([20282a3](https://github.com/anandanair/shortlisted/commit/20282a3c5c35710b2ebb43439a06a65790749464))

## [3.6.0](https://github.com/anandanair/shortlisted/compare/v3.5.0...v3.6.0) (2026-12-21)


### Added

* **desktop:** show a loading screen as soon as the app opens ([f60fd58](https://github.com/anandanair/shortlisted/commit/f60fd58d9a7da67ac55bf17e1c195180f06503fc))
* **linkedin:** request classifier, run circuit breaker and persisted cooldowns ([a9cdea1](https://github.com/anandanair/shortlisted/commit/a9cdea1fc152f2cf6b8e7cd138dcef7e9a178b2d))


### Fixed

* **job-manager:** light LinkedIn liveness check with breaker; skip non-LinkedIn IDs ([44b2d55](https://github.com/anandanair/shortlisted/commit/44b2d55233d53a7a13b6b40a9edf8cc6c6271950))
* **linkedin:** stop at the first block and pause across runs ([ba34791](https://github.com/anandanair/shortlisted/commit/ba347919d8510f19987c7383e37e1ef6efc3a07f))
* **linkedin:** wait out throttles and retry the same request instead of stopping ([dbed7b9](https://github.com/anandanair/shortlisted/commit/dbed7b94857fbf9dc4f9ed269da8ef7c6fb4db52))
* **release:** add a download guide to release pages and clearer Mac installer names ([c678161](https://github.com/anandanair/shortlisted/commit/c6781613d4d3a7a8dca7323fce6373febc454827))
* **release:** add a download guide to release pages and clearer Mac installer names ([c4ec254](https://github.com/anandanair/shortlisted/commit/c4ec254832bba29481942fb6a9bbf66312167b36))

## [3.5.0](https://github.com/anandanair/shortlisted/compare/v3.4.0...v3.5.0) (2026-12-21)


### Added

* **demo:** borrow real AI settings in memory and guard real-setup actions ([f773b1f](https://github.com/anandanair/shortlisted/commit/f773b1f8b47ce5115507399264f8c0200c90a02a))
* **demo:** demo banner, Settings tab, setup entry and locked real-setup controls ([69ae0c7](https://github.com/anandanair/shortlisted/commit/69ae0c7126c1af8bf559f31d66675ec8152781f5))
* **demo:** per-profile local database and per-request demo routing ([889a81a](https://github.com/anandanair/shortlisted/commit/889a81a45d1e3a8e706ae6d7f48d53ac84332882))
* **demo:** sample-data fixture, seeding, demo service and /api/demo ([e9ac6dd](https://github.com/anandanair/shortlisted/commit/e9ac6ddb82e2d0295bcd11d4f23cefd78628e41a))
* **docs:** scripted README screenshots, GIF and social preview from demo mode ([ce808a4](https://github.com/anandanair/shortlisted/commit/ce808a44700012e16c58fd113d3a1bd8c9c6403a))

## [3.4.0](https://github.com/anandanair/shortlisted/compare/v3.3.1...v3.4.0) (2026-12-21)


### Added

* add Shortlisted names with migration of JobTrack-era installs ([774fcce](https://github.com/anandanair/shortlisted/commit/774fccee9ece173bad87dc4ad316165b07f1308a))
* rename JobTrack to Shortlisted across the app ([f4af910](https://github.com/anandanair/shortlisted/commit/f4af910ef020414e25bc4dc7a41c141d4726f525))


### Fixed

* make the move from JobTrack seamless for every install type ([08c64f0](https://github.com/anandanair/shortlisted/commit/08c64f062fef893052dfc990b105daae5fb77062))

## [3.3.1](https://github.com/anandanair/job-scraper/compare/v3.3.0...v3.3.1) (2026-12-21)


### Fixed

* **test:** type the cloud gate test env without a ProcessEnv cast ([1935014](https://github.com/anandanair/job-scraper/commit/19350144935933cfe674993d4f2b74d588ca5ad3))
* **test:** type the cloud gate test env without a ProcessEnv cast ([3f49962](https://github.com/anandanair/job-scraper/commit/3f4996248b24d112a84584e74e13a23c786b7243))

## [3.3.0](https://github.com/anandanair/job-scraper/compare/v3.2.0...v3.3.0) (2026-12-21)


### Added

* **db:** copy engine for moving data between Supabase and local ([c3f2749](https://github.com/anandanair/job-scraper/commit/c3f27499fd413c272cfab8b650e70c86be82a24f))
* **db:** live updates in local mode from a polled change log ([3d2b5ba](https://github.com/anandanair/job-scraper/commit/3d2b5bad33d18768fdd2b9df8deabd7b36a3544a))
* **db:** local PGlite database host and supabase-js translator ([0e6f674](https://github.com/anandanair/job-scraper/commit/0e6f674668ab2ec0e4a07e59fb749df8e4e0a913))
* **db:** move job, routes and run pause for moving data between databases ([35f384e](https://github.com/anandanair/job-scraper/commit/35f384e107b64321ed62de6a0f1e3f2926211663))
* **db:** Settings → Data move dialog with a shared Supabase connect panel ([9ea2b65](https://github.com/anandanair/job-scraper/commit/9ea2b65ba5a0d438b812ea8368fe08803c174748))
* **db:** setup step 1 choice, Settings → Data backups, GitHub locked in local mode ([1eba9e7](https://github.com/anandanair/job-scraper/commit/1eba9e77cb19a5d59364dd4e7dc34df66d59954a))
* **db:** stop cloud runs after data moves to this computer ([f375d58](https://github.com/anandanair/job-scraper/commit/f375d5857a913775038dfb658f942b799b559e09))
* **db:** wire local database mode through the app, workers and packaging ([488ada5](https://github.com/anandanair/job-scraper/commit/488ada5a3f84ded35947088268ee0247fee20fdd))


### Fixed

* **db:** move skips columns the destination lacks; lock the dialog as soon as Move is clicked ([401c433](https://github.com/anandanair/job-scraper/commit/401c433f11f76c5b104aa0e1c4a57efe8150a4a8))
* **llm:** match Gemini thinking levels to Google's docs ([67d33e7](https://github.com/anandanair/job-scraper/commit/67d33e72854edc80551856b235d24b7f5c3f0b30))

## [3.2.0](https://github.com/anandanair/job-scraper/compare/v3.1.0...v3.2.0) (2026-12-18)


### Added

* **activity:** live activity panel for all background work; workers report live progress; hide refresh toast on setup ([0fc0666](https://github.com/anandanair/job-scraper/commit/0fc06666229530fb5324eb4cc583e8d97e8b0a2b))
* **home:** follow the first run with a banner and remind to check the resume ([cbe0a4d](https://github.com/anandanair/job-scraper/commit/cbe0a4d2d6726c37b27f321cd2c08736f60b377b))
* **privacy:** keep email, phone and links out of AI prompts ([b7d225f](https://github.com/anandanair/job-scraper/commit/b7d225f33e55c904c8aecc2799be8c1d8d0e6c1f))
* **resume-reader:** AI labels line numbers, code builds the resume from exact text ([3e42728](https://github.com/anandanair/job-scraper/commit/3e42728a2c1dedda9cff460babe5df7c5f1be674))
* **resume-reader:** line-accurate PDF text and local contact masking ([81fbd03](https://github.com/anandanair/job-scraper/commit/81fbd03edd445b0033fa2bd19ac33490ff97c68f))
* **resumes:** one download name for tailored resumes everywhere; Download button on Jobs and Applied ([ce305ef](https://github.com/anandanair/job-scraper/commit/ce305efdc59449ac987b78d9d06c6a3751365ba8))
* **runs:** friendly run history rows open run reports; old log dialog replaced ([8f3d354](https://github.com/anandanair/job-scraper/commit/8f3d354fbaf1c2c3ae2ca50d0a7f86046f13f7c5))
* **runs:** plain-language run report model shared by run history and live activity ([f61f9db](https://github.com/anandanair/job-scraper/commit/f61f9db21f4243c66ec8efcf2a7afee4373b5d36))
* **runs:** run report panel, shared run UI parts, raw log as a component; live activity uses them ([c232ff7](https://github.com/anandanair/job-scraper/commit/c232ff7c8141f78ed9d9c3b702188a3dfe35529b))
* **runs:** runs keep every job they handled (up to 100) and count rate limits per site ([d22f5cf](https://github.com/anandanair/job-scraper/commit/d22f5cf60fad2c890deefb09265fed4003b4191a))
* **settings:** guided GitHub setup dialog from the schedule card ([a149850](https://github.com/anandanair/job-scraper/commit/a149850b1edd952c114deb7a1ae00224adb196b8))
* **setup:** 'What are you looking for?' drives 5 title suggestions and scoring ([d6f4ca4](https://github.com/anandanair/job-scraper/commit/d6f4ca4c84c59526811f1947aa75c9e5a261114f))
* **setup:** 4-step setup rules, map legacy steps, allow 1-5 job titles ([ea496c0](https://github.com/anandanair/job-scraper/commit/ea496c054ab56eaf730a02ede4db864e8f8d999c))
* **setup:** better job-title suggestions ([ea3a27c](https://github.com/anandanair/job-scraper/commit/ea3a27caddc7f0599bdcf40110e84f638d14f447))
* **setup:** calmer AI service and model picker, 20 jobs / 4 resumes a day by default ([a1dbd6c](https://github.com/anandanair/job-scraper/commit/a1dbd6c33e946767daf9c1c6f8d3f643efa7741c))
* **setup:** first-run status follows the quick batch: sites, time left, live jobs, top matches ([0033058](https://github.com/anandanair/job-scraper/commit/0033058e7ea11b4d453f09064d653f105eceb4d8))
* **setup:** live first-jobs screen with site progress, job feed, time left, top matches; desktop notification ([cf03ab5](https://github.com/anandanair/job-scraper/commit/cf03ab5a9c83ac3bb2851017027222b8271e8739))
* **setup:** modern split layout with fixed header and footer per step ([e150671](https://github.com/anandanair/job-scraper/commit/e150671f1574ed125399ce31054b0ec84f95587c))
* **setup:** prefilled 'what we'll look for' step and live first-run screen ([3138a49](https://github.com/anandanair/job-scraper/commit/3138a499d49506c952e3a003599012a6c4f7090d))
* **setup:** quick first-batch worker scrapes all sites at once, scores as jobs arrive, writes live progress ([c2d7244](https://github.com/anandanair/job-scraper/commit/c2d7244238b4e7781de7b8d554fa617d463106e3))
* **setup:** redesigned first-jobs progress screen: status hero, stat tiles, site cards, animated job feed ([e2b832f](https://github.com/anandanair/job-scraper/commit/e2b832f8dd811a53e90ed1e3e75a320ab3208385))
* **setup:** replace-resume confirmation, unplaced-lines note, docs for the new resume reader ([4a393db](https://github.com/anandanair/job-scraper/commit/4a393db11a5c1c2ebb6670779460dd39623d808b))
* **setup:** resume step with summary card and resume-based search suggestions ([990a2e6](https://github.com/anandanair/job-scraper/commit/990a2e674976b204c7263af1ffb7f41a0b168550))
* **setup:** show everything read from the resume as a section outline ([3c79c10](https://github.com/anandanair/job-scraper/commit/3c79c10cdc42e9f3012a4697cb55f0eccb093a49))
* **setup:** step-by-step key help and auto-test when a key is pasted ([7426762](https://github.com/anandanair/job-scraper/commit/74267628afbec044b18281ca23230dac98571bb9))
* **ui:** replace every native select with a styled AppSelect dropdown ([aa754c1](https://github.com/anandanair/job-scraper/commit/aa754c1a9e2c4866479aa633f57e6971b4e5c3fd))
* **ui:** themed Checkbox replaces every native checkbox; docs for search intent ([f0b197d](https://github.com/anandanair/job-scraper/commit/f0b197d6684a5969bf8896232f19612cd8d47747))


### Fixed

* **activity:** honest time left: count LinkedIn cooldowns and failed job pages; say 'taking a bit longer' when past the estimate ([f99de34](https://github.com/anandanair/job-scraper/commit/f99de3489a5d39ade26ccb1cadcd7f03c200d325))
* **activity:** time left counts sites that haven't started yet; MyCareersFuture timing includes its AI sorting ([d412cb2](https://github.com/anandanair/job-scraper/commit/d412cb23bab08d9daa17595716962daef1c0bdb6))
* **activity:** wider floating side panel with themed border; one running indicator (navbar pill with time left) ([02db4ee](https://github.com/anandanair/job-scraper/commit/02db4ee33bfac3796ae2959b4ef0ef72fb98a402))
* **jobs:** Open and Download as one compact split button in the apply steps ([41a2503](https://github.com/anandanair/job-scraper/commit/41a250310782a3857cb09aa72a8177d3648aa991))
* **limits:** daily scoring/tailoring limits are daily totals wherever JobTrack runs ([b291337](https://github.com/anandanair/job-scraper/commit/b291337a15fcf3d5d50fd3b84844574078365b21))
* **llm:** key test no longer times out on Gemini 3 free plans ([6b33157](https://github.com/anandanair/job-scraper/commit/6b331577482c81684f0adb606a51fb7c8cd58839))
* **navbar:** compact live activity button; nav labels never wrap ([94d4398](https://github.com/anandanair/job-scraper/commit/94d439836302945b029cc6168bfe148000606de4))
* **runs:** heartbeat decides when a run is dead; running runs no longer shown as Stopped ([c494016](https://github.com/anandanair/job-scraper/commit/c494016dea36944172d271b45e55c1df23ff7581))
* **setup:** cleaner create-database button and working Supabase new-project link ([0b4e076](https://github.com/anandanair/job-scraper/commit/0b4e0764412080b2f93b82e604f821fb581db841))
* **setup:** match Supabase's current token page and explain the token isn't saved ([793186b](https://github.com/anandanair/job-scraper/commit/793186bb2f614ef20f3fe5c87bea0dbd5d679ded))
* **setup:** transparent logo, aligned stepper lines, new-project link per organization ([66377c6](https://github.com/anandanair/job-scraper/commit/66377c67a49e28a3c98191444aa64773f51ee581))
* **ui:** transparent logo in the footer too ([dcb0718](https://github.com/anandanair/job-scraper/commit/dcb071816a88f1f38b8ffb6f08d84ed26a1b6ad1))

## [3.1.0](https://github.com/anandanair/job-scraper/compare/v3.0.1...v3.1.0) (2026-12-17)


### Added

* **apply-kit:** answer library with suggestions, reuse in prompts and Settings access ([ccf7941](https://github.com/anandanair/job-scraper/commit/ccf7941a279ddaa231d5176358196b69abb0d4b9))
* **apply-kit:** human-sounding screening answers with notes, limits and revisions ([d8e180a](https://github.com/anandanair/job-scraper/commit/d8e180a7ebda8e058e435f8641a103d3fe731ee7))
* **apply-kit:** saved per-job question cards with your take, limits and quick edits ([caa5fe2](https://github.com/anandanair/job-scraper/commit/caa5fe2b2706c8ad280844208eb59c5bd7d9b83c))


### Fixed

* **llm:** reserve thinking headroom on top of answer token budgets ([782aa0d](https://github.com/anandanair/job-scraper/commit/782aa0dd41a1dcf380be69504769f618639bdb90))

## [3.0.1](https://github.com/anandanair/job-scraper/compare/v3.0.0...v3.0.1) (2026-12-17)


### Fixed

* **release:** repair portable, Windows installer, and Mac desktop builds ([fa23211](https://github.com/anandanair/job-scraper/commit/fa23211da72848772b1de7bc821a269818087ca1))
* **release:** repair portable, Windows installer, and Mac desktop builds ([0420414](https://github.com/anandanair/job-scraper/commit/042041415e7cbec5458dc7894c1bb091753df7ec))

## [3.0.0](https://github.com/anandanair/job-scraper/compare/v2.3.1...v3.0.0) (2026-12-17)


### Added

* add zero-node portable ZIP and Electron desktop app packaging ([5f33633](https://github.com/anandanair/job-scraper/commit/5f33633ad7cfe823e65480c3ac795f2a5ba6caf0))
* **analytics:** redesign Analytics as a habit-first progress page ([9845e5c](https://github.com/anandanair/job-scraper/commit/9845e5cb1372ee14f8fe1c3ded885c24d9f7e41b))
* **analytics:** simplify analytics header and add plain UI copy rule ([7e7312c](https://github.com/anandanair/job-scraper/commit/7e7312c3c3d603b149a8ba564e768e28769ff747))
* **applied:** calm Applied page with status pills, one-list rows and pill toolbar ([6159397](https://github.com/anandanair/job-scraper/commit/615939709d5ffb8624e5ecf26f25dc4100c07e39))
* **applied:** keep header and filters fixed, scroll only the applications list ([dbe631e](https://github.com/anandanair/job-scraper/commit/dbe631e987ab6cd534e1bedbfc286c2e93bab88d))
* **brand:** add new JobTrack logo and app icons ([10515a5](https://github.com/anandanair/job-scraper/commit/10515a5b4a3dcc9030d5f641ab411ee62f8b9f91))
* **cover-letter:** replace the cover letter page with a side panel ([2639268](https://github.com/anandanair/job-scraper/commit/263926847c1c7553eafbbf01bf9d80be466791f7))
* **home:** add Daily Apply Sprint, Quick Triage, and Gamification Engine ([52515db](https://github.com/anandanair/job-scraper/commit/52515db8aa050d1a24875e89e205294ab0764179))
* **home:** calmer one-row header with today slots, goal editor, streak details and up-next chips ([05dce2c](https://github.com/anandanair/job-scraper/commit/05dce2cb876698916c90cc9de280025ea45ce99a))
* **home:** drop the 'need you' pill; the navbar Applied badge covers it ([153ded4](https://github.com/anandanair/job-scraper/commit/153ded44ab88c4f65a248218e74a81c4fb8742d7))
* **home:** neutral job card with pinned 3-step action bar and tabbed Apply Kit (phone bottom sheet) ([0ce9d8d](https://github.com/anandanair/job-scraper/commit/0ce9d8d8690845dc77c3be6ff54961b7d8fd58c4))
* **home:** short goal-reached celebration, calm win screen, restyled notices and empty state ([6d45591](https://github.com/anandanair/job-scraper/commit/6d455913dae688de9b46ea04d4ea3ea79473faa2))
* **home:** triage view matches sprint with pinned action bar and one calm side panel ([c5c25f5](https://github.com/anandanair/job-scraper/commit/c5c25f57a5675655169e3611e8ff540bfbce1075))
* **install:** use the JobTrack logo as the desktop shortcut icon ([288a46a](https://github.com/anandanair/job-scraper/commit/288a46aba382b65c28b70b341ac8138bbfc4f7d5))
* **job-details:** redesign the job details page around applying ([c1f67be](https://github.com/anandanair/job-scraper/commit/c1f67beed5e7c7e0d095fd27078b42e01cb2de24))
* **jobs:** redesign the Jobs page around applying ([fa87f8f](https://github.com/anandanair/job-scraper/commit/fa87f8fb64ea77c3c5402dbdec42182af8712867))
* **resume-studio:** redesign Resume Studio to match the navbar ([130e1c2](https://github.com/anandanair/job-scraper/commit/130e1c282fe041d40e3f799182ed2c009e735cc0))
* **settings:** modernize settings layout with fixed sidebar and scoped scroll ([6fff5d5](https://github.com/anandanair/job-scraper/commit/6fff5d5840633cb38f1ef9199280f20c97220313))
* **setup:** calmer, plain-language setup wizard with a minimal navbar ([f7b1828](https://github.com/anandanair/job-scraper/commit/f7b1828986415a7f02fbd5424a2973c54b133600))
* **tailored-resume:** redesign the tailored resume editor ([c0a889c](https://github.com/anandanair/job-scraper/commit/c0a889c2dca7ac3f3a85612d05f40f1fc75290b2))
* **theme:** add selectable color themes, softer dark mode and one-click theme toggle ([507c7b9](https://github.com/anandanair/job-scraper/commit/507c7b9cd0d26f24ca246ba2d3a6c803e6baf36b))
* **theme:** add semantic theme tokens, next-themes provider, and themed UI primitives ([73d4a6c](https://github.com/anandanair/job-scraper/commit/73d4a6cc630c80f78beee8e6fb0eb59dc2c7c2bd))
* **theme:** add theme switcher in navbar and Settings, theme the app shell ([b17838c](https://github.com/anandanair/job-scraper/commit/b17838c1fc827672149e74e4f85f936477f30510))
* **theme:** theme Analytics dashboard and charts ([22d00bd](https://github.com/anandanair/job-scraper/commit/22d00bd34ee61934a6c95f508c3942f65294abe3))
* **theme:** theme Home (sprint, triage, momentum bar, apply kit) ([0630f2a](https://github.com/anandanair/job-scraper/commit/0630f2a61ae52ca3a25b33ff63fce193034a0dcc))
* **theme:** theme Jobs area (lists, details, applied tracker, modals, studios) ([bb82e46](https://github.com/anandanair/job-scraper/commit/bb82e46890c93ca81e2832eb2493b3a990af111f))
* **theme:** theme Profile, Resume Studio and resume editors ([7ffbacb](https://github.com/anandanair/job-scraper/commit/7ffbacbf73250342fcb68b9a3be15b8ff0e3ed39))
* **theme:** theme Settings and Setup wizard ([fd6d6ce](https://github.com/anandanair/job-scraper/commit/fd6d6ce2d37b6609ee847bb2ba5eca053e5bbdf6))
* **tracking:** application journey model — stages, steps, waiting rules, steps API and DB migration ([eecff72](https://github.com/anandanair/job-scraper/commit/eecff7210a83406c245be23141ad02139edc8e4d))
* **tracking:** Applied split view with journey panel, smart next action, steps, follow-ups and closing ([04282b9](https://github.com/anandanair/job-scraper/commit/04282b9dedbdf05eb9745fd4c7403879049684dc))
* **tracking:** count closed applications in Analytics and daily totals; drop unused applied queries ([c50034d](https://github.com/anandanair/job-scraper/commit/c50034dc86d75ca278433c8fa5dae63fc5921f91))
* **tracking:** needs-action badge on the Applied nav tab and a 'need you' line on Home ([093c5b1](https://github.com/anandanair/job-scraper/commit/093c5b11f86280a1d30f899ef90d6c0ec0c390fc))
* **ui:** plain wording and pill tabs in company, outreach and interview dialogs ([5f20e72](https://github.com/anandanair/job-scraper/commit/5f20e724475e8cd2bac71d1d7d514ca827acc256))
* **ui:** redesign footer to match navbar with daily goal nudge ([314efb0](https://github.com/anandanair/job-scraper/commit/314efb05b403eb37070294dfb4f5f81054066e10))
* **ui:** redesign navbar with sliding pill nav and daily goal/streak widget ([482f73d](https://github.com/anandanair/job-scraper/commit/482f73d98755db16c95a7e5881d350e04e623946))
* **ui:** styled not found and error pages; plain Add a job dialog ([dad278b](https://github.com/anandanair/job-scraper/commit/dad278bfd7ed7d460a517f0213801a9a2ec87d9f))
* **ui:** unify all dialogs with themed AppDialog and ConfirmDialog system ([9a9f334](https://github.com/anandanair/job-scraper/commit/9a9f334f1a2e71f800bb9fcb449e4fd2712402ba))
* **ui:** unify all user feedback on Sonner toasts ([27ebd3e](https://github.com/anandanair/job-scraper/commit/27ebd3e31210eb7b67ae5f2b62e26d5b48e899f9))
* **updates:** quiet update notices, update panel and per-branch release notes ([6234020](https://github.com/anandanair/job-scraper/commit/623402080ffc4eff6946da101d4f390a7f158229))
* **updates:** step-by-step update progress with automatic rollback ([a928491](https://github.com/anandanair/job-scraper/commit/a928491ff4a8aff27465be1fadee549d5b2b93d8))
* **updates:** What's New page and user-facing release notes ([550bae9](https://github.com/anandanair/job-scraper/commit/550bae90db4b2477c5b1cda65c6e1c1192285c6c))


### Fixed

* **build:** production build no longer runs out of memory ([c5ae125](https://github.com/anandanair/job-scraper/commit/c5ae12562d8ca57abf94c6880d52fb324826691d))
* **install:** place the desktop shortcut on the real (OneDrive-aware) Desktop in install.bat ([2093076](https://github.com/anandanair/job-scraper/commit/2093076f3169dd9277153458d2737bf9469bbbf5))
* **jobs:** filter menu chips and no hidden 50% score filter when applying filters ([aade82c](https://github.com/anandanair/job-scraper/commit/aade82c74b9722be2cb0020f7e49c343bb5626c8))
* load the saved PDF view client-only so server rendering no longer ([c0a889c](https://github.com/anandanair/job-scraper/commit/c0a889c2dca7ac3f3a85612d05f40f1fc75290b2))
* pre-merge audit fixes for v3 ([d5691f2](https://github.com/anandanair/job-scraper/commit/d5691f2217242c248b94709772216e46d0761a16))
* **release:** ship as v3.0.0 with matching desktop version and Mac updater metadata ([f526c6d](https://github.com/anandanair/job-scraper/commit/f526c6dca4bea1701e144ba3a921b61787a4b310))
* **ui:** eliminate dialog open/close screen flicker ([093648f](https://github.com/anandanair/job-scraper/commit/093648f2b80d50bc16ff30854d1ff04a320b4b21))

## [2.3.1](https://github.com/anandanair/job-scraper/compare/v2.3.0...v2.3.1) (2026-12-16)


### Fixed

* **models:** retire old DeepSeek V4.1 Flash and route it to 1214 ([a03e8d6](https://github.com/anandanair/job-scraper/commit/a03e8d6ea9d26d2dfe1852994e504d08ccf36876))
* **models:** retire old DeepSeek V4.1 Flash and route it to 1214 ([31eec77](https://github.com/anandanair/job-scraper/commit/31eec77a78d462d28766d4fda285be193f63ee91))

## [2.3.0](https://github.com/anandanair/job-scraper/compare/v2.2.0...v2.3.0) (2026-12-15)


### Added

* **models:** refresh model catalog for December 2026 ([eedab26](https://github.com/anandanair/job-scraper/commit/eedab26cefed156c70fb21e84fb5b37786ea09dc))


### Fixed

* **llm:** don't send disabled thinking to always-on Claude models ([72b7649](https://github.com/anandanair/job-scraper/commit/72b76495f94244d4e316147c18cc246e2b87d97a))

## [2.2.0] — 2026-12-12

### Security

- **Local-only by default**: JobTrack now listens on `127.0.0.1` only and rejects requests from other websites (CSRF) and unknown hostnames (DNS rebinding). To reach it from another device, start it with `-H 0.0.0.0` and set `JOBTRACK_ALLOWED_HOSTS=<hostname>`.
- **Secrets stay on the server**: your AI API key and Supabase service-role key are no longer sent to the browser. Settings shows a masked hint (`••••abcd`); leave the field blank to keep the saved key. Changing the AI provider or endpoint without entering a new key now clears the saved key.
- **Database access locked down**: the browser key can now only read `jobs` and `automation_runs` (for live updates); all writes go through the server.
- **Safer job import**: imported URLs can no longer reach private or internal network addresses.

### Fixed

- **Tailored resume scores**: automated tailoring re-scored resumes against a blank job description. Scores are now computed against the real job, follow the scoring rubric in code, and a genuine Dream score of 0 is kept.
- **Top Matches**: the Dream score and company intel no longer disappear after generating a tailored resume.
- **Schedule drift**: a manual scrape no longer pushes the daily scheduled run to just after midnight.
- **Location matching**: places such as "Austin", "Berlin" or "San Francisco, CA" are no longer mapped to India or Canada.
- **Title relevance**: searches like "AI Engineer" no longer approve unrelated titles such as "Maintenance Engineer".
- **Scoring queue**: jobs that repeatedly fail AI scoring no longer block newer jobs.
- **Updater**: in-app updates now work from install folders containing spaces (Windows) and no longer remove packages needed to rebuild.

### Upgrade notes

- If the server log shows `[JobTrack] SECURITY: NEXT_PUBLIC_SUPABASE_ANON_KEY equals the service-role key`, replace it with your project's anon/publishable key in `web/.env.local`, rotate the service-role key in Supabase, and restart.

### Database Migrations

- `20261212_01_lockdown_anon_access`: read-only browser access to `jobs` / `automation_runs`; no browser writes.
- `20261212_02_job_score_attempts`: adds `jobs.score_attempts` and `jobs.last_score_error`.

## [2.1.2] — 2026-12-07

### Fixed

- **Windows Installer Launch Failure (`Missing script: "added"`)**: Fixed `scripts/launch-helper.mjs` inheriting `npm` stdout during `--ensure-build`, which polluted the captured run mode (`start` / `dev`) in `install.ps1`, `install.sh`, `start.sh`, and `install.bat`. Child `npm` output now streams to `stderr`, and all launchers validate the resolved script before starting Next.js.
- **Native `impit` Binding Build & Runtime Resilience**: Replaced eager top-level `impit` imports and instantiations with a lazy loader (`web/src/lib/impit-client.ts`) that falls back cleanly to standard Node `fetch()` if native `.node` bindings cannot load (e.g., blocked by Windows Security or missing Visual C++ Redistributable), preventing `next build` crashes on `/api/companies/[company]/intel` and keeping all API routes and workers operational.
- **Git-less & Downloads Install Hardening**: Added best-effort `Unblock-File` for ZIP/Downloads installs on Windows (`install.ps1`, `install.bat`) and safe path quoting in `install.ps1`'s browser opener.

## [2.1.1] — 2026-12-06

### Highlights

- **In-App Updates & What's New Modal**: Added a non-blocking update banner and release notes modal with 1-click **Update Now & Restart** (supporting both Git clones and ZIP installs via `scripts/updater.mjs`).
- **Local Background Scheduling (Default)**: Added a hidden hourly OS scheduled pipeline (`run-scheduled-pipeline.ts` + Windows Task Scheduler / macOS LaunchAgent / Linux cron) as the new Step 6 default—no GitHub account required—while keeping GitHub Actions optional with 1-click **Sync Fork**.
- **Faster Local Startup & Cross-OS Shortcuts**: Launchers (`start.bat`, `start.sh`) now pre-build and run `next start`, reuse port `3000`, poll `/api/system/health` before opening the browser, and create Desktop/App shortcuts on macOS & Linux as well as Windows.
- **Realtime Execution Logs & SSE Terminal**: Replaced log polling in `ExecutionLogsTab` and `ExecutionLogModal` with Supabase Realtime (`automation_runs`) + live SSE stdout streaming (`/api/system/trigger-workflow?stream=true`).

### Fixed

- Fixed ZIP installs skipping updates on launch and prevented GitHub Actions workflow edits from silently breaking fork sync diagnostics.

### Database Migrations

- `20261206_03_automation_mode_and_fork_metadata`: Added `automation_mode`, `github_repo_owner`, and `github_repo_name` to `app_settings`.
- `20261206_04_realtime_automation_runs`: Added read-only RLS and `supabase_realtime` publication for `automation_runs`.

## [2.1.0] — 2026-12-06

### Highlights

- **Dynamic Custom Resume Sections**: Create custom sections (`Structured Entries`, `Tag List`, or `Freeform Text`) from blank or 7 templates (_Publications_, _Awards & Honors_, _Volunteering & Leadership_, _Patents_, _Talks & Conferences_, _Open Source_, _Security Clearances & Licenses_), switch custom section layouts non-destructively, toggle **Always Include in Tailored Resumes**, rename sections inline, reorder body sections in Content (`Design & Style` stays purely visual), and remove/restore optional sections while Core sections stay locked.
- **Customizable Online Profiles & Links**: Upgraded static links to an ordered customizable list with presets (_LinkedIn_, _GitHub_, _Portfolio_, _Google Scholar_, _Kaggle_, _Dribbble_, _Medium_, _X / Twitter_, _Hugging Face_, custom labels), reorder/delete controls, and clickable hyperlinks across all 3 ATS PDF header styles (`stacked_left`, `stacked_center`, `split_twocol`) and Cover Letters.
- **High-Precision AI Tailoring & Studio Freedom**:
  - Added **Default AI Tailoring Preferences** (`1-Page`, `2-Page`, `Auto`; tone presets; custom AI guidance) via a dedicated **`AI Defaults`** dialog in **Master Resume Studio** and per-job overrides via in-place **`Regenerate AI`**.
  - Added dynamic per-role bullet budgeting (`target_bullets`: 1–5) in 3-stage tailoring and a **`Job Fit & Master`** tab (with live-draft **Rescore Draft**, keyword coverage, Stage 1 curation rationale, **Pull from Master**, and **Reset to Master**).
  - Added **Inline AI Micro-Rewrites** (`/api/jobs/[job_id]/tailor-assist`) with 1-click _Shorten_, _Quantify Impact_, _Align Keywords_, and _Custom_ polish across Summary, Experience, Projects, and Custom Entries.
  - Added per-item **Pin** / **Hide** toggles, header customization (`Professional Title`, `Header Note`, `Hide Phone`, `Hide Location`), **`Auto-Fit 1 Page`**, and a prominent **`Edit Resume`** CTA in Tailored Resume Studio.
- **Grounded Tailoring Guardrails & Parser Upgrades**: Enforced Truthful Bridge identity provenance and cross-domain anti-title-inflation/tenure-fusion guardrails (`test:tailor` suite + PDF smoke tests), plus custom section and dynamic link extraction in `parse-resume` and career copilots.

### Fixed

- Fixed **Bullet Editor** bugs where clicking **Add Bullet** or typing `Space` inside an empty bullet was stripped by eager list normalization.
- Fixed GitHub Actions `get-scrape-matrix` CI step failing on `@/` path alias resolution when invoked from repository root.

### Database Migrations

- `20261206_01_custom_resume_sections`: Added `custom_sections`, `section_order`, `hidden_sections`, and `section_titles` (`jsonb`) to `customized_resumes`.
- `20261206_02_tailoring_freedom_and_metadata`: Added `tailoring_preferences`, `professional_title`, `header_note`, `hide_phone`, and `hide_location`, plus `curation_plan` (`jsonb` / `text` / `boolean`) to `customized_resumes`.

## [2.0.0] — 2026-12-02

### Highlights

- **100% Pure TypeScript Stack**: Retired legacy Python scraper/PDF backends in favor of `impit` (Rust Chrome TLS/JA3/JA4 impersonation), `cheerio`, `node-html-markdown`, `tsx` workers, and in-memory `PDFKit` streaming (zero Supabase Storage buckets required).
- **Multi-Source Smart Global Funnel**: Added **Direct ATS boards** (Greenhouse, Lever, Ashby), **RemoteOK** concept/synonym matching, **Universal Job Importer** (Ashby/Greenhouse/Lever API + Schema.org JSON-LD), and chunked Phase 1 LLM title triage across LinkedIn & CareersFuture.
- **Grounded Company Intelligence v2**: Two-stage intelligence combining Wikidata entity resolution, Glassdoor ratings & reviews, 30-day news & Hacker News pulse, 5-layer validated Reddit threads, GitHub org activity, ATS hiring snapshots, and synthesized AI dossiers.
- **Dual-Mode AI Evaluation**: Choose between **Get Hired Fast** (100% ATS fit) and **Dream Hunter** (50/50 ATS + grounded Dream Checklist with semantic seniority downgrade protection and salary floor gating).
- **Unified Official-SDK LLM Gateway**: Supports **Google Gemini**, **OpenAI** (Responses API), **Anthropic Claude**, **Fireworks AI**, and **OpenAI-Compatible** endpoints (**Ollama**, **OpenRouter**, **DeepSeek**, **Together AI**) with capability-aware reasoning effort and budget estimation.
- **3-Stage Agentic Resume Tailoring & Dual Studios**: Strategist → Google XYZ Copywriter → Deterministic Validator & Rescorer, paired with a full-screen **Master Resume Studio** and **Tailored Resume Studio** with live 1:1 PDF preview.
- **On-Demand Career Copilots & Application Tracker**: Added Cover Letter Studio (with ATS PDF export), Recruiter Outreach Copilot, AI Interview Prep (with STAR answers), Application Tracker with follow-up reminders & status timeline, Supabase Realtime update banners, and live local execution logs.
- **Zero-Friction Onboarding & Self-Updates**: Added 1-line installers (`install.ps1`, `install.sh`), auto-updating launchers (`start.bat`, `start.sh`), daily fork sync (`sync_upstream.yml`), and automatic versioned database migrations (`schema_migrations`).
