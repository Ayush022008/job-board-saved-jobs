# Job board

A small Node.js job board with searchable listings and saved jobs. Saved job IDs
are stored in `saved-jobs.json` and remain available after page reloads and
server restarts.

## Run and test

Use Node.js 20 or newer. No packages need to be installed.

```sh
npm start
npm test
```

Open `http://localhost:3000` after starting the app.

## Technical decision

The app stores only job IDs in a local JSON file and resolves them against the
jobs data when serving the API. This avoids duplicating job details while
keeping persistence simple and dependency-free.

## Next steps

With more time, I would add a small browser-level test for save/remove flows
and improve persistence for deployments that run multiple server instances.
