import St from 'gi://St';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import Gettext from 'gettext';
import { gettext as _ } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as Volume from 'resource:///org/gnome/shell/ui/status/volume.js';
import * as ScreenshotUI from 'resource:///org/gnome/shell/ui/screenshot.js';
import { getPositionStyle, resolvePath, expandFilenameTemplate } from '../utils.js';

const shellGettext = Gettext.domain('gnome-shell').gettext.bind(Gettext.domain('gnome-shell'));

const SCREENCAST_BUS_NAME = 'org.gnome.Shell.Screencast';
const SCREENCAST_PATH = '/org/gnome/Shell/Screencast';
const SCREENCAST_INTERFACE = 'org.gnome.Shell.Screencast';

const AUDIO_CAPS = 'audio/x-raw,format=S16LE,layout=interleaved,rate=48000,channels=2';
const MIC_CAPS = 'audio/x-raw,format=S16LE,layout=interleaved,rate=48000,channels=1';
const AUDIO_QUEUE = 'queue max-size-buffers=0 max-size-bytes=0 max-size-time=2000000000 leaky=downstream';
const MUX_QUEUE = 'queue max-size-buffers=0 max-size-bytes=0 max-size-time=3000000000';

const PIPELINE_CONFIGS = [
  {
    id: 'hwenc-dmabuf-h264-vaapi-lp',
    videoElements: ['vapostproc', 'vah264lpenc', 'h264parse', 'mp4mux'],
    videoPipeline: `vapostproc ! vah264lpenc ! ${MUX_QUEUE} ! h264parse ! mp4mux fragment-duration=500 fragment-mode=first-moov-then-finalise name=mux`,
    audioEncoders: [
      { elements: ['fdkaacenc', 'aacparse'], pipeline: `fdkaacenc ! aacparse ! ${MUX_QUEUE}` },
      { elements: ['voaacenc', 'aacparse'], pipeline: `voaacenc ! aacparse ! ${MUX_QUEUE}` },
      { elements: ['avenc_aac', 'aacparse'], pipeline: `avenc_aac ! aacparse ! ${MUX_QUEUE}` },
    ],
    extension: 'mp4',
  },
  {
    id: 'hwenc-dmabuf-h264-vaapi',
    videoElements: ['vapostproc', 'vah264enc', 'h264parse', 'mp4mux'],
    videoPipeline: `vapostproc ! vah264enc ! ${MUX_QUEUE} ! h264parse ! mp4mux fragment-duration=500 fragment-mode=first-moov-then-finalise name=mux`,
    audioEncoders: [
      { elements: ['fdkaacenc', 'aacparse'], pipeline: `fdkaacenc ! aacparse ! ${MUX_QUEUE}` },
      { elements: ['voaacenc', 'aacparse'], pipeline: `voaacenc ! aacparse ! ${MUX_QUEUE}` },
      { elements: ['avenc_aac', 'aacparse'], pipeline: `avenc_aac ! aacparse ! ${MUX_QUEUE}` },
    ],
    extension: 'mp4',
  },
  {
    id: 'swenc-dmabuf-h264-openh264',
    videoElements: ['glupload', 'glcolorconvert', 'gldownload', 'openh264enc', 'h264parse', 'mp4mux'],
    videoPipeline: `glupload ! glcolorconvert ! gldownload ! ${MUX_QUEUE} ! openh264enc deblocking=off background-detection=false complexity=low adaptive-quantization=false qp-max=26 qp-min=26 multi-thread=%T slice-mode=auto ! ${MUX_QUEUE} ! h264parse ! mp4mux fragment-duration=500 fragment-mode=first-moov-then-finalise name=mux`,
    audioEncoders: [
      { elements: ['fdkaacenc', 'aacparse'], pipeline: `fdkaacenc ! aacparse ! ${MUX_QUEUE}` },
      { elements: ['voaacenc', 'aacparse'], pipeline: `voaacenc ! aacparse ! ${MUX_QUEUE}` },
      { elements: ['avenc_aac', 'aacparse'], pipeline: `avenc_aac ! aacparse ! ${MUX_QUEUE}` },
    ],
    extension: 'mp4',
  },
  {
    id: 'swenc-dmabuf-vp8-vp8enc',
    videoElements: ['glupload', 'glcolorconvert', 'gldownload', 'vp8enc', 'webmmux'],
    videoPipeline: `glupload ! glcolorconvert ! gldownload ! ${MUX_QUEUE} ! vp8enc cpu-used=16 max-quantizer=17 deadline=1 keyframe-mode=disabled threads=%T static-threshold=1000 buffer-size=20000 ! ${MUX_QUEUE} ! webmmux name=mux`,
    audioEncoders: [
      { elements: ['opusenc'], pipeline: `opusenc ! ${MUX_QUEUE}` },
      { elements: ['vorbisenc'], pipeline: `vorbisenc ! ${MUX_QUEUE}` },
    ],
    extension: 'webm',
  },
  {
    id: 'swenc-memfd-vp8-vp8enc',
    videoElements: ['videoconvert', 'videoscale', 'vp8enc', 'webmmux'],
    videoPipeline: `videoconvert chroma-mode=none dither=none matrix-mode=output-only n-threads=%T ! videoscale ! ${MUX_QUEUE} ! vp8enc cpu-used=16 max-quantizer=17 deadline=1 keyframe-mode=disabled threads=%T static-threshold=1000 buffer-size=20000 ! ${MUX_QUEUE} ! webmmux name=mux`,
    audioEncoders: [
      { elements: ['opusenc'], pipeline: `opusenc ! ${MUX_QUEUE}` },
      { elements: ['vorbisenc'], pipeline: `vorbisenc ! ${MUX_QUEUE}` },
    ],
    extension: 'webm',
  },
];

