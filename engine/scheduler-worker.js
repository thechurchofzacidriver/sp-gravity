'use strict';
/* SP-GRAVITY — Precision Web Worker Sequencer Clock (zero main-thread jitter) */
let timer = null;
let intervalMs = 20;

self.onmessage = function (e) {
  const msg = e.data || {};
  if (msg.cmd === 'start') {
    if (timer !== null) clearInterval(timer);
    intervalMs = msg.interval || 20;
    timer = setInterval(() => self.postMessage('tick'), intervalMs);
  } else if (msg.cmd === 'stop') {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }
};
