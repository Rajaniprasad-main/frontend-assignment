# All work: "What do I do first?"

A redesign of the All work screen for the frontend assignment. It reads the 50 jobs in `data/` and puts late, due today and stuck work first.

Live link: https://rajaniprasad-main.github.io/frontend-assignment/

| Light | Dark | Phone |
| --- | --- | --- |
| ![Light theme](docs/new-light.png) | ![Dark theme](docs/new-dark.png) | ![Phone](docs/new-phone.png) |

The screen before: [docs/starting-screen.png](docs/starting-screen.png)

## The 3 questions at 10 am

1. **What is already late, and how late is it?** The red tile gives the count. The list starts with the oldest late job, and the red gets stronger with each day late.
2. **What has to go out today?** The second tile gives the count, and the jobs sit right after the late ones.
3. **What is stuck, and who do we need to chase?** The amber tile splits stuck work into blocked and with client. Every stuck job has a Chase or Unblock button that opens a message ready to copy.

## What changed, and why

**Removed from the main view**
- The Brand, Type and Priority columns. Brand is usually already in the title. All three are one click away in the job's details.
- "Normal" and "low" priority labels. Only high and urgent change what you do first.
- The Admin and Hiring links, which led nowhere.

**Grouped**
- Jobs are grouped by urgency, then by due date: Late, Due today, Stuck but not due yet, Next 7 days, Later, Done. Each job appears in exactly one group.
- "Who has it" adds up late and due today work per person. A shared job counts for each owner.

**Moved**
- Next 7 days, Later and Done are folded. They matter, but not at 10 am.
- Late counts sit next to each client in the sidebar.
- On a phone, the sidebar is behind a Menu button so the three tiles fit on the first screen.

## Filters

The tiles, people, clients, Shoots / Post / Deliveries, search, type and person filters all work on the data and can be combined. They are saved in the URL, so a filtered view can be shared.

## States

Use the "Preview data" switch in the sidebar (inside Menu on a phone), or add to the URL:

- Normal: no parameter
- Empty: `?data=empty`
- Overloaded, 250 jobs: `?data=5x`. Copies get new IDs and shifted dates. Long groups show the most pressing jobs first, with a "Show more" link.

There are also messages for filters with no matches and for data that fails to load.

## Data notes

- "Today" is 2026-11-20, from the data file.
- Stuck means `blocked` or `client_review`. A job can be both late and stuck: it is listed under Late, and counted in both tiles.
- No fields were added. A "blocked by" field and a "sent to client on" date would help, because the data does not say why a job is blocked or how long a client has had it.

## Run it

```bash
npm start   # then open http://localhost:8000
npm test    # checks the sorting, grouping and filters
```

Nothing to install. `index.html` is the page, `work.js` holds the rules, `app.js` draws the screen and `styles.css` holds the colours and spacing.

## How AI was used

The code, tests and this README were written with Claude Code (Claude Opus 5.6). The visual style, tiles and dated list follow a reference design that was given to it as a PDF.