export class Screencast {
  constructor(overlay, primaryMonitor, extensionPath, hideOverlayForCapture) {
    this._overlay = overlay;
    this._primaryMonitor = primaryMonitor;
    this._extensionPath = extensionPath;
    this._hideOverlayForCapture = hideOverlayForCapture;

    this._widthChangeId = null;
    this._heightChangeId = null;
    this._recordClickedId = null;
    this._screenshotClickedId = null;
    this._proxyNameOwnerId = null;
    this._proxySignalId = null;
    this._widthIdleId = null;
    this._heightIdleId = null;
    this._captureLaterId = null;

    this._addonContainer = null;
    this._recordButton = null;
    this._screenshotButton = null;
    this._flashWidget = null;

    this._recording = false;
    this._pendingStart = false;
    this._pendingStop = false;
    this._pendingScreenshot = false;
    this._proxy = null;
    this._cancellable = null;
    this._animationSource = null;
    this._animationStart = 0;

    this._recordingFile = null;
    this._recordingExtension = null;
    this._availablePipelines = null;
    this._pipelineProbePromise = null;

    this._position = 'Bottom Center';
    this._captureMonitor = 'overlay';

    this._screencastEnabled = true;
    this._filepath = resolvePath('', 'screencast');
    this._fileTemplate = 'GameBar_%d_%t';
    this._framerate = 60;
    this._drawCursor = false;
    this._hideOverlayOnRecord = true;
    this._recordSystemAudio = true;
    this._recordMicrophone = false;
    this._microphoneDevice = '';
    this._screencastNotify = true;

    this._screenshotEnabled = true;
    this._screenshotFilepath = resolvePath('', 'screenshot');
    this._screenshotFileTemplate = 'GameBar_%d_%t';
    this._screenshotFlash = true;
    this._screenshotSound = true;
    this._screenshotNotify = true;

    this._createScreencastWidget();
  }

  _createButtonIcon(filename, fallbackIconName) {
    const iconPath = `${this._extensionPath}/icons/${filename}`;
    const iconFile = Gio.File.new_for_path(iconPath);
    if (iconFile.query_exists(null)) {
      return new St.Icon({
        gicon: Gio.FileIcon.new(iconFile),
        icon_size: 48,
      });
    }
    return new St.Icon({
      icon_name: fallbackIconName,
      icon_size: 32,
    });
  }

