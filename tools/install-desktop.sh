#!/usr/bin/env sh
# Build Anedya Suite and install it for the current user (no root needed):
# binary in ~/.local/bin, icon in the hicolor theme, launcher in ~/.local/share/applications.
set -e
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/src-tauri"
cargo build --release
install -Dm755 target/release/anedya-suite "$HOME/.local/bin/anedya-suite"
install -Dm644 icons/icon.png "$HOME/.local/share/icons/hicolor/512x512/apps/anedya-suite.png"
install -Dm644 /dev/stdin "$HOME/.local/share/applications/anedya-suite.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=Anedya Suite
GenericName=Anedya device and platform console
Comment=Command centre for Anedya nodes, ValueStore, OTA and device testing
Exec=$HOME/.local/bin/anedya-suite
Icon=anedya-suite
Terminal=false
Categories=Development;Electronics;
Keywords=anedya;iot;embedded;mqtt;ota;
StartupWMClass=anedya-suite
DESK
update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true
gtk-update-icon-cache -q "$HOME/.local/share/icons/hicolor" 2>/dev/null || true
echo "Installed. Find \"Anedya Suite\" in your app launcher."
