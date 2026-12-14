// Self-update from GitHub releases.
//
// The app asks GitHub for the latest release of the suite's repository. On
// Linux, when that release is newer and carries a .deb, it downloads the
// package, checks it against the release's .sha256 file and hands it to a
// small root helper shipped in the .deb (/usr/lib/anedya-suite/apply-update)
// through pkexec, which shows the desktop's own password dialog. The helper
// installs with apt, so any new dependency is pulled in too. On other systems
// the app only points at the release page.
//
// The repository is private, so GitHub only answers with a token: either one
// the user pasted (kept in the config dir, mode 0600) or the GitHub CLI login.
// The token is only ever sent to api.github.com.

use serde::Serialize;
use serde_json::Value;
use sha2::Digest;
use std::path::PathBuf;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

const REPO: &str = "shawrhit-anedya/anedya-suite";
const HELPER: &str = "/usr/lib/anedya-suite/apply-update";
const VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    version: String,
    /// "deb": installed from the package, can update itself.
    /// "local": a Linux build installed some other way (it can install the .deb).
    /// "manual": Windows or anything else, download by hand.
    kind: String,
    token: String, // "saved", "gh" or ""
    repo: String,
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Check {
    current: String,
    latest: String,
    newer: bool,
    name: String,
    notes: String,
    url: String,
    published: String,
    /// The .deb asset, when the release has one.
    package: String,
    size: u64,
}

fn token_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("github-token"))
}

fn saved_token(app: &AppHandle) -> Option<String> {
    let t = std::fs::read_to_string(token_path(app).ok()?).ok()?;
    let t = t.trim().to_string();
    (!t.is_empty()).then_some(t)
}

fn gh_token() -> Option<String> {
    let out = std::process::Command::new("gh").args(["auth", "token", "--hostname", "github.com"]).output().ok()?;
    let t = String::from_utf8(out.stdout).ok()?.trim().to_string();
    (out.status.success() && !t.is_empty()).then_some(t)
}

fn token(app: &AppHandle) -> (Option<String>, &'static str) {
    if let Some(t) = saved_token(app) {
        return (Some(t), "saved");
    }
    match gh_token() {
        Some(t) => (Some(t), "gh"),
        None => (None, ""),
    }
}

fn install_kind() -> &'static str {
    if !cfg!(target_os = "linux") {
        return "manual";
    }
    let exe = std::env::current_exe().ok().and_then(|p| p.canonicalize().ok());
    if exe.as_deref() == Some(std::path::Path::new("/usr/bin/anedya-suite")) && std::path::Path::new(HELPER).exists() {
        "deb"
    } else {
        "local"
    }
}

fn client(timeout: u64) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(concat!("anedya-suite/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(timeout))
        .build()
        .map_err(|e| e.to_string())
}

fn parse_version(v: &str) -> Vec<u64> {
    v.trim().trim_start_matches(['v', 'V']).split(['.', '-', '+']).take(3).map(|p| p.parse().unwrap_or(0)).collect()
}

fn api_error(status: u16, has_token: bool, body: &str) -> String {
    let msg = serde_json::from_str::<Value>(body).ok().and_then(|v| v["message"].as_str().map(str::to_string)).unwrap_or_default();
    match status {
        401 => "GitHub rejected the token. Paste a new one under GitHub access.".into(),
        404 if !has_token => "The repository is private. Add a GitHub token under GitHub access to check for updates.".into(),
        404 => "No release found, or the token can't read this repository.".into(),
        403 | 429 if msg.to_lowercase().contains("rate limit") => "GitHub's rate limit was reached. Try again in an hour, or add a token.".into(),
        _ => format!("GitHub answered {status}{}", if msg.is_empty() { String::new() } else { format!(": {msg}") }),
    }
}

async fn latest_release(app: &AppHandle) -> Result<(Value, Option<String>), String> {
    let (tok, _) = token(app);
    let mut req = client(20)?
        .get(format!("https://api.github.com/repos/{REPO}/releases/latest"))
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28");
    if let Some(t) = &tok {
        req = req.bearer_auth(t);
    }
    let res = req.send().await.map_err(|e| format!("Could not reach GitHub: {e}"))?;
    let status = res.status().as_u16();
    let body = res.text().await.map_err(|e| e.to_string())?;
    if status != 200 {
        return Err(api_error(status, tok.is_some(), &body));
    }
    let v: Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    Ok((v, tok))
}

fn find_asset<'a>(rel: &'a Value, pred: impl Fn(&str) -> bool) -> Option<&'a Value> {
    rel["assets"].as_array()?.iter().find(|a| a["name"].as_str().is_some_and(&pred))
}

fn is_deb(name: &str) -> bool {
    name.starts_with("anedya-suite_") && name.ends_with("_amd64.deb")
}

#[tauri::command]
pub fn update_info(app: AppHandle) -> Info {
    let (_, src) = token(&app);
    Info { version: VERSION.into(), kind: install_kind().into(), token: src.into(), repo: REPO.into() }
}

