// Dual-Display Bridge supporting:
// 1. Native Android Dual-Screen WebView relay via window.DuoBridge (@JavascriptInterface)
// 2. Desktop two-window testing via BroadcastChannel
// 3. No-op direct mode inside ?display=dual simulator

export class DualDisplayBridge {
  constructor(role, onMessage) {
    this.role = role; // 'dual' | 'top' | 'bottom'
    this.onMessage = onMessage;
    this.channel = null;

    if (this.role === 'top' || this.role === 'bottom') {
      // Receive messages forwarded by Android Kotlin host
      window.__duoBridgeReceive = (raw) => {
        try {
          const msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (msg) this.onMessage?.(msg);
        } catch {
          // ignore malformed bridge message
        }
      };

      // Also support browser BroadcastChannel when opening ?display=top & ?display=bottom tabs
      if (typeof BroadcastChannel !== 'undefined') {
        this.channel = new BroadcastChannel('duo_breaker_dual_display');
        this.channel.onmessage = (ev) => {
          if (ev.data && ev.data.from !== this.role) {
            this.onMessage?.(ev.data);
          }
        };
      }
    }
  }

  send(payload) {
    if (this.role === 'dual') return;
    const msg = { ...payload, from: this.role };
    const json = JSON.stringify(msg);

    if (window.DuoBridge && typeof window.DuoBridge.sendToPeer === 'function') {
      window.DuoBridge.sendToPeer(json);
    } else if (this.channel) {
      this.channel.postMessage(msg);
    }
  }
}
