# NA Portal Tools

NA Portal Tools is a local web app for checking and managing NA-PORTAL
catalogs, and for trying the API. It includes an API Explorer, Health Check,
and guided tools for Data Management, GO, and MPT.

## Start the app

From the project folder, run with Python 3.9 or newer. No extra Python
packages are needed for the web app.

```sh
python3 web_ui.py
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080). To use another port,
run `python3 web_ui.py --port 8081` and open that port instead. Press
**Ctrl+C** in the terminal to stop the app.

## Connect to a backend

Enter your backend's **Host** and **Port**. Data Management and GO/MPT each
have their own settings, saved in your browser, and both default to
`localhost:9015`. If you're using a Kubernetes port-forward, use `localhost`
and the forwarded local port.

On **Health check** and in the API Explorer's **Health Check** group, use
**Backend to check** next to those fields to choose which backend to test.
Changes affect the selected backend, so check these settings before continuing.

## What you can do

- **API Explorer:** Choose an API operation, review or edit its parameters,
  and send a request. **Load example** fills in sample values without sending
  anything. Requests that can change data ask for confirmation.
- **Health Check:** Check whether the selected backend responds to a health
  request.
- **Data Management:** Browse catalog entities and entries, filter and
  download entries, and add or delete catalog data. Review the preview and
  confirmation before making changes.
- **GO and MPT:** Use guided forms for catalog, template, operation, and node
  tasks. Changes require confirmation.
- **Request history:** Review recent requests and responses, or copy a request
  as a curl command. History may contain catalog data; check it before sharing.

The app follows your system's light or dark appearance.

## API reference

The API Explorer's operations come from the NA-PORTAL OpenAPI specification
on GitHub, pinned to revision
[`3cb5570`](https://github.com/AlticeLabsProjects/na-portal/blob/3cb5570ac61c72de338c745a1cb5448ac76a5773/doc/swagger/na-portal-rest-api-doc.json).
It covers 47 operations across Health Check, MPT, GO, and Data Management.
The Explorer also links to the latest
[GitHub spec on `main`](https://github.com/AlticeLabsProjects/na-portal/blob/main/doc/swagger/na-portal-rest-api-doc.json)
and the hosted
[Swagger UI](http://nacommons-test-bed.c.ptin.corppt.com:70/?urls.primaryName=na-portal-rest),
whose operation lists may differ.

Data Management follows the routes used by the deployed portal and the
original catalog scripts, which may differ from the OpenAPI reference. For
example, it discovers entities with `GET /netwin/nacatalogs/entities-tree/6`,
which isn't in the API Explorer.

## Screenshots

**API Explorer (light theme)** — creating a catalog instance with a request
body populated by **Load example**.

![API Explorer with the Create catalog instance operation and an example request body](docs/screenshots/api_explorer.png)

**Data Management (dark theme)** — browsing sample catalog entries, with its
navigation options on the second row.

![Data Management Entries page with a selected sample entity and its entries table](docs/screenshots/data_management.png)

## Use safely

This tool is intended for local use on a trusted machine and network. Do not
expose it to the public internet. Backend requests use HTTP, and request
history, previews, and downloaded files may contain sensitive catalog data.