#[tauri::command]
pub fn update_set_token(app: AppHandle, token: String) -> Result<(), String> {
    let p = token_path(&app)?;
    let t = token.trim();
    if t.is_empty() {
        let _ = std::fs::remove_file(&p);
        return Ok(());
    }
    if t.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("That doesn't look like a GitHub token.".into());
    }
    std::fs::write(&p, t).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn update_check(app: AppHandle) -> Result<Check, String> {
    let (rel, _) = latest_release(&app).await?;
    let latest = rel["tag_name"].as_str().unwrap_or_default().trim_start_matches('v').to_string();
    let deb = find_asset(&rel, is_deb);
    Ok(Check {
        current: VERSION.into(),
        newer: parse_version(&latest) > parse_version(VERSION),
        name: rel["name"].as_str().unwrap_or_default().into(),
        notes: rel["body"].as_str().unwrap_or_default().into(),
        url: rel["html_url"].as_str().unwrap_or_default().into(),
        published: rel["published_at"].as_str().unwrap_or_default().into(),
        package: deb.and_then(|a| a["name"].as_str()).unwrap_or_default().into(),
        size: deb.and_then(|a| a["size"].as_u64()).unwrap_or(0),
        latest,
    })
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Progress {
    stage: String, // download, verify, auth, install
    got: u64,
    total: u64,
}

async fn fetch_asset(app: &AppHandle, asset: &Value, tok: &Option<String>, report: bool) -> Result<Vec<u8>, String> {
    let url = asset["url"].as_str().ok_or("release asset has no URL")?;
    if !url.starts_with("https://api.github.com/") {
        return Err("unexpected asset URL".into());
    }
    let mut req = client(600)?.get(url).header("Accept", "application/octet-stream");
    if let Some(t) = tok {
        // reqwest drops this header when GitHub redirects to its download host.
        req = req.bearer_auth(t);
    }
    let mut res = req.send().await.map_err(|e| format!("Download failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("Download failed: GitHub answered {}", res.status().as_u16()));
    }
    let total = res.content_length().or(asset["size"].as_u64()).unwrap_or(0);
    let mut buf = Vec::with_capacity(total as usize);
    let mut last = 0u64;
    while let Some(chunk) = res.chunk().await.map_err(|e| format!("Download failed: {e}"))? {
        buf.extend_from_slice(&chunk);
        let got = buf.len() as u64;
        if report && (got - last > 128 * 1024 || got == total) {
            last = got;
            let _ = app.emit("update-progress", Progress { stage: "download".into(), got, total });
        }
    }
    Ok(buf)
}

/// Downloads, verifies and installs the latest .deb. Returns the installed version.
#[tauri::command]
pub async fn update_install(app: AppHandle) -> Result<String, String> {
    if !cfg!(target_os = "linux") {
        return Err("Automatic install works on Ubuntu only. Download the new version from the release page.".into());
    }
    if !std::path::Path::new(HELPER).exists() {
        return Err("The update helper is missing. Install the .deb from the release page once by hand; later updates are automatic.".into());
    }
    let (rel, tok) = latest_release(&app).await?;
    let latest = rel["tag_name"].as_str().unwrap_or_default().trim_start_matches('v').to_string();
    let deb = find_asset(&rel, is_deb).ok_or("This release has no Ubuntu package yet. Its build may still be running; try again in a few minutes.")?;
    let name = deb["name"].as_str().unwrap_or_default().to_string();
    let sums = find_asset(&rel, |n| n == format!("{name}.sha256")).ok_or("The release has no checksum for the package, so it was not installed.")?;

    let bytes = fetch_asset(&app, deb, &tok, true).await?;
    let _ = app.emit("update-progress", Progress { stage: "verify".into(), got: 0, total: 0 });
    let sums = String::from_utf8(fetch_asset(&app, sums, &tok, false).await?).map_err(|e| e.to_string())?;
    let want = sums.split_whitespace().next().unwrap_or_default().to_lowercase();
    let got = hex::encode(sha2::Sha256::digest(&bytes));
    if want.len() != 64 || want != got {
        return Err("The downloaded package doesn't match its checksum, so it was not installed. Try again.".into());
    }

    // apt reads the file as its unprivileged _apt user, so the file and its folder must be world-readable.
    let dir = std::env::temp_dir().join(format!("anedya-suite-update-{}", std::process::id()));
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(&name);
    std::fs::write(&file, &bytes).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o755));
        let _ = std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o644));
    }

    let _ = app.emit("update-progress", Progress { stage: "auth".into(), got: 0, total: 0 });
    let file2 = file.clone();
    let out = tauri::async_runtime::spawn_blocking(move || std::process::Command::new("pkexec").arg(HELPER).arg(&file2).output())
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("Could not start pkexec: {e}"))?;
    let _ = std::fs::remove_dir_all(&dir);
    match out.status.code() {
        Some(0) => Ok(latest),
        Some(126) => Err("Update cancelled. Nothing was changed.".into()),
        Some(127) => Err("Not authorised. Your account needs administrator rights to install updates.".into()),
        _ => {
            let err = String::from_utf8_lossy(&out.stderr);
            let tail: Vec<&str> = err.lines().filter(|l| !l.trim().is_empty()).collect();
            let tail = tail[tail.len().saturating_sub(4)..].join("\n");
            Err(format!("The install failed.{}", if tail.is_empty() { String::new() } else { format!("\n{tail}") }))
        }
    }
}

/// Starts the freshly installed copy and closes this one.
#[tauri::command]
pub fn update_restart(app: AppHandle) {
    if install_kind() != "deb" && std::path::Path::new("/usr/bin/anedya-suite").exists() {
        let _ = std::process::Command::new("/usr/bin/anedya-suite").spawn();
        app.exit(0);
    }
    app.restart();
}

/// Opens the release page in the default browser.
#[tauri::command]
pub fn update_open(url: String) -> Result<(), String> {
    if !url.starts_with(&format!("https://github.com/{REPO}/")) {
        return Err("refusing to open that URL".into());
    }
    #[cfg(target_os = "windows")]
    let r = std::process::Command::new("explorer").arg(&url).spawn();
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg(&url).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let r = std::process::Command::new("xdg-open").arg(&url).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
}

