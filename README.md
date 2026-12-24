# Anedya Suite

A local desktop app for engineers working with Anedya. It acts as a device talking to Anedya, and gives you the platform-side views you'd normally open the dashboard for, so you can run ops and prototype quickly.

![Overview page: devices online and offline, totals, data received per hour and when nodes were last seen](docs/screenshots/overview.png)

| Nodes | Node page |
|---|---|
| ![Node list with search, status tiles and last seen times](docs/screenshots/nodes.png) | ![One node's Data tab: two graphs on the same time axis, with live updates on](docs/screenshots/node.png) |
| **Variables** | **Device bench** |
| ![Variables ranked by how much data they received](docs/screenshots/variables.png) | ![Submitting a data point, with the response and request beside the form](docs/screenshots/bench.png) |

The screenshots use generated sample data.

## What's in it

**Your project**
- **Overview:** the app opens on a project dashboard. It shows devices online, offline and never seen, data points and active nodes in the last 24 hours, variables that got data, pending commands, OTA assets, data received per hour over the last 24 hours (move along the chart or use the arrow keys to read any hour), how long ago each node was last seen, the busiest variables and the nodes that sent data most recently. Click any count to jump to the matching list. The **Auto refresh** picker refreshes it every 30 s to 15 min: health, latest data and platform counts are reread each time, while the 24 h point count, which is the slow part, is reread at most every 15 minutes.
- **Nodes:** instant search across every node by description, name, physical device ID, tags or UUID. Node details are cached locally, so search doesn't wait on the network. Click the Online, Offline or Never seen tiles to filter, and sort by last seen, status or name. Every offline node shows its last heartbeat. Press Select to tick nodes for bulk delete; the boxes stay hidden otherwise.
- **Node page:** the Overview tab has a heartbeat calendar (26 weeks, one cell per day, shaded against the node's own usual day so partial days stand out, with the last heartbeat, total, usual day and longest silence), then IDs, keys, history and child nodes. The other tabs hold the latest value and chart of every variable (Data; press + to stack up to six graphs, which share the time range, zoom, hover and **Live** updates every 10 s, and the **Auto** range fits the time axis to how often the node reports), its own ValueStore, its commands (and send new ones) and its device logs, shown like a terminal with the newest line first, coloured by level, with a find box. **Edit** changes the name, description and tags. **Use on bench** points the device bench at that node. The Data and Logs tabs each have an **Auto refresh** picker (logs every 5 s to 1 min, data every 10 s to 5 min). Refreshing pauses while the window is hidden.
- **Refresh and sidebar:** every page with live data has a **Refresh** button at the top right (Ctrl R, or ⌘ R on a Mac). Ctrl B (⌘ B) folds the sidebar down to icons.
- **ValueStore:** Shared (global) and Per node, as separate pages. Keys are grouped by namespace (or by node name), click a key to read and edit it, and set or delete keys. Global namespaces and keys can carry notes; the filter searches them, and they are stored in the profile on this computer, never sent to Anedya. Global keys come from one unfiltered `valuestore/scan` ordered by namespace, which returns them ahead of the node keys; node keys are scanned node by node. Node groups show the node's description. Writing a node key goes through the device API (`https://device.ap-in-1.anedya.io/v1/valuestore/setValue`) with that node's connection key, exactly as the device would write it; global keys go through the platform API because devices can't write them.
- **Variables:** each variable shows points in the last 24 hours and 7 days, how many nodes report it and when data last arrived. Most data and Low or no data panels sit on top, and the table sorts by most data, least data or last data.
- **Commands and Firmware** (OTA deployments and assets).

**Device bench** (device API with `Auth-mode: key` and the connection key)
- Bind, submit data, logs, events, heartbeat.
- OTA client: `ota/next`, then download the asset and check it against `assetSize` and `assetChecksum` (SHA-256 and MD5), then report start/success/failure.
- Command client: next, list, update status.
- ValueStore client: set, get, scan, delete.
- Telemetry loop: sends sine/random/ramp/constant signals on an interval, with heartbeats. It keeps running while you use other pages.
- Device bench over HTTP or MQTT: every device bench page has a Transport switch. On MQTT the bench keeps one connection to the broker (device ID as client ID and username, connection key as password), opens it on the first send, reconnects when the profile changes, and shows each operation's topic instead of the HTTP path. The telemetry loop and the OTA status buttons use the same switch.
- Device test suite, over HTTP or MQTT: runs device submissions through about 30 checks in groups: authentication (right and wrong key), submit data (float, string, geo, batches, timestamp 0), round trip (the submitted point, log and heartbeat are read back through the platform API), logs and events, input validation (unknown variable, wrong type, missing fields), latency (min, p50, p95 and max over N submits, plus parallel submits) and, off by default, timestamp edge cases. Each result opens its request in the call log, and the report copies as Markdown or JSON. It writes real data, so point it at a test node. Over MQTT it connects the way the Anedya SDK does: `mqtts://mqtt.ap-in-1.anedya.io:8883`, verified against Anedya Root CA 3 (built into the app from `src-tauri/certs/anedya-root-ca3.pem`, since the broker's chain is not in OS trust stores), the physical device ID as client ID and username, the connection key as password. It subscribes to `$anedya/device/{id}/response` and `.../errors`, publishes each request (QoS 0) to `$anedya/device/{id}/submitdata/json` and the other device topics with a `reqId`, and times the matching reply. The wrong-key check becomes a refused CONNECT. The call log shows each publish with its topic and reply, and copies it as a `mosquitto_pub` command.

**API and settings**
- **Endpoints:** all 45 endpoints from the Anedya Platform API reference, with forms built from the published schemas.
- **Raw request:** any path, any body.
- **Profiles and keys:** one profile per board or project (API key, node ID, connection key, physical device ID, binding secret, region).

Every request goes into the call log at the bottom of the window with its status and timing. You can copy any request as `curl`, as raw JSON, or as an escaped C string literal to paste into firmware.

## Build and run (Linux)

One-time system packages for Tauri:

```
sudo apt install -y libwebkit2gtk-4.1-dev libsoup-3.0-dev libjavascriptcoregtk-4.1-dev \
  libgtk-3-dev librsvg2-dev build-essential libssl-dev pkg-config
```

Then:

```
cd src-tauri
cargo run --release
```

To install it as a desktop app for your user (no sudo), run `./tools/install-desktop.sh`. It builds the release binary, copies it to `~/.local/bin`, and adds "Anedya Suite" to your app launcher. Run it again after any change to rebuild and reinstall.

## Ubuntu

Each release has `anedya-suite_<version>_amd64.deb` for Ubuntu 22.04 and newer (and derivatives such as Pop!_OS and Mint). Open it with the App Center or Software, or run `sudo apt install ./anedya-suite_<version>_amd64.deb`; apt installs everything it needs (WebKitGTK, GTK and polkit).

Once installed from the package, the app updates itself. It checks GitHub for a newer release when it starts and every six hours, shows a banner when one is out, and **Update now** on the Updates page (under Settings) downloads the package, checks it against its `.sha256`, asks for your password in the system dialog and installs it with apt, which also adds any new dependency. **Restart** then opens the new version. The package ships a small root helper, `/usr/lib/anedya-suite/apply-update`, with its own polkit action; it only installs an `anedya-suite` package.

No GitHub account or token is needed. If GitHub's hourly limit for anonymous requests gets in the way, you can paste a token on the Updates page (stored in the config folder as `github-token`, mode 0600, sent only to api.github.com); without one, the GitHub CLI's login is used if it is installed and logged in. On Windows and macOS the same page reports new versions and opens the release page.

## Windows

Releases for Windows 10 and 11 are built by GitHub Actions (`.github/workflows/release.yml`, which also builds the Ubuntu and Mac packages) whenever a `v*` tag is pushed. Each release has:
- `Anedya Suite_<version>_x64-setup.exe`: installer for your user only, no admin rights needed.
- `Anedya Suite_<version>_x64_en-US.msi`: for managed or system-wide installs.
- `AnedyaSuite-portable.exe`: runs without installing.

Windows 11 already includes WebView2. On older systems the installer downloads it. The builds are not code-signed, so SmartScreen shows "Windows protected your PC" the first time; choose **More info**, then **Run anyway**. Settings are stored in `%APPDATA%\io.anedya.suite\`.

To cut a release: bump `version` in `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, then `git tag vX.Y.Z && git push --tags`.

## API behaviour that differs from the docs

These were checked against the live API:
- `data/getData` takes `from`/`to` in **seconds**, not milliseconds, and accepts at least 5000 points.
- `variables/list` accepts `limit` from 1 to 100 only.
- `valuestore/scan` rejects a namespace without an `id`, for both node and global scope.
- `data/latest` accepts at most 50 nodes per call (`data::toomanynodes` above that).
- `health/stats` takes `from` in seconds; `aggregates/variable/byTime` also caps filters at 50 nodes.
- `health/status` only returns nodes that have sent a heartbeat. Missing nodes are shown as never seen.
- `data/getData` accepts up to 50 nodes per call and caps at 5000 points.
- Global ValueStore namespace IDs are free-form and case-sensitive (`Main` and `main` are different namespaces). The device-side scan only returns the node's own keys.
- `commands/send` wants `expiry` as an absolute Unix time in **milliseconds**. Leaving it out or sending seconds-from-now fails with `cmd::invalidexpiry`. The app asks for hours and converts.
- `logs/getLogs` takes milliseconds, as documented, but rejects a `to` time even slightly ahead of the server clock (`logs::invalidtimerange`). The app ends every time range 10 seconds back.

## Where things are stored

Profiles and the node cache are saved under `~/.config/io.anedya.suite/` (`profiles.json`, `node-cache.json`, and `github-token` if you add one) with mode 600. Keys are only sent to Anedya hosts; the GitHub token only to api.github.com. Downloaded OTA assets go to `~/Downloads/anedya-suite/`.

## Layout

- `src-tauri/src/main.rs`: HTTP to Anedya, local storage, OTA download and digests.
- `ui/`: the interface. No build step. `app.js` holds the pages and API calls, `views.js` the navigation, node page and overview, `menu.js` the dropdown menu, and `bits.js` and `gradient-ascii.js` the sidebar branches, hourly chart and header animation. `start.js` loads last and starts the app.
- `ui/catalog.js`: generated from `tools/openapi/` by `python3 tools/gen_catalog.py`.

Opening `ui/index.html` in a normal browser shows a preview with synthetic data. That's useful for UI work and never touches Anedya.

## Third-party parts

The interface includes modified parts of [React Bits](https://github.com/DavidHDev/react-bits) (MIT + Commons Clause) and the fonts Google Sans and Geist Mono (SIL Open Font License). Their licences are in `ui/licenses/`.

## macOS

Each release has `AnedyaSuite_<version>_mac.dmg` for macOS 13 and newer, one app for both Apple silicon and Intel. Open it and drag **Anedya Suite** to Applications.

The app is not signed with an Apple Developer ID, so macOS blocks it the first time. Open it once, close the warning, then go to **System Settings > Privacy & Security** and choose **Open Anyway**. Settings are stored in `~/Library/Application Support/io.anedya.suite/`.
