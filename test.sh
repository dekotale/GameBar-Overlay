#!/usr/bin/bash

# PACK="$(jq -r '.uuid' ./metadata.json).shell-extension.zip"
UUID="$(jq -r '.uuid' ./metadata.json)"
EXT_DIR="$HOME/.local/share/gnome-shell/extensions/$UUID"

if [ ! -e "$EXT_DIR" ] ; then
  ln -sT "$(pwd)" "$EXT_DIR"
fi

if [ ! -d "$EXT_DIR" ] ; then
  echo "ERROR: '$EXT_DIR' is a file, but not a directory. Too continue, move or remove the file first." 2>&1
  exir 1
fi

# checks if the installed extemsion is not the users extension.
if [ "$(pwd)" != "$(realpath "$EXT_DIR")" ] ; then
  echo -n "ERROR: This directory '$(pwd)' and the installed extension '$EXT_DIR' are not the same extension." 2>&1
  echo "If you want to test this extension, you need to move or remove the installed application from '$EXT_DIR'." 2>&1
  exit 1
fi

# Setup gnome shell test encironment
export XDG_CONFIG_HOME=$(mktemp -d)
mkdir -p "$XDG_CONFIG_HOME/dconf"
mkdir -p "$XDG_CONFIG_HOME/.config"
touch "$XDG_CONFIG_HOME/.config/gnome-initial-setup-done"
rm -f "$XDG_CONFIG_HOME/.config/run-welcome-tour"

echo "🚀 Booting an isolated GNOME 50 sandbox..."

dbus-run-session -- bash -c "
    G_MESSAGES_DEBUG=all SHELL_DEBUG=all gnome-shell --devkit --wayland > >(tee -a /tmp/gnome-shell-devkit.log) 2> >(tee -a /tmp/gnome-shell-devkit.log >&2) &
    # G_MESSAGES_DEBUG=all SHELL_DEBUG=all gnome-shell --devkit --wayland \
    #   > >(tee -a /tmp/gnome-shell-devkit.log) \
    #   2> >(tee -a /tmp/gnome-shell-devkit.log >&2)
    SHELL_PID=\$!
    sleep 1.5
    gsettings set org.gnome.shell welcome-dialog-last-shown-version '4294967295'
    gsettings set org.gnome.shell disable-user-extensions false
    gsettings set org.gnome.shell enabled-extensions \"['$UUID']\"
    env WAYLAND_DISPLAY=wayland-1 gnome-terminal &
    wait \$SHELL_PID
"

rm -rf "$XDG_CONFIG_HOME"
