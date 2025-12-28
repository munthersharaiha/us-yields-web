# US Treasury Yields Web App

This is a public-facing web app that recreates the Excel workflow with live FRED data (weekly aggregation).

## Local Run

1. Install dependencies:

```
npm install
```

2. Start the server:

```
npm start
```

3. Open the app:

```
http://localhost:3000
```

## Data Notes

- Source: FRED (St. Louis Fed) CSV endpoints.
- Weekly aggregation: last available daily value for each week ending Sunday.
- Cache: 6 hours (override by requesting `/api/data?refresh=1`).

## Deploy (example: Render)

1. Create a new Web Service.
2. Connect the repository.
3. Set build command: `npm install`.
4. Set start command: `npm start`.
5. Choose a public URL and deploy.

This app uses no API key and fetches public CSV data from FRED. If you need stricter caching or a key-based API, update `server.js` accordingly.
