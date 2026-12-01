import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';


function notify (msg) {
  const systemSource = MessageTray.getSystemSource();
  const notification = new MessageTray.Notification({
    source: MessageTray.getSystemSource(),
      title: _('Test'),
      body: _(msg),
      urgency: MessageTray.Urgency.CRITICAL,
  });
  systemSource.addNotification(notification);
}

export { notify };
