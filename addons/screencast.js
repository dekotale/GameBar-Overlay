import St from 'gi://St';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import { getPositionStyle, resolvePath } from '../utils.js';
import { notify } from '../test.js';

// The verified standalone service properties
const SCREENCAST_BUS_NAME = 'org.gnome.Shell.Screencast';
const SCREENCAST_PATH = '/org/gnome/Shell/Screencast';
const SCREENCAST_INTERFACE = 'org.gnome.Shell.Screencast';

export class Screencast {
  constructor(overlay, primaryMonitor, extension_path) {
    this._overlay = overlay;
    this._primaryMonitor = primaryMonitor;
    this.extension_path = extension_path;
    this._widthChangeId = null;
    this._heightChangeId = null;
    this._addonContainer = null;
    this._visibilityChangedId = null;
    this._recordButton = null;
    this._recording = false;
    this._proxy = null;
    this._filepath = "Videos/GameBar";
    this._fileTemplate = "GameBar_%d_%t"

    this._createScreencastWidget();
  }

  _createScreencastWidget() {
    this._addonContainer = new St.Widget({
      style_class: 'gamebar-screencast-layout-container',
      layout_manager: new Clutter.BoxLayout({
        orientation: Clutter.Orientation.VERTICAL
      })
    });
    this._overlay.add_child(this._addonContainer);

    this._widthChangeId = this._addonContainer.connect('notify::width', () => {
      GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
        this.set_addon_position();
        return GLib.SOURCE_REMOVE;
      });
    });

    this._heightChangeId = this._addonContainer.connect('notify::height', () => {
      GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
        this.set_addon_position();
        return GLib.SOURCE_REMOVE;
      });
    });

    this._visibilityChangedId = this._overlay.connect('notify::visible', () => {
      // Intentional structural hook placement
    });

    // const iconPath = "/home/eleos/Extern/GameBar-Overlay/icons/gamebar-record-button.svg";
    const iconPath = `${this.extension_path}/icons/gamebar-record-button.svg`;
    const iconFile = Gio.File.new_for_path(iconPath);
    const gicon = Gio.FileIcon.new(iconFile);
    const icon = new St.Icon({
      gicon: gicon,
      icon_size: 48,
      reactive: true,
    });

    this._recordButton = new St.Button({
      style_class: 'gamebar-screencast-record-button',
      child: icon,
      reactive: true,
      can_focus: true,
      track_hover: true
    });


    this._recordButton.connect('clicked', this.toggleRecording.bind(this));
    this._addonContainer.add_child(this._recordButton);

    // Wakes up the systemd sub-service safely using an async proxy client instantiation
    Gio.DBusProxy.new(
      Gio.DBus.session, // idk, not in the gjs-docs...
      Gio.DBusProxyFlags.NONE, // idk, not in the gjs-docs...
      null,
      SCREENCAST_BUS_NAME,
      SCREENCAST_PATH,
      SCREENCAST_INTERFACE,
      null,
      (_object, result) => {
        // result: Gio.AsyncResult
        try {
          this._proxy = Gio.DBusProxy.new_finish(result);
          console.log('Screencast remote service proxy structural link established.');
        } catch (error) {
          console.error('Failed to link screencast pipeline proxy:', error);
          this._proxy = null;
        }
      }
    );
  }

  set_addon_position() {
    let position_style = getPositionStyle(this._primaryMonitor, this._position, this._addonContainer);
    this._addonContainer.set_position(position_style.x, position_style.y);
  }

  _updateSettings(settings) {
    this._position = settings.get_string('screencast-position');
    this._filepath = resolvePath(settings.get_string('screencast-filepath'));
    this._fileTemplate = settings.get_string('screencast-filename-template');
    this.destroy();
    this._createScreencastWidget();
  }


  startAnimation(button) {
    this.stopAnimation(button);
    this.animationStart = GLib.get_monotonic_time();
    this.animationSource = GLib.timeout_add(
      GLib.PRIORITY_DEFAULT,
      33, // approximately 30 FPS
      () => {
        const elapsed =
        (GLib.get_monotonic_time() - this.animationStart) / 1_000_000;
        // 0 → 1 → 0 over two seconds
        const amount = (Math.sin(elapsed * Math.PI) + 1) / 2;
        const alpha = amount * 0.5;
        button.set_style(
          `background-color: rgba(255, 0, 0, ${alpha});`
        );
        return GLib.SOURCE_CONTINUE;
      }
    );
  }

  stopAnimation(button) {
    if (this.animationSource !== 0) {
      GLib.Source.remove(this.animationSource);
      this.animationSource = 0;
    }
    // Remove the inline style and return to the stylesheet
    button.set_style(null);
  }


  startRecording() {
    if (!this._proxy) {
      console.error('Screencast proxy not initialized');
      return;
    }

    // const template = `/home/eleos/Videos/GameBar/${this._filepath}_%d_%t`;
    const template = `${this._filepath}/${this._fileTemplate}`;
    const options = {
      // TODO create a setting and button
      'draw-cursor': GLib.Variant.new_boolean(false),
      // TODO create a setting
      'framerate': GLib.Variant.new_int32(60),
    };

    this._proxy.call(
      'Screencast',
      GLib.Variant.new('(sa{sv})', [template, options]),
      Gio.DBusCallFlags.NONE,
      -1,
      null,
      (proxy, result) => {
        try {
          let res = proxy.call_finish(result);
          let [success, filenameUsed] = res.recursiveUnpack();

          // If a byte array signature leaks through, forcefully process it using the TextDecoder
          if (filenameUsed instanceof Uint8Array) {
            filenameUsed = new TextDecoder('utf-8').decode(filenameUsed);
          }

          this._recording = success;
          if (success) {
            console.log(`Screencast successfully active. File target: ${filenameUsed}`);
            this.startAnimation(this._recordButton);
          } else {
            console.error('GNOME core rejected the session recording allocation.');
          }
        } catch (error) {
          console.error('Execution fault on Screencast method call:', error);
          this._recording = false;
        }
      }
    );
  }

  stopRecording() {
    if (!this._proxy) {
      console.error('Screencast proxy not initialized');
      return;
    }

    this._proxy.call(
      'StopScreencast',
      null,
      Gio.DBusCallFlags.NONE,
      -1,
      null,
      (proxy, result) => {
        try {
          let res = proxy.call_finish(result);
          let [success] = res.recursiveUnpack();

          if (success) {
            this._recording = false;
            this.stopAnimation(this._recordButton);
            console.log('Screencast successfully closed and written to file.');
          } else {
            console.warn('StopScreencast method processed execution fallback.');
          }
        } catch (error) {
          console.error('Execution fault on StopScreencast method call:', error);
        }
      }
    );
  }

  toggleRecording() {
    if (this._recording) {
      this.stopRecording();
    } else {
      this.startRecording();
    }
  }

  destroy() {
    if (this._heightChangeId && this._addonContainer) {
      this._addonContainer.disconnect(this._heightChangeId);
      this._heightChangeId = null;
    }

    if (this._widthChangeId && this._addonContainer) {
      this._addonContainer.disconnect(this._widthChangeId);
      this._widthChangeId = null;
    }

    if (this._visibilityChangedId && this._overlay) {
      this._overlay.disconnect(this._visibilityChangedId);
      this._visibilityChangedId = null;
    }

    if (this._addonContainer) {
      this._addonContainer.destroy();
      this._addonContainer = null;
    }

    if (this._proxy) {
      // TODO destroy proxy
    }
  }
}