  _createScreencastWidget() {
    this._addonContainer = new St.Widget({
      style_class: 'gamebar-screencast-layout-container',
      reactive: true,
      layout_manager: new Clutter.BoxLayout({
        orientation: Clutter.Orientation.HORIZONTAL,
        spacing: 12,
      }),
    });
    this._overlay.add_child(this._addonContainer);

    this._widthChangeId = this._addonContainer.connect('notify::width', () => {
      if (this._widthIdleId) {
        GLib.Source.remove(this._widthIdleId);
        this._widthIdleId = null;
      }
      this._widthIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
        this._widthIdleId = null;
        this.set_addon_position();
        return GLib.SOURCE_REMOVE;
      });
    });

    this._heightChangeId = this._addonContainer.connect('notify::height', () => {
      if (this._heightIdleId) {
        GLib.Source.remove(this._heightIdleId);
        this._heightIdleId = null;
      }
      this._heightIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
        this._heightIdleId = null;
        this.set_addon_position();
        return GLib.SOURCE_REMOVE;
      });
    });

    this._recordButton = new St.Button({
      style_class: 'gamebar-screencast-record-button',
      child: this._createButtonIcon('gamebar-record-button.svg', 'media-record-symbolic'),
      reactive: true,
      can_focus: true,
      track_hover: true,
    });
    this._recordClickedId = this._recordButton.connect('clicked', this.toggleRecording.bind(this));
    this._addonContainer.add_child(this._recordButton);

    this._screenshotButton = new St.Button({
      style_class: 'gamebar-screencast-snapshot-button',
      child: this._createButtonIcon('gamebar-snapshot-button.svg', 'camera-photo-symbolic'),
      reactive: true,
      can_focus: true,
      track_hover: true,
    });
    this._screenshotClickedId = this._screenshotButton.connect('clicked', () => {
      this.takeScreenshot().catch(error => {
        console.error('Failed to capture screenshot:', error);
      });
    });
    this._addonContainer.add_child(this._screenshotButton);

    this._cancellable = new Gio.Cancellable();
    this._initProxy();
    this._pipelineProbePromise = this._initPipelineConfigs(this._cancellable);
  }

  _disconnectProxy() {
    if (this._proxyNameOwnerId && this._proxy) {
      this._proxy.disconnect(this._proxyNameOwnerId);
      this._proxyNameOwnerId = null;
    }
    if (this._proxySignalId && this._proxy) {
      this._proxy.disconnect(this._proxySignalId);
      this._proxySignalId = null;
    }
    this._proxy = null;
  }

  _initProxy() {
    this._disconnectProxy();
    const cancellable = this._cancellable;
    if (!cancellable || cancellable.is_cancelled()) {
      return;
    }

    Gio.DBusProxy.new(
        Gio.DBus.session,
        Gio.DBusProxyFlags.NONE,
        null,
        SCREENCAST_BUS_NAME,
        SCREENCAST_PATH,
        SCREENCAST_INTERFACE,
        cancellable,
        (_object, result) => {
          if (cancellable.is_cancelled()) {
            return;
          }
          try {
            this._proxy = Gio.DBusProxy.new_finish(result);
            this._proxyNameOwnerId = this._proxy.connect('notify::g-name-owner', () => {
              if (this._recording && !this._proxy.g_name_owner) {
                this._recording = false;
                this._pendingStop = false;
                this._recordingFile = null;
                this._recordingExtension = null;
                this.stopAnimation(this._recordButton);
              }
            });
            this._proxySignalId = this._proxy.connect('g-signal', (_proxy, _sender, signalName, params) => {
              if (signalName === 'Error' && this._recording) {
                const [msg] = params.deepUnpack();
                console.error('Screencast service error:', msg);
                this._recording = false;
                this._pendingStop = false;
                this._recordingFile = null;
                this._recordingExtension = null;
                this.stopAnimation(this._recordButton);
              }
            });
          } catch (error) {
            console.error('Failed to link screencast pipeline proxy:', error);
            this._proxy = null;
          }
        }
    );
  }

  async _checkGstElement(element, cache, cancellable) {
    if (cache.has(element)) {
      return cache.get(element);
    }
    const promise = new Promise((resolve) => {
      try {
        const sub = new Gio.Subprocess({
          argv: ['gst-inspect-1.0', '--exists', element],
          flags: Gio.SubprocessFlags.NONE,
        });
        sub.init(cancellable);
        sub.wait_async(cancellable, (src, result) => {
          try {
            src.wait_finish(result);
            resolve(src.get_successful());
          } catch (_e) {
            resolve(false);
          }
        });
      } catch (_e) {
        resolve(false);
      }
    });
    cache.set(element, promise);
    return promise;
  }

  async _initPipelineConfigs(cancellable) {
    if (!GLib.find_program_in_path('gst-inspect-1.0')) {
      this._availablePipelines = PIPELINE_CONFIGS.map(cfg => ({
        videoPipeline: cfg.videoPipeline,
        audioPipeline: cfg.audioEncoders[0].pipeline,
        extension: cfg.extension,
      }));
      return;
    }

    const cache = new Map();
    const baseAudioOk = await Promise.all([
      this._checkGstElement('pulsesrc', cache, cancellable),
      this._checkGstElement('audioconvert', cache, cancellable),
      this._checkGstElement('audioresample', cache, cancellable),
      this._checkGstElement('audiorate', cache, cancellable),
      this._checkGstElement('volume', cache, cancellable),
      this._checkGstElement('audiomixer', cache, cancellable),
    ]);

    if (cancellable.is_cancelled() || !baseAudioOk.every(Boolean)) {
      this._availablePipelines = [];
      return;
    }

    const validConfigs = [];
    for (const cfg of PIPELINE_CONFIGS) {
      const videoChecks = await Promise.all(
          cfg.videoElements.map(el => this._checkGstElement(el, cache, cancellable))
      );
      if (cancellable.is_cancelled()) {
        return;
      }
      if (!videoChecks.every(Boolean)) {
        continue;
      }

      let audioEncoder = null;
      for (const candidate of cfg.audioEncoders) {
        const encChecks = await Promise.all(
            candidate.elements.map(el => this._checkGstElement(el, cache, cancellable))
        );
        if (encChecks.every(Boolean)) {
          audioEncoder = candidate.pipeline;
          break;
        }
      }
      if (cancellable.is_cancelled()) {
        return;
      }
      if (audioEncoder) {
        validConfigs.push({
          videoPipeline: cfg.videoPipeline,
          audioPipeline: audioEncoder,
          extension: cfg.extension,
        });
      }
    }

    this._availablePipelines = validConfigs;
  }

  _getTargetMonitor() {
    const monitors = Main.layoutManager.monitors || [];

    if (this._captureMonitor === 'primary') {
      return Main.layoutManager.primaryMonitor || this._primaryMonitor || monitors[0] || null;
    }

    if (this._captureMonitor && this._captureMonitor.startsWith('connector:')) {
      const connector = this._captureMonitor.slice('connector:'.length);
      const monitorManager = global.backend?.get_monitor_manager?.() ?? Meta.MonitorManager.get?.();
      const idx = monitorManager ? monitorManager.get_monitor_for_connector(connector) : -1;
      if (idx >= 0 && monitors[idx]) {
        return monitors[idx];
      }
    } else if (this._captureMonitor && this._captureMonitor.startsWith('index:')) {
      const idx = Number.parseInt(this._captureMonitor.slice('index:'.length), 10);
      if (Number.isInteger(idx) && idx >= 0 && monitors[idx]) {
        return monitors[idx];
      }
    }

    const overlayMonitor = Main.layoutManager.findMonitorForActor?.(this._overlay);
    return overlayMonitor || Main.layoutManager.primaryMonitor || this._primaryMonitor || monitors[0] || null;
  }

  _buildAudioSourceSegment() {
    const mixer = Volume.getMixerControl();
    if (!mixer) {
      return null;
    }

    const sources = [];
    if (this._recordSystemAudio) {
      const defaultSink = mixer.get_default_sink();
      const sinkName = defaultSink?.get_name();
      if (sinkName) {
        sources.push({
          isMonitor: true,
          branch: `pulsesrc device="${sinkName}.monitor" provide-clock=false slave-method=1 do-timestamp=true buffer-time=200000 latency-time=20000 ! audioconvert ! audioresample ! ${AUDIO_CAPS} ! audiorate tolerance=20000000`,
        });
      }
    }

    if (this._recordMicrophone) {
      let micName = null;
      if (this._microphoneDevice) {
        const availableSources = mixer.get_sources ? mixer.get_sources() : [];
        const matched = availableSources.find(s => s.get_name() === this._microphoneDevice);
        if (matched && !matched.get_name().endsWith('.monitor')) {
          micName = matched.get_name();
        } else {
          console.warn(`Selected microphone "${this._microphoneDevice}" is unavailable, falling back to default.`);
        }
      }

      if (!micName) {
        const defaultSource = mixer.get_default_source();
        const defaultName = defaultSource?.get_name();
        if (defaultName && !defaultName.endsWith('.monitor')) {
          micName = defaultName;
        }
      }

      if (micName) {
        sources.push({
          isMonitor: false,
          branch: `pulsesrc device="${micName}" provide-clock=false slave-method=1 do-timestamp=true buffer-time=200000 latency-time=20000 ! audioconvert ! audioresample ! ${MIC_CAPS} ! audiorate tolerance=20000000 ! audioconvert ! ${AUDIO_CAPS}`,
        });
      }
    }

    return sources;
  }

  _buildPipelineString(config, audioSources, audioPipeline) {
    if (!audioSources || audioSources.length === 0) {
      return config.videoPipeline;
    }

    if (audioSources.length === 1) {
      return `${config.videoPipeline} ${audioSources[0].branch} ! ${AUDIO_QUEUE} ! audioconvert ! ${audioPipeline} ! mux. mux.`;
    }

    const src0 = audioSources[0].isMonitor
        ? `${audioSources[0].branch} ! volume volume=0.6`
        : audioSources[0].branch;
    const src1 = audioSources[1].isMonitor
        ? `${audioSources[1].branch} ! volume volume=0.6`
        : audioSources[1].branch;

    return `${config.videoPipeline} ${src0} ! ${AUDIO_QUEUE} ! audiomixer name=audiomix latency=100000000 ignore-inactive-pads=true start-time-selection=first ! ${AUDIO_CAPS} ! audioconvert ! ${audioPipeline} ! mux. ${src1} ! ${AUDIO_QUEUE} ! audiomix. mux.`;
  }

  set_addon_position() {
    if (!this._addonContainer) {
      return;
    }
    let position_style = getPositionStyle(this._primaryMonitor, this._position, this._addonContainer);
    this._addonContainer.set_position(position_style.x, position_style.y);
  }

  _updateSettings(settings) {
    this._position = settings.get_string('screencast-position');
    this._captureMonitor = settings.get_string('capture-monitor');

    this._screencastEnabled = settings.get_boolean('screencast-enabled');
    this._filepath = resolvePath(settings.get_string('screencast-filepath'), 'screencast');
    this._fileTemplate = settings.get_string('screencast-filename-template');
    this._framerate = settings.get_int('screencast-framerate');
    this._drawCursor = settings.get_boolean('screencast-draw-cursor');
    this._hideOverlayOnRecord = settings.get_boolean('screencast-hide-overlay');
    this._recordSystemAudio = settings.get_boolean('screencast-record-system-audio');
    this._recordMicrophone = settings.get_boolean('screencast-record-microphone');
    this._microphoneDevice = settings.get_string('screencast-microphone-device');
    this._screencastNotify = settings.get_boolean('screencast-notify');

    this._screenshotEnabled = settings.get_boolean('screenshot-enabled');
    this._screenshotFilepath = resolvePath(settings.get_string('screenshot-filepath'), 'screenshot');
    this._screenshotFileTemplate = settings.get_string('screenshot-filename-template');
    this._screenshotFlash = settings.get_boolean('screenshot-flash');
    this._screenshotSound = settings.get_boolean('screenshot-sound');
    this._screenshotNotify = settings.get_boolean('screenshot-notify');

    if (this._recordButton) {
      this._recordButton.visible = this._screencastEnabled || this._recording;
    }
    if (this._screenshotButton) {
      this._screenshotButton.visible = this._screenshotEnabled;
    }
    if (this._addonContainer) {
      this._addonContainer.visible = this._screencastEnabled || this._screenshotEnabled || this._recording;
    }

    this.set_addon_position();
  }

  startAnimation(button) {
    this.stopAnimation(button);
    if (!button) {
      return;
    }
    button.add_style_class_name('recording');
    this._animationStart = GLib.get_monotonic_time();
    this._animationSource = GLib.timeout_add(
        GLib.PRIORITY_DEFAULT,
        50,
        () => {
          const elapsed = (GLib.get_monotonic_time() - this._animationStart) / 1_000_000;
          const amount = (Math.sin(elapsed * Math.PI) + 1) / 2;
          const opacity = Math.round(130 + amount * 125);
          button.child?.set_opacity(opacity);
          return GLib.SOURCE_CONTINUE;
        }
    );
  }

  stopAnimation(button) {
    if (this._animationSource) {
      GLib.Source.remove(this._animationSource);
      this._animationSource = null;
    }
    if (button) {
      button.remove_style_class_name('recording');
      button.child?.set_opacity(255);
    }
  }

  _callScreencastArea(monitor, template, options, cancellable) {
    return new Promise((resolve, reject) => {
      this._proxy.call(
          'ScreencastArea',
          GLib.Variant.new('(iiiisa{sv})', [
            monitor.x,
            monitor.y,
            monitor.width,
            monitor.height,
            template,
            options,
          ]),
          Gio.DBusCallFlags.NONE,
          -1,
          cancellable,
          (proxy, result) => {
            if (cancellable.is_cancelled()) {
              resolve([false, null]);
              return;
            }
            try {
              const res = proxy.call_finish(result);
              let [success, filenameUsed] = res.recursiveUnpack();
              if (filenameUsed instanceof Uint8Array) {
                filenameUsed = new TextDecoder('utf-8').decode(filenameUsed);
              }
              resolve([success, filenameUsed]);
            } catch (error) {
              reject(error);
            }
          }
      );
    });
  }

  async startRecording() {
    if (!this._proxy || this._pendingStart || this._pendingStop || this._recording) {
      return;
    }

    const monitor = this._getTargetMonitor();
    if (!monitor) {
      console.error('No monitor available for screencast recording.');
      return;
    }

    const dir = this._filepath || resolvePath('', 'screencast');
    const fileTemplate = (this._fileTemplate && this._fileTemplate.trim()) || 'GameBar_%d_%t';
    if (GLib.mkdir_with_parents(dir, 0o755) === -1) {
      console.error(`Failed to create screencast directory: ${dir}`);
      return;
    }

    const template = GLib.build_filenamev([dir, fileTemplate]);
    this._pendingStart = true;
    const cancellable = this._cancellable;

    try {
      if (this._hideOverlayOnRecord && this._hideOverlayForCapture) {
        this._hideOverlayForCapture();
        await this._waitForRepaint();
        if (cancellable.is_cancelled()) {
          return;
        }
      }

      if (this._pipelineProbePromise) {
        await this._pipelineProbePromise;
        if (cancellable.is_cancelled()) {
          return;
        }
      }

      const wantAudio = this._recordSystemAudio || this._recordMicrophone;
      const audioSources = wantAudio ? this._buildAudioSourceSegment() : null;
      const configs = (wantAudio && audioSources && audioSources.length > 0 && this._availablePipelines)
          ? this._availablePipelines
          : [];

      let started = false;
      let filenameUsed = null;
      let selectedExtension = null;

      for (const config of configs) {
        const options = {
          'draw-cursor': GLib.Variant.new_boolean(this._drawCursor),
          'framerate': GLib.Variant.new_int32(this._framerate),
          'pipeline': GLib.Variant.new_string(
              this._buildPipelineString(config, audioSources, config.audioPipeline)
          ),
        };
        try {
          const [success, file] = await this._callScreencastArea(monitor, template, options, cancellable);
          if (cancellable.is_cancelled()) {
            return;
          }
          if (success) {
            started = true;
            filenameUsed = file;
            selectedExtension = config.extension;
            break;
          }
        } catch (error) {
          console.warn('Screencast audio pipeline failed, trying next fallback:', error.message);
        }
      }

      if (!started) {
        const fallbackOptions = {
          'draw-cursor': GLib.Variant.new_boolean(this._drawCursor),
          'framerate': GLib.Variant.new_int32(this._framerate),
        };
        const [success, file] = await this._callScreencastArea(monitor, template, fallbackOptions, cancellable);
        if (cancellable.is_cancelled()) {
          return;
        }
        started = success;
        filenameUsed = file;
        selectedExtension = null;
      }

      this._recording = started;
      if (started) {
        this._recordingFile = filenameUsed;
        this._recordingExtension = selectedExtension;
        this.startAnimation(this._recordButton);
      } else {
        this._recordingFile = null;
        this._recordingExtension = null;
        console.error('GNOME Screencast rejected the recording request.');
      }
    } catch (error) {
      if (!cancellable.is_cancelled()) {
        console.error('Execution fault on ScreencastArea method call:', error);
      }
      this._recording = false;
      this._recordingFile = null;
      this._recordingExtension = null;
    } finally {
      this._pendingStart = false;
    }
  }

  _finalizeRecordedFilePath(filepath, targetExtension) {
    if (!filepath || !targetExtension) {
      return filepath;
    }
    if (filepath.endsWith(`.${targetExtension}`)) {
      return filepath;
    }

    const lastDot = filepath.lastIndexOf('.');
    const stem = lastDot !== -1 ? filepath.slice(0, lastDot) : filepath;
    let newPath = `${stem}.${targetExtension}`;
    let counter = 1;
    while (Gio.File.new_for_path(newPath).query_exists(null)) {
      newPath = `${stem}_${counter}.${targetExtension}`;
      counter++;
    }

    try {
      const srcFile = Gio.File.new_for_path(filepath);
      const dstFile = Gio.File.new_for_path(newPath);
      srcFile.move(dstFile, Gio.FileCopyFlags.NONE, null, null);
      return newPath;
    } catch (error) {
      console.warn('Failed to rename screencast output extension:', error.message);
      return filepath;
    }
  }

  stopRecording() {
    if (!this._proxy || this._pendingStop) {
      return;
    }

    this._pendingStop = true;
    this.stopAnimation(this._recordButton);
    this._recordButton?.child?.set_opacity(140);

    const cancellable = this._cancellable;
    const recordedFile = this._recordingFile;
    const recordedExt = this._recordingExtension;

    this._proxy.call(
        'StopScreencast',
        null,
        Gio.DBusCallFlags.NONE,
        15000,
        cancellable,
        (proxy, result) => {
          if (cancellable.is_cancelled()) {
            return;
          }
          this._pendingStop = false;
          this._recordButton?.child?.set_opacity(255);

          let stoppedOk = false;
          let failedWithError = false;
          try {
            let res = proxy.call_finish(result);
            let [success] = res.recursiveUnpack();
            stoppedOk = Boolean(success);
            if (!stoppedOk) {
              console.warn('StopScreencast returned false.');
            }
          } catch (error) {
            failedWithError = true;
            console.error('Execution fault on StopScreencast method call:', error);
          }

          this._recording = false;
          this._recordingFile = null;
          this._recordingExtension = null;

          if (this._recordButton) {
            this._recordButton.visible = this._screencastEnabled;
          }
          if (this._addonContainer) {
            this._addonContainer.visible = this._screencastEnabled || this._screenshotEnabled;
          }

          if (failedWithError) {
            this._initProxy();
          }

          if (stoppedOk && recordedFile) {
            const finalPath = this._finalizeRecordedFilePath(recordedFile, recordedExt);
            if (this._screencastNotify && finalPath && Gio.File.new_for_path(finalPath).query_exists(null)) {
              this._showCaptureNotification(finalPath, true);
            }
          }
        }
    );
  }

  toggleRecording() {
    if (this._recording) {
      this.stopRecording();
    } else {
      this.startRecording().catch(error => {
        console.error('Failed to start recording:', error);
      });
    }
  }

  _waitForRepaint() {
    return new Promise((resolve) => {
      const useCompositorLaters = typeof global.compositor?.get_laters === 'function';
      if (useCompositorLaters) {
        const laters = global.compositor.get_laters();
        this._captureLaterId = laters.add(Meta.LaterType.IDLE, () => {
          this._captureLaterId = null;
          resolve();
          return GLib.SOURCE_REMOVE;
        });
      } else {
        this._captureLaterId = Meta.later_add(Meta.LaterType.IDLE, () => {
          this._captureLaterId = null;
          resolve();
          return GLib.SOURCE_REMOVE;
        });
      }
    });
  }

  _buildScreenshotPath(dir) {
    const baseName = expandFilenameTemplate(this._screenshotFileTemplate);
    const cleanName = baseName.replace(/[\\/]/g, '_');
    const stem = cleanName.toLowerCase().endsWith('.png')
        ? cleanName.slice(0, -4)
        : cleanName;

    let path = GLib.build_filenamev([dir, `${stem}.png`]);
    let counter = 1;
    while (Gio.File.new_for_path(path).query_exists(null)) {
      path = GLib.build_filenamev([dir, `${stem}_${counter}.png`]);
      counter++;
    }
    return path;
  }

  _flashMonitor(monitor) {
    if (this._flashWidget) {
      this._flashWidget.destroy();
      this._flashWidget = null;
    }

    const flash = new St.Widget({
      style_class: 'gamebar-capture-flash',
      x: monitor.x,
      y: monitor.y,
      width: monitor.width,
      height: monitor.height,
      reactive: false,
    });
    this._flashWidget = flash;

    Main.uiGroup.add_child(flash);
    Main.uiGroup.set_child_above_sibling(flash, null);

    flash.ease({
      opacity: 0,
      duration: 250,
      mode: Clutter.AnimationMode.EASE_OUT_QUAD,
      onComplete: () => {
        if (this._flashWidget === flash) {
          this._flashWidget = null;
        }
        flash.destroy();
      },
    });
  }

  async takeScreenshot() {
    if (this._pendingScreenshot) {
      return;
    }

    const monitor = this._getTargetMonitor();
    if (!monitor) {
      console.error('No monitor available for screenshot capture.');
      return;
    }

    const dir = this._screenshotFilepath || resolvePath('', 'screenshot');
    if (GLib.mkdir_with_parents(dir, 0o755) === -1) {
      console.error(`Failed to create screenshot directory: ${dir}`);
      return;
    }

    const outputPath = this._buildScreenshotPath(dir);
    const file = Gio.File.new_for_path(outputPath);
    const cancellable = this._cancellable;
    this._pendingScreenshot = true;

    let stream = null;
    try {
      if (this._hideOverlayForCapture) {
        this._hideOverlayForCapture();
      }

      await this._waitForRepaint();
      if (cancellable.is_cancelled()) {
        return;
      }

      stream = file.replace(null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, cancellable);
      await new Promise((resolve, reject) => {
        const shooter = new Shell.Screenshot();
        shooter.screenshot_area(
            monitor.x,
            monitor.y,
            monitor.width,
            monitor.height,
            stream,
            (source, result) => {
              try {
                source.screenshot_area_finish(result);
                resolve();
              } catch (error) {
                reject(error);
              }
            }
        );
      });

      stream.close(null);
      stream = null;

      if (cancellable.is_cancelled()) {
        return;
      }

      if (this._screenshotSound) {
        global.display.get_sound_player().play_from_theme('screen-capture', _('Screenshot taken'), null);
      }

      if (this._screenshotFlash) {
        this._flashMonitor(monitor);
      }

      if (this._screenshotNotify) {
        this._showCaptureNotification(outputPath, false);
      }
    } catch (error) {
      if (stream) {
        try {
          stream.close(null);
        } catch (_e) {
          // Ignore close errors on failed capture
        }
      }
      try {
        file.delete(null);
      } catch (_e) {
        // Ignore cleanup if file wasn't created
      }
      if (!cancellable.is_cancelled()) {
        console.error('Screenshot capture failed:', error);
      }
    } finally {
      this._pendingScreenshot = false;
    }
  }

  _showCaptureNotification(filePath, isVideo) {
    const file = Gio.File.new_for_path(filePath);
    const uri = file.get_uri();

    const useScreenshotSource = typeof ScreenshotUI.getScreenshotNotificationSource === 'function';
    const source = useScreenshotSource
        ? ScreenshotUI.getScreenshotNotificationSource()
        : MessageTray.getSystemSource();

    const title = isVideo
        ? shellGettext('Screencast recorded')
        : shellGettext('Screenshot captured');
    const body = isVideo
        ? shellGettext('Click here to view the video.')
        : _('Click here to view the screenshot.');

    const notificationParams = {
      source,
      title,
      body,
      urgency: MessageTray.Urgency.NORMAL,
    };

    if (!isVideo) {
      notificationParams.gicon = new Gio.FileIcon({ file });
    } else if (!useScreenshotSource) {
      notificationParams.iconName = 'screencast-recorded-symbolic';
    }

    const notification = new MessageTray.Notification(notificationParams);
    notification.connect('activated', () => {
      Gio.AppInfo.launch_default_for_uri_async(uri, null, null, null);
    });

    notification.addAction(shellGettext('Show in Files'), () => {
      Gio.DBus.session.call(
          'org.freedesktop.FileManager1',
          '/org/freedesktop/FileManager1',
          'org.freedesktop.FileManager1',
          'ShowItems',
          new GLib.Variant('(ass)', [[uri], '']),
          null,
          Gio.DBusCallFlags.NONE,
          -1,
          null,
          (conn, res) => {
            try {
              conn.call_finish(res);
            } catch (_e) {
              const parent = file.get_parent();
              if (parent) {
                Gio.AppInfo.launch_default_for_uri_async(parent.get_uri(), null, null, null);
              }
            }
          }
      );
    });

    source.addNotification(notification);
  }

  destroy() {
    this.stopAnimation(this._recordButton);

    if (this._recording && this._proxy) {
      this._proxy.call('StopScreencast', null, Gio.DBusCallFlags.NONE, -1, null, null);
      this._recording = false;
    }
    this._recordingFile = null;
    this._recordingExtension = null;

    if (this._cancellable) {
      this._cancellable.cancel();
      this._cancellable = null;
    }

    if (this._captureLaterId) {
      if (typeof global.compositor?.get_laters === 'function') {
        global.compositor.get_laters().remove(this._captureLaterId);
      } else {
        Meta.later_remove(this._captureLaterId);
      }
      this._captureLaterId = null;
    }

    if (this._flashWidget) {
      this._flashWidget.destroy();
      this._flashWidget = null;
    }

    if (this._widthIdleId) {
      GLib.Source.remove(this._widthIdleId);
      this._widthIdleId = null;
    }

    if (this._heightIdleId) {
      GLib.Source.remove(this._heightIdleId);
      this._heightIdleId = null;
    }

    this._disconnectProxy();

    if (this._recordClickedId && this._recordButton) {
      this._recordButton.disconnect(this._recordClickedId);
      this._recordClickedId = null;
    }

    if (this._screenshotClickedId && this._screenshotButton) {
      this._screenshotButton.disconnect(this._screenshotClickedId);
      this._screenshotClickedId = null;
    }

    if (this._heightChangeId && this._addonContainer) {
      this._addonContainer.disconnect(this._heightChangeId);
      this._heightChangeId = null;
    }

    if (this._widthChangeId && this._addonContainer) {
      this._addonContainer.disconnect(this._widthChangeId);
      this._widthChangeId = null;
    }

    if (this._addonContainer) {
      this._addonContainer.destroy();
      this._addonContainer = null;
    }

    this._recordButton = null;
    this._screenshotButton = null;
  }
}