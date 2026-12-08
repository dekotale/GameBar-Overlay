import Gio from 'gi://Gio';
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Gdk from 'gi://Gdk';
import GLib from 'gi://GLib';

import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import { listGpus, getGpuModel, readFile, resolvePath } from './utils.js';

export default class Preferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings('org.gnome.shell.extensions.gamebar-overlay');
        const prefsCancellable = new Gio.Cancellable();
        window.connect('close-request', () => {
            prefsCancellable.cancel();
            return false;
        });

        // General Page
        const generalPage = new Adw.PreferencesPage({
            title: _('General'),
            icon_name: 'dialog-information-symbolic',
        });
        window.add(generalPage);

        // Appearance Group
        const appearanceGroup = new Adw.PreferencesGroup({
            title: _('Appearance'),
            description: _('Configure the appearance of the extension'),
        });
        generalPage.add(appearanceGroup);

        // Show Indicator
        const showIndicatorRow = new Adw.SwitchRow({
            title: _('Show Indicator'),
            subtitle: _('Shows the GameBar Overlay indicator in the Top-Bar'),
        });
        appearanceGroup.add(showIndicatorRow);
        settings.bind('show-indicator', showIndicatorRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        //Padding

        const overlayPaddingRow = new Adw.SpinRow({
            title: _('Padding'),
            subtitle: _('Space inside the overlay separating addons from screen edges'),
            adjustment: new Gtk.Adjustment({
                lower: 0,
                upper: 512,
                step_increment: 1,
                page_increment: 10,
            }),
        });
        appearanceGroup.add(overlayPaddingRow);
        settings.bind('overlay-padding', overlayPaddingRow, 'value', Gio.SettingsBindFlags.DEFAULT);

        //Background color

        const colorButton = new Gtk.ColorButton();

        colorButton.use_alpha = true;

        const color = new Gdk.RGBA();
        color.parse(settings.get_string('overlay-background-color'));
        colorButton.set_rgba(color);

        colorButton.connect('color-set', () => {
            const newColor = colorButton.get_rgba().to_string();
            settings.set_string('overlay-background-color', newColor);
        });

        const overlayBackgroundColorRow = new Adw.ActionRow({
            title: _('Overlay background color'),
            activatable_widget: colorButton
        });


        overlayBackgroundColorRow.add_suffix(colorButton);
        appearanceGroup.add(overlayBackgroundColorRow);

        // Animations
        const animationValues = ['None', 'Fade', 'Slide'];

        // Enter Animation
        const enterAnimationRow = new Adw.ComboRow({
            title: _('Enter Animation'),
            subtitle: _('Select the animation type to show when opening the overlay'),
            model: new Gtk.StringList({strings: animationValues}),
        });

        if (animationValues.indexOf(settings.get_string("enter-animation")) === -1) {
            settings.set_string("enter-animation", "None");
        }

        enterAnimationRow.set_selected(animationValues.indexOf(settings.get_string("enter-animation")));
        appearanceGroup.add(enterAnimationRow);
        settings.bind('enter-animation', enterAnimationRow, 'selected', Gio.SettingsBindFlags.DEFAULT);

        enterAnimationRow.connect('notify::selected', () => {
            const selectedIndex = enterAnimationRow.selected;
            const selectedValue = enterAnimationRow.model.get_string(selectedIndex);
            settings.set_string('enter-animation', selectedValue);
        });

        // Enter Animation Duration
        const enterAnimationDurationRow = new Adw.SpinRow({
            title: _('Enter Animation Duration'),
            subtitle: _('Duration of the enter animation in milliseconds'),
            adjustment: new Gtk.Adjustment({
                lower: 0,
                upper: 5000,
                step_increment: 50,
                page_increment: 100,
            }),
        });
        appearanceGroup.add(enterAnimationDurationRow);
        settings.bind('enter-animation-duration', enterAnimationDurationRow, 'value', Gio.SettingsBindFlags.DEFAULT);

        // Exit Animation
        const exitAnimationRow = new Adw.ComboRow({
            title: _('Exit Animation'),
            subtitle: _('Select the animation type to show when closing the overlay'),
            model: new Gtk.StringList({strings: animationValues}),
        });

        if (animationValues.indexOf(settings.get_string("exit-animation")) === -1) {
            settings.set_string("exit-animation", "None");
        }

        exitAnimationRow.set_selected(animationValues.indexOf(settings.get_string("exit-animation")));
        appearanceGroup.add(exitAnimationRow);
        settings.bind('exit-animation', exitAnimationRow, 'selected', Gio.SettingsBindFlags.DEFAULT);

        exitAnimationRow.connect('notify::selected', () => {
            const selectedIndex = exitAnimationRow.selected;
            const selectedValue = exitAnimationRow.model.get_string(selectedIndex);
            settings.set_string('exit-animation', selectedValue);
        });

        // Exit Animation Duration
        const exitAnimationDurationRow = new Adw.SpinRow({
            title: _('Exit Animation Duration'),
            subtitle: _('Duration of the exit animation in milliseconds'),
            adjustment: new Gtk.Adjustment({
                lower: 0,
                upper: 5000,
                step_increment: 50,
                page_increment: 100,
            }),
        });
        appearanceGroup.add(exitAnimationDurationRow);
        settings.bind('exit-animation-duration', exitAnimationDurationRow, 'value', Gio.SettingsBindFlags.DEFAULT);



        // Behavior Group
        const behaviorGroup = new Adw.PreferencesGroup({
            title: _('Behavior'),
            description: _('Configure the behavior of the overlay'),
        });
        generalPage.add(behaviorGroup);

        /*
        // Overlay Opening Monitor
        const monitorRow = new Adw.ComboRow({
            title: _('Overlay Opening Monitor'),
            subtitle: _('Select the monitor to open the overlay on'),
            model: new Gtk.StringList({strings: ['Primary', 'Focused']}),
        });
        behaviorGroup.add(monitorRow);
        settings.bind('overlay-opening-monitor', monitorRow, 'selected', Gio.SettingsBindFlags.DEFAULT);

        monitorRow.connect('notify::selected', () => {
            const selectedIndex = monitorRow.selected;
            const selectedValue = monitorRow.model.get_string(selectedIndex);
            settings.set_string('overlay-opening-monitor', selectedValue);
        });*/

        // Close on Empty Area Click
        const emptyAreaCloseRow = new Adw.SwitchRow({
            title: _('Close on Empty Area Click'),
            subtitle: _('Close the overlay by clicking on an empty area'),
        });
        behaviorGroup.add(emptyAreaCloseRow);
        settings.bind('overlay-empty-area-close', emptyAreaCloseRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        //Keybinding group

        const keyBindingGroup = new Adw.PreferencesGroup({
            title: _('Keybinding'),
            description: _('Configure the keybinding of the overlay'),
        });
        generalPage.add(keyBindingGroup);

        //Custom Keyboard keybinding
        const shortcutComboValues = [
            'Super',
            'Shift',
            'Control',
            'Alt'
        ];

        const shortcutCombo = new Adw.ComboRow({
            title: _('First key'),
            model: new Gtk.StringList({strings: shortcutComboValues}),
        });

        shortcutCombo.set_selected(shortcutComboValues.indexOf(settings.get_string("toggle-gamebar-1")));

        keyBindingGroup.add(shortcutCombo);
        settings.bind('toggle-gamebar-1', shortcutCombo, 'selected', Gio.SettingsBindFlags.DEFAULT);

        shortcutCombo.connect('notify::selected', () => {
            const selectedIndex = shortcutCombo.selected;
            const selectedValue = shortcutCombo.model.get_string(selectedIndex);
            settings.set_string('toggle-gamebar-1', selectedValue);
            updateToggleGameBar();
        });

        const shortkeysValues = [
            'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p',
            'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z',
            '1', '2', '3', '4', '5', '6', '7', '8', '9', '0',
            'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12',
            'Escape', 'Tab', 'CapsLock', 'Space',
            'Enter', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown',
            'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Pause', 'ScrollLock'
        ];

        const shortkeys = new Adw.ComboRow({
            title: _('Last key'),
            model: new Gtk.StringList({strings: shortkeysValues}),
        });

        shortkeys.set_selected(shortkeysValues.indexOf(settings.get_string("toggle-gamebar-2")));
        keyBindingGroup.add(shortkeys);
        settings.bind('toggle-gamebar-2', shortkeys, 'selected', Gio.SettingsBindFlags.DEFAULT);

        shortkeys.connect('notify::selected', () => {
            const selectedIndex = shortkeys.selected;
            const selectedValue = shortkeys.model.get_string(selectedIndex);
            settings.set_string('toggle-gamebar-2', selectedValue);
            updateToggleGameBar();
        });


        function updateToggleGameBar() {
            const key1 = settings.get_string('toggle-gamebar-1');
            const key2 = settings.get_string('toggle-gamebar-2');

            const newShortcut = [`<${key1}>${key2}`];

            settings.set_value('toggle-gamebar', new GLib.Variant('as', newShortcut));
        }

        // Clock Addon Page
        const clockPage = new Adw.PreferencesPage({
            title: _('Clock Addon'),
            icon_name: 'preferences-system-time-symbolic',
        });
        window.add(clockPage);

        const clockGroup = new Adw.PreferencesGroup({
            title: _('Clock Settings'),
            description: _('Configure the clock addon'),
        });
        clockPage.add(clockGroup);

        // Clock addon position
        const clockAddonPositionValues = [
            'Top Left', 'Top Center', 'Top Right',
            'Center Left', 'Center Center', 'Center Right',
            'Bottom Left', 'Bottom Center', 'Bottom Right'
        ];

        const clockAddonPosition = new Adw.ComboRow({
            title: _('Position'),
            subtitle: _('Position for the clock in the overlay'),
            model: new Gtk.StringList({strings: clockAddonPositionValues}),
        });

        clockAddonPosition.set_selected(clockAddonPositionValues.indexOf(settings.get_string("clock-addon-position")));

        clockGroup.add(clockAddonPosition);
        settings.bind('clock-addon-position', clockAddonPosition, 'selected', Gio.SettingsBindFlags.DEFAULT);

        clockAddonPosition.connect('notify::selected', () => {
            const selectedIndex = clockAddonPosition.selected;
            const selectedValue = clockAddonPosition.model.get_string(selectedIndex);
            settings.set_string('clock-addon-position', selectedValue);
        });

        // Show Seconds
        const showSecondsRow = new Adw.SwitchRow({
            title: _('Show Seconds'),
            subtitle: _('Show seconds in the clock addon'),
        });
        clockGroup.add(showSecondsRow);
        settings.bind('clock-addon-show-seconds', showSecondsRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        // Font Size
        const fontSizeRow = new Adw.SpinRow({
            title: _('Font Size'),
            subtitle: _('Font size for the clock'),
            adjustment: new Gtk.Adjustment({
                lower: 10,
                upper: 100,
                step_increment: 1,
                page_increment: 10,
            }),
        });
        clockGroup.add(fontSizeRow);
        settings.bind('clock-addon-font-size', fontSizeRow, 'value', Gio.SettingsBindFlags.DEFAULT);

        // Sound Controls Page
        const soundPage = new Adw.PreferencesPage({
            title: _('Sound Controls'),
            icon_name: 'audio-volume-high-symbolic',
        });
        window.add(soundPage);

        const soundGroup = new Adw.PreferencesGroup({
            title: _('Sound Control Settings'),
            description: _('Configure the sound control panel'),
        });
        soundPage.add(soundGroup);

        // Sound addon position
        const soundAddonPositionValues = [
            'Top Left', 'Top Center', 'Top Right',
            'Center Left', 'Center Center', 'Center Right',
            'Bottom Left', 'Bottom Center', 'Bottom Right'
        ];
        const soundAddonPosition = new Adw.ComboRow({
            title: _('Position'),
            subtitle: _('Position for the sound panel in the overlay'),
            model: new Gtk.StringList({strings: soundAddonPositionValues}),
        });

        soundAddonPosition.set_selected(soundAddonPositionValues.indexOf(settings.get_string("sound-addon-position")));

        soundGroup.add(soundAddonPosition);
        settings.bind('sound-addon-position', soundAddonPosition, 'selected', Gio.SettingsBindFlags.DEFAULT);

        soundAddonPosition.connect('notify::selected', () => {
            const selectedIndex = soundAddonPosition.selected;
            const selectedValue = soundAddonPosition.model.get_string(selectedIndex);
            settings.set_string('sound-addon-position', selectedValue);
        });

        // Icon Size
        const iconSizeRow = new Adw.SpinRow({
            title: _('Icon Size'),
            subtitle: _('Icon size for the sound controls'),
            adjustment: new Gtk.Adjustment({
                lower: 16,
                upper: 48,
                step_increment: 1,
                page_increment: 8,
            }),
        });
        soundGroup.add(iconSizeRow);
        settings.bind('sound-controls-icon-size', iconSizeRow, 'value', Gio.SettingsBindFlags.DEFAULT);

        /*// Show App Description
        const showAppDescRow = new Adw.SwitchRow({
            title: _('Show App Description'),
            subtitle: _('Show the description of the output audio stream'),
        });
        soundGroup.add(showAppDescRow);
        settings.bind('sound-controls-show-app-description', showAppDescRow, 'active', Gio.SettingsBindFlags.DEFAULT);
*/

        const soundExperimentalGroup = new Adw.PreferencesGroup({
            title: _('Experimental settings'),
            description: _('These settings are experimental WIP features and may dont work as expected'),
        });
        soundPage.add(soundExperimentalGroup);

        // Icon Type
        const soundIconTypeRowValues = ['Default', 'Symbolic'];
        const soundIconTypeRow = new Adw.ComboRow({
            title: _('Icon Type'),
            subtitle: _('Select the icon type: Default or Symbolic'),
            model: new Gtk.StringList({strings: soundIconTypeRowValues}),
        });

        soundIconTypeRow.set_selected(soundIconTypeRowValues.indexOf(settings.get_string("sound-icon-type")));

        soundExperimentalGroup.add(soundIconTypeRow);
        settings.bind('sound-icon-type', soundIconTypeRow, 'selected', Gio.SettingsBindFlags.DEFAULT);

        soundIconTypeRow.connect('notify::selected', () => {
            const selectedIndex = soundIconTypeRow.selected;
            const selectedValue = soundIconTypeRow.model.get_string(selectedIndex);
            settings.set_string('sound-icon-type', selectedValue);
        });

        // System Monitor addon page
        const monitorPage = new Adw.PreferencesPage({
            title: _('System Monitor'),
            icon_name: 'computer-symbolic',
        });
        window.add(monitorPage);

        const cpuGroup = new Adw.PreferencesGroup({
            title: _('System Monitor Settings'),
            description: _('Configure the System Monitor'),
        });
        monitorPage.add(cpuGroup);

        // CPU addon position
        const cpuAddonPositionValues = [
            'Top Left', 'Top Center', 'Top Right',
            'Center Left', 'Center Center', 'Center Right',
            'Bottom Left', 'Bottom Center', 'Bottom Right'
        ];

        const cpuAddonPosition = new Adw.ComboRow({
            title: _('Position'),
            subtitle: _('Position for the System Monitor in the overlay'),
            model: new Gtk.StringList({strings: cpuAddonPositionValues}),
        });

        cpuAddonPosition.set_selected(cpuAddonPositionValues.indexOf(settings.get_string("cpu-addon-position")));

        cpuGroup.add(cpuAddonPosition);
        settings.bind('cpu-addon-position', cpuAddonPosition, 'selected', Gio.SettingsBindFlags.DEFAULT);

        cpuAddonPosition.connect('notify::selected', () => {
            const selectedIndex = cpuAddonPosition.selected;
            const selectedValue = cpuAddonPosition.model.get_string(selectedIndex);
            settings.set_string('cpu-addon-position', selectedValue);
        });

        // Temperature Unit
        const temperatureUnitValues = ['C', 'F'];
        const temperatureUnitRow = new Adw.ComboRow({
            title: _('Temperature Unit'),
            subtitle: _('Select the temperature unit (Celsius or Fahrenheit)'),
            model: new Gtk.StringList({ strings: temperatureUnitValues }),
        });
        temperatureUnitRow.set_selected(temperatureUnitValues.indexOf(settings.get_string('cpu-temperature-unit')));
        cpuGroup.add(temperatureUnitRow);
        settings.bind('cpu-temperature-unit', temperatureUnitRow, 'selected', Gio.SettingsBindFlags.DEFAULT);

        temperatureUnitRow.connect('notify::selected', () => {
            const selectedIndex = temperatureUnitRow.selected;
            const selectedValue = temperatureUnitRow.model.get_string(selectedIndex);
            settings.set_string('cpu-temperature-unit', selectedValue);
        });

        // GPU settings
        const gpuGroup = new Adw.PreferencesGroup({
            title: _('GPU Settings'),
            description: _('Configure the GPU monitor'),
        });
        monitorPage.add(gpuGroup);

        // Toggle GPU monitoring
        const gpuMonitoringRow = new Adw.SwitchRow({
            title: _('GPU Monitoring'),
            subtitle: _('Toggle GPU stats in the system monitor addon'),
        });

        gpuGroup.add(gpuMonitoringRow);
        settings.bind('gpu-monitoring', gpuMonitoringRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        // GPU selector
        const gpuModel = new Gtk.StringList();
        const gpuList = listGpus();
        gpuList.forEach(([id]) => {
            gpuModel.append(getGpuModel(id));
        });

        const gpuRow = new Adw.ComboRow({
            title: _('GPU'),
            subtitle: _('Select which GPU to monitor'),
            model: gpuModel,
        });

        const currentGpu = settings.get_string('gpu-device');
        const index = gpuList.findIndex(([id]) => id === currentGpu);
        gpuRow.set_selected(index >= 0 ? index : 0);

        gpuRow.connect('notify::selected', () => {
            const selectedIndex = gpuRow.selected;
            const [selectedDevice] = gpuList[selectedIndex];
            settings.set_string('gpu-device', selectedDevice);
        });
        gpuGroup.add(gpuRow);

        // Display a warning if hwdata is missing.
        if (readFile("/usr/share/hwdata/pci.ids") === null) {
            const hwdataRow = new Adw.ActionRow({
                title: _("'hwdata' not installed: can't get GPU name!")
            });

            const box = new Gtk.Box({ orientation: Gtk.Orientation.HORIZONTAL, spacing: 10 });
            const icon = new Gtk.Image({ iconName: "dialog-warning-symbolic" });
            icon.set_margin_end(10);
            box.append(icon);
            hwdataRow.add_prefix(box)
            gpuGroup.add(hwdataRow);
        }

        // Capture (Screencast & Quick Screenshot) Page
        const capturePage = new Adw.PreferencesPage({
            title: _('Capture'),
            icon_name: 'media-record-symbolic',
        });
        window.add(capturePage);

        const captureGeneralGroup = new Adw.PreferencesGroup({
            title: _('Capture Panel'),
            description: _('Configure position and target monitor for recording and screenshots'),
        });
        capturePage.add(captureGeneralGroup);

        const screencastPositionValues = [
            'Top Left', 'Top Center', 'Top Right',
            'Center Left', 'Center Center', 'Center Right',
            'Bottom Left', 'Bottom Center', 'Bottom Right',
        ];
        const screencastPosition = new Adw.ComboRow({
            title: _('Position'),
            subtitle: _('Position for the capture panel in the overlay'),
            model: new Gtk.StringList({ strings: screencastPositionValues }),
        });
        const screencastPositionIndex = screencastPositionValues.indexOf(settings.get_string('screencast-position'));
        screencastPosition.set_selected(screencastPositionIndex >= 0 ? screencastPositionIndex : 7);
        captureGeneralGroup.add(screencastPosition);
        screencastPosition.connect('notify::selected', () => {
            const selectedValue = screencastPosition.model.get_string(screencastPosition.selected);
            settings.set_string('screencast-position', selectedValue);
        });

        // Target monitor selector
        const monitorOptions = [
            { id: 'overlay', label: _('Monitor where overlay opens') },
            { id: 'primary', label: _('Primary monitor') },
        ];
        const gdkDisplay = Gdk.Display.get_default();
        const gdkMonitors = gdkDisplay ? gdkDisplay.get_monitors() : null;
        if (gdkMonitors) {
            const count = gdkMonitors.get_n_items();
            for (let i = 0; i < count; i++) {
                const mon = gdkMonitors.get_item(i);
                const connector = mon.get_connector();
                const model = mon.get_model();
                const geom = mon.get_geometry();
                const id = connector ? `connector:${connector}` : `index:${i}`;
                const nameParts = [model, connector].filter(Boolean);
                const label = nameParts.length > 0
                    ? `${nameParts.join(' - ')} (${geom.width}×${geom.height})`
                    : `${_('Monitor')} ${i + 1} (${geom.width}×${geom.height})`;
                monitorOptions.push({ id, label });
            }
        }

        const currentMonitor = settings.get_string('capture-monitor');
        if (!monitorOptions.some(opt => opt.id === currentMonitor)) {
            const displayId = currentMonitor.replace(/^(connector|index):/, '');
            monitorOptions.push({
                id: currentMonitor,
                label: `${displayId} (${_('Disconnected')})`,
            });
        }

        const captureMonitorRow = new Adw.ComboRow({
            title: _('Target Monitor'),
            subtitle: _('Single monitor to record or capture (never all monitors)'),
            model: new Gtk.StringList({ strings: monitorOptions.map(opt => opt.label) }),
        });
        const monitorSelectedIdx = monitorOptions.findIndex(opt => opt.id === currentMonitor);
        captureMonitorRow.set_selected(monitorSelectedIdx >= 0 ? monitorSelectedIdx : 0);
        captureGeneralGroup.add(captureMonitorRow);
        captureMonitorRow.connect('notify::selected', () => {
            const selectedOption = monitorOptions[captureMonitorRow.selected];
            if (selectedOption) {
                settings.set_string('capture-monitor', selectedOption.id);
            }
        });

        const addFolderChooserAndReset = (entryRow, key, defaultType) => {
            const browseButton = new Gtk.Button({
                icon_name: 'document-open-symbolic',
                valign: Gtk.Align.CENTER,
                tooltip_text: _('Choose folder'),
            });
            browseButton.add_css_class('flat');
            browseButton.connect('clicked', () => {
                const dialog = new Gtk.FileDialog({
                    title: _('Select Directory'),
                    modal: true,
                });
                const initialPath = resolvePath(settings.get_string(key), defaultType);
                if (initialPath) {
                    dialog.set_initial_folder(Gio.File.new_for_path(initialPath));
                }
                dialog.select_folder(window, null, (dlg, result) => {
                    try {
                        const folder = dlg.select_folder_finish(result);
                        const path = folder?.get_path();
                        if (path) {
                            settings.set_string(key, path);
                        }
                    } catch (e) {
                        if (!e.matches(Gtk.DialogError, Gtk.DialogError.DISMISSED)) {
                            console.error('Failed to select folder:', e);
                        }
                    }
                });
            });
            entryRow.add_suffix(browseButton);

            const revertButton = new Gtk.Button({
                icon_name: 'edit-undo-symbolic',
                valign: Gtk.Align.CENTER,
                tooltip_text: _('Reset to default'),
            });
            revertButton.add_css_class('flat');
            revertButton.connect('clicked', () => {
                const defaultValue = settings.get_default_value(key).deepUnpack();
                settings.set_string(key, defaultValue);
            });
            entryRow.add_suffix(revertButton);
        };

        const runPactl = (args) => {
            return new Promise((resolve) => {
                if (!GLib.find_program_in_path('pactl')) {
                    resolve(null);
                    return;
                }
                try {
                    const sub = new Gio.Subprocess({
                        argv: ['pactl', ...args],
                        flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
                    });
                    sub.init(prefsCancellable);
                    sub.communicate_utf8_async(null, prefsCancellable, (proc, res) => {
                        try {
                            const [, stdout] = proc.communicate_utf8_finish(res);
                            resolve(proc.get_successful() ? stdout : null);
                        } catch (_e) {
                            resolve(null);
                        }
                    });
                } catch (_e) {
                    resolve(null);
                }
            });
        };

        const listMicrophones = async () => {
            let defaultSource = await runPactl(['get-default-source']);
            defaultSource = defaultSource ? defaultSource.trim() : '';

            const jsonOut = await runPactl(['-f', 'json', 'list', 'sources']);
            if (jsonOut) {
                try {
                    const parsed = JSON.parse(jsonOut);
                    const mics = parsed
                        .filter(src => {
                            if (!src?.name) return false;
                            if (src.name.endsWith('.monitor')) return false;
                            if (src.properties?.['device.class'] === 'monitor') return false;
                            if (src.monitor_source && src.monitor_source !== 'n/a') return false;
                            return true;
                        })
                        .map(src => ({
                            name: src.name,
                            description: src.description || src.properties?.['node.description'] || src.name,
                        }));
                    return { mics, defaultSource };
                } catch (_e) {
                    // Fallback to text parsing below
                }
            }

            const textOut = await runPactl(['list', 'sources']);
            if (!textOut) {
                return { mics: [], defaultSource };
            }

            const mics = [];
            for (const block of textOut.split(/^Source #\d+/m)) {
                const nameMatch = block.match(/^\s*Name:\s*(.+)$/m);
                if (!nameMatch) continue;
                const name = nameMatch[1].trim();
                const monMatch = block.match(/^\s*Monitor of Sink:\s*(.+)$/m);
                const monitorOf = monMatch ? monMatch[1].trim() : '';
                if (name.endsWith('.monitor') || (monitorOf && monitorOf !== 'n/a')) {
                    continue;
                }
                const descMatch = block.match(/^\s*Description:\s*(.+)$/m);
                mics.push({
                    name,
                    description: descMatch ? descMatch[1].trim() : name,
                });
            }
            return { mics, defaultSource };
        };

        // Screencast Group
        const screencastGroup = new Adw.PreferencesGroup({
            title: _('Screencast'),
            description: _('Configure screen recording behavior and audio capture'),
        });
        capturePage.add(screencastGroup);

        const screencastEnabledRow = new Adw.SwitchRow({
            title: _('Enable Screencast Button'),
            subtitle: _('Show the screen recording button in the overlay'),
        });
        screencastGroup.add(screencastEnabledRow);
        settings.bind('screencast-enabled', screencastEnabledRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        const screencastHideOverlayRow = new Adw.SwitchRow({
            title: _('Hide Overlay on Record'),
            subtitle: _('Immediately hide the overlay when starting a screen recording'),
        });
        screencastGroup.add(screencastHideOverlayRow);
        settings.bind('screencast-hide-overlay', screencastHideOverlayRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        const recordSystemAudioRow = new Adw.SwitchRow({
            title: _('Record System Audio'),
            subtitle: _('Include desktop audio output in screencast recordings'),
        });
        screencastGroup.add(recordSystemAudioRow);
        settings.bind('screencast-record-system-audio', recordSystemAudioRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        const recordMicrophoneRow = new Adw.SwitchRow({
            title: _('Record Microphone'),
            subtitle: _('Include microphone input in screencast recordings'),
        });
        screencastGroup.add(recordMicrophoneRow);
        settings.bind('screencast-record-microphone', recordMicrophoneRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        const savedMic = settings.get_string('screencast-microphone-device');
        let micOptions = [{ name: '', label: _('Default (GNOME)') }];
        if (savedMic) {
            micOptions.push({ name: savedMic, label: savedMic });
        }

        const microphoneDeviceRow = new Adw.ComboRow({
            title: _('Microphone'),
            subtitle: _('Select which microphone to record'),
            model: new Gtk.StringList({ strings: micOptions.map(opt => opt.label) }),
        });
        microphoneDeviceRow.set_selected(savedMic ? 1 : 0);
        screencastGroup.add(microphoneDeviceRow);
        settings.bind('screencast-record-microphone', microphoneDeviceRow, 'sensitive', Gio.SettingsBindFlags.GET);

        let updatingMicModel = false;
        microphoneDeviceRow.connect('notify::selected', () => {
            if (updatingMicModel) {
                return;
            }
            const selectedOption = micOptions[microphoneDeviceRow.selected];
            if (selectedOption) {
                settings.set_string('screencast-microphone-device', selectedOption.name);
            }
        });

        listMicrophones().then(({ mics, defaultSource }) => {
            if (prefsCancellable.is_cancelled()) {
                return;
            }
            const currentSavedMic = settings.get_string('screencast-microphone-device');
            const defaultInfo = mics.find(m => m.name === defaultSource);
            const defaultLabel = defaultInfo
                ? `${_('Default (GNOME)')}: ${defaultInfo.description}`
                : _('Default (GNOME)');

            const nextOptions = [{ name: '', label: defaultLabel }];
            for (const mic of mics) {
                nextOptions.push({ name: mic.name, label: mic.description });
            }
            if (currentSavedMic && !nextOptions.some(opt => opt.name === currentSavedMic)) {
                nextOptions.push({
                    name: currentSavedMic,
                    label: `${currentSavedMic} (${_('Disconnected')})`,
                });
            }

            updatingMicModel = true;
            micOptions = nextOptions;
            microphoneDeviceRow.model = new Gtk.StringList({
                strings: micOptions.map(opt => opt.label),
            });
            const selectedIdx = micOptions.findIndex(opt => opt.name === currentSavedMic);
            microphoneDeviceRow.set_selected(selectedIdx >= 0 ? selectedIdx : 0);
            updatingMicModel = false;
        });

        const screencastDrawCursorRow = new Adw.SwitchRow({
            title: _('Show Cursor'),
            subtitle: _('Include the mouse cursor in screencast recordings'),
        });
        screencastGroup.add(screencastDrawCursorRow);
        settings.bind('screencast-draw-cursor', screencastDrawCursorRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        const screencastFramerateRow = new Adw.SpinRow({
            title: _('Framerate'),
            subtitle: _('Target frames per second for screen recordings'),
            adjustment: new Gtk.Adjustment({
                lower: 15,
                upper: 60,
                step_increment: 5,
                page_increment: 15,
            }),
        });
        screencastGroup.add(screencastFramerateRow);
        settings.bind('screencast-framerate', screencastFramerateRow, 'value', Gio.SettingsBindFlags.DEFAULT);

        const screencastNotifyRow = new Adw.SwitchRow({
            title: _('Show Notification'),
            subtitle: _('Show a native GNOME notification when recording finishes'),
        });
        screencastGroup.add(screencastNotifyRow);
        settings.bind('screencast-notify', screencastNotifyRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        const screencastFilepath = new Adw.EntryRow({
            title: _('Save Directory (empty = system Screencasts folder)'),
        });
        screencastGroup.add(screencastFilepath);
        settings.bind('screencast-filepath', screencastFilepath, 'text', Gio.SettingsBindFlags.DEFAULT);
        addFolderChooserAndReset(screencastFilepath, 'screencast-filepath', 'screencast');

        const screencastFilename = new Adw.EntryRow({
            title: _('Filename Template'),
        });
        screencastGroup.add(screencastFilename);
        settings.bind('screencast-filename-template', screencastFilename, 'text', Gio.SettingsBindFlags.DEFAULT);

        const screencastFilenameRevertButton = new Gtk.Button({
            icon_name: 'edit-undo-symbolic',
            valign: Gtk.Align.CENTER,
            tooltip_text: _('Reset to default'),
        });
        screencastFilenameRevertButton.add_css_class('flat');
        screencastFilenameRevertButton.connect('clicked', () => {
            const defaultValue = settings.get_default_value('screencast-filename-template').deepUnpack();
            settings.set_string('screencast-filename-template', defaultValue);
        });
        screencastFilename.add_suffix(screencastFilenameRevertButton);

        // Quick Screenshot Group
        const screenshotGroup = new Adw.PreferencesGroup({
            title: _('Quick Screenshot'),
            description: _('Configure quick screenshot button behavior'),
        });
        capturePage.add(screenshotGroup);

        const screenshotEnabledRow = new Adw.SwitchRow({
            title: _('Enable Screenshot Button'),
            subtitle: _('Show the quick screenshot button in the overlay'),
        });
        screenshotGroup.add(screenshotEnabledRow);
        settings.bind('screenshot-enabled', screenshotEnabledRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        const screenshotFlashRow = new Adw.SwitchRow({
            title: _('Screen Flash'),
            subtitle: _('Flash the captured monitor when taking a screenshot'),
        });
        screenshotGroup.add(screenshotFlashRow);
        settings.bind('screenshot-flash', screenshotFlashRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        const screenshotSoundRow = new Adw.SwitchRow({
            title: _('Shutter Sound'),
            subtitle: _('Play a camera shutter sound when taking a screenshot'),
        });
        screenshotGroup.add(screenshotSoundRow);
        settings.bind('screenshot-sound', screenshotSoundRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        const screenshotNotifyRow = new Adw.SwitchRow({
            title: _('Show Notification'),
            subtitle: _('Show a native GNOME notification when screenshot is saved'),
        });
        screenshotGroup.add(screenshotNotifyRow);
        settings.bind('screenshot-notify', screenshotNotifyRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        const screenshotFilepath = new Adw.EntryRow({
            title: _('Save Directory (empty = system Screenshots folder)'),
        });
        screenshotGroup.add(screenshotFilepath);
        settings.bind('screenshot-filepath', screenshotFilepath, 'text', Gio.SettingsBindFlags.DEFAULT);
        addFolderChooserAndReset(screenshotFilepath, 'screenshot-filepath', 'screenshot');

        const screenshotFilename = new Adw.EntryRow({
            title: _('Filename Template'),
        });
        screenshotGroup.add(screenshotFilename);
        settings.bind('screenshot-filename-template', screenshotFilename, 'text', Gio.SettingsBindFlags.DEFAULT);

        const screenshotFilenameRevertButton = new Gtk.Button({
            icon_name: 'edit-undo-symbolic',
            valign: Gtk.Align.CENTER,
            tooltip_text: _('Reset to default'),
        });
        screenshotFilenameRevertButton.add_css_class('flat');
        screenshotFilenameRevertButton.connect('clicked', () => {
            const defaultValue = settings.get_default_value('screenshot-filename-template').deepUnpack();
            settings.set_string('screenshot-filename-template', defaultValue);
        });
        screenshotFilename.add_suffix(screenshotFilenameRevertButton);
    }
}