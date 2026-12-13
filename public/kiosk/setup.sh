#!/usr/bin/env bash
# Smart Assistant – one-time setup of the Raspberry Pi wall display.
#
# Run on the Raspberry Pi (Raspberry Pi OS with desktop, Bookworm or newer):
#
#   curl -fsSL https://<your-app>.vercel.app/kiosk/setup.sh | bash -s -- https://<your-app>.vercel.app
#
# What it does:
#   1. installs Chromium (if missing) and curl
#   2. boots straight into the desktop with automatic login
#   3. disables screen blanking
#   4. starts the dashboard fullscreen after login (labwc autostart) and
#      restarts the browser automatically if it ever crashes
#   5. closed on purpose (Alt+F4, or Settings → Exit to desktop) it stays closed –
#      a "Smart Assistant" icon on the desktop and in the menu starts it again
# Run it again at any time to change the URL.
set -euo pipefail

APP_URL="${1:-}"
if [ -z "$APP_URL" ]; then
  read -rp "Dashboard URL (e.g. https://my-dashboard.vercel.app): " APP_URL </dev/tty
fi
APP_URL="${APP_URL%/}"
DASHBOARD_URL="${APP_URL}/?kiosk=1"

echo "→ Installing packages"
sudo apt-get update -qq
if ! command -v chromium >/dev/null 2>&1 && ! command -v chromium-browser >/dev/null 2>&1; then
  sudo apt-get install -y chromium || sudo apt-get install -y chromium-browser
fi
sudo apt-get install -y curl

echo "→ Desktop auto-login and no screen blanking"
if command -v raspi-config >/dev/null 2>&1; then
  sudo raspi-config nonint do_boot_behaviour B4 || true
  sudo raspi-config nonint do_blanking 1 || true
fi

echo "→ Installing the launcher"
mkdir -p "${HOME}/.local/bin" "${HOME}/.config/smart-assistant" "${HOME}/.config/labwc"

cat > "${HOME}/.local/bin/smart-assistant-kiosk" <<'LAUNCHER'
#!/usr/bin/env bash
# Smart Assistant wall display launcher (started by ~/.config/labwc/autostart).
# Keeps Chromium running fullscreen and restarts it if it ever crashes. Closed on
# purpose (Alt+F4, or Settings → Exit to desktop) it stays closed – the
# "Smart Assistant" icon starts it again. Started with --boot by the autostart.
set -u

# Only once at a time (the icon tapped while it already runs does nothing).
exec 9>"${XDG_RUNTIME_DIR:-/tmp}/smart-assistant-kiosk.lock"
flock -n 9 || exit 0

CONFIG="${HOME}/.config/smart-assistant/kiosk.env"
# shellcheck source=/dev/null
[ -f "$CONFIG" ] && . "$CONFIG"

URL="${DASHBOARD_URL:?Set DASHBOARD_URL in ~/.config/smart-assistant/kiosk.env}"
PROFILE="${HOME}/.config/smart-assistant/chromium"
mkdir -p "$PROFILE"
# Set by smart-assistant-exit (Settings → Exit to desktop): closed on purpose.
CLOSED="${XDG_RUNTIME_DIR:-/tmp}/smart-assistant-closed"
rm -f "$CLOSED"

BROWSER="$(command -v chromium || command -v chromium-browser || true)"
if [ -z "$BROWSER" ]; then
  echo "Chromium not found – install it with: sudo apt install chromium" >&2
  exit 1
fi

# Wait (up to 2 minutes) until the network and the dashboard are reachable.
BASE="${URL%%\?*}"
for _ in $(seq 1 60); do
  if curl -fsS -o /dev/null --max-time 3 "${BASE%/}/login"; then break; fi
  sleep 2
done
# Right after boot the display isn't always ready: Chromium started too early can hang
# on a grey screen. Give it a moment.
[ "${1:-}" = "--boot" ] && sleep 8

while true; do
  # Never show the "Chromium didn't shut down correctly" bar.
  PREFS="${PROFILE}/Default/Preferences"
  if [ -f "$PREFS" ]; then
    sed -i 's/"exited_cleanly":false/"exited_cleanly":true/; s/"exit_type":"[^"]*"/"exit_type":"Normal"/' "$PREFS"
  fi

  "$BROWSER" \
    --kiosk \
    --ozone-platform=wayland \
    --user-data-dir="$PROFILE" \
    --password-store=basic \
    --noerrdialogs \
    --disable-infobars \
    --no-first-run \
    --disable-session-crashed-bubble \
    --disable-features=Translate,TranslateUI \
    --overscroll-history-navigation=0 \
    --disable-pinch \
    --check-for-update-interval=31536000 \
    "$URL" 9>&-
  STATUS=$?

  # Closed on purpose (Alt+F4 exits cleanly, or the Exit button): back to the desktop.
  if [ "$STATUS" -eq 0 ] || [ -f "$CLOSED" ]; then
    rm -f "$CLOSED"
    break
  fi
  # Crashed – wait a moment and start it again.
  sleep 5
done
LAUNCHER
chmod +x "${HOME}/.local/bin/smart-assistant-kiosk"

cat > "${HOME}/.local/bin/smart-assistant-exit" <<'EXIT'
#!/usr/bin/env bash
# Closes the wall display's dashboard on purpose (Settings → Exit to desktop opens
# smartassistant://exit, which runs this): no restart, back to the desktop.
touch "${XDG_RUNTIME_DIR:-/tmp}/smart-assistant-closed"
pkill -o -TERM -f -- "--user-data-dir=${HOME}/.config/smart-assistant/chromium" || true
EXIT
chmod +x "${HOME}/.local/bin/smart-assistant-exit"

cat > "${HOME}/.config/smart-assistant/kiosk.env" <<CONFIG
# Wall display settings – edit and reboot to apply.
DASHBOARD_URL="${DASHBOARD_URL}"
CONFIG

echo "→ Adding the Smart Assistant icon (desktop and menu)"
mkdir -p "${HOME}/.local/share/applications"
curl -fsSL -o "${HOME}/.config/smart-assistant/icon.png" "${APP_URL}/icons/icon-192.png" || true
cat > "${HOME}/.local/share/applications/smart-assistant.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Smart Assistant
Comment=Open the dashboard fullscreen
Exec=${HOME}/.local/bin/smart-assistant-kiosk
Icon=${HOME}/.config/smart-assistant/icon.png
Terminal=false
Categories=Network;
DESKTOP
# smartassistant://exit runs the exit helper …
cat > "${HOME}/.local/share/applications/smart-assistant-exit.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Smart Assistant – exit
Exec=${HOME}/.local/bin/smart-assistant-exit %u
NoDisplay=true
Terminal=false
MimeType=x-scheme-handler/smartassistant;
DESKTOP
update-desktop-database "${HOME}/.local/share/applications" 2>/dev/null || true
xdg-mime default smart-assistant-exit.desktop x-scheme-handler/smartassistant 2>/dev/null || true
# … and Chromium opens it from the dashboard without asking first.
for POLICIES in /etc/chromium/policies/managed /etc/chromium-browser/policies/managed; do
  sudo mkdir -p "$POLICIES"
  printf '{ "AutoLaunchProtocolsFromOrigins": [{ "protocol": "smartassistant", "allowed_origins": ["%s"] }] }\n' \
    "$APP_URL" | sudo tee "${POLICIES}/smart-assistant.json" >/dev/null
done
DESKTOP_DIR="$(xdg-user-dir DESKTOP 2>/dev/null || echo "${HOME}/Desktop")"
mkdir -p "$DESKTOP_DIR"
cp "${HOME}/.local/share/applications/smart-assistant.desktop" "${DESKTOP_DIR}/smart-assistant.desktop"
chmod +x "${DESKTOP_DIR}/smart-assistant.desktop"
# The desktop opens it with one tap instead of asking what to do with it.
gio set "${DESKTOP_DIR}/smart-assistant.desktop" metadata::trusted true 2>/dev/null || true
LIBFM="${HOME}/.config/libfm/libfm.conf"
if [ -f "$LIBFM" ] && ! grep -q "^quick_exec=1" "$LIBFM"; then
  if grep -q "^quick_exec=" "$LIBFM"; then sed -i 's/^quick_exec=.*/quick_exec=1/' "$LIBFM"
  elif grep -q "^\[config\]" "$LIBFM"; then sed -i '/^\[config\]/a quick_exec=1' "$LIBFM"
  fi
elif [ ! -f "$LIBFM" ]; then
  mkdir -p "$(dirname "$LIBFM")"
  printf '[config]\nquick_exec=1\n' > "$LIBFM"
fi

AUTOSTART="${HOME}/.config/labwc/autostart"
touch "$AUTOSTART"
# Started with --boot (a moment's wait for the display); older setups get it added.
sed -i 's|smart-assistant-kiosk &$|smart-assistant-kiosk --boot \&|' "$AUTOSTART"
if ! grep -q "smart-assistant-kiosk" "$AUTOSTART"; then
  echo "${HOME}/.local/bin/smart-assistant-kiosk --boot &" >> "$AUTOSTART"
fi

echo
echo "✓ Done. Reboot with: sudo reboot"
echo "  The dashboard then opens fullscreen. Sign in once with your e-mail code"
echo "  (the built-in on-screen keyboard appears automatically) – it stays signed in."
echo "  Exit kiosk mode: Settings → Exit to desktop, or Alt+F4 on a keyboard (it stays"
echo "  closed). Back to the dashboard: tap the Smart Assistant icon on the desktop."
