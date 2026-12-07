/** Live "something changed" signal from Digital Target (Supabase Realtime, Phoenix protocol).
 *  The signal carries no data: when it arrives the software asks the server itself (signed + verified) for the new licence / theme / modules.
 *  Everything works without it (the normal timer still syncs), so being offline is simply ignored. */
export interface RtOpts {
  url: string; key: string;
  topics: () => string[];                       // evaluated on every (re)connect and once a minute
  onNudge: (kind: string) => void;
  WS?: typeof WebSocket; log?: (m: string) => void;
}
export interface Rt { stop(): void; connected(): boolean }

export function startRealtime(o: RtOpts): Rt {
  const WS = o.WS ?? (globalThis as { WebSocket?: typeof WebSocket }).WebSocket;
  if (!WS || !o.key || !o.url) return { stop() {}, connected: () => false };
  const WSC: typeof WebSocket = WS;
  const log = o.log ?? (() => {}); const endpoint = `${o.url.replace(/^http/i, 'ws').replace(/\/$/, '')}/realtime/v1/websocket?apikey=${encodeURIComponent(o.key)}&vsn=1.0.0`;
  let ws: WebSocket | null = null, stopped = false, open = false, ref = 0, hb: ReturnType<typeof setInterval> | undefined, watch: ReturnType<typeof setInterval> | undefined, retry: ReturnType<typeof setTimeout> | undefined, flush: ReturnType<typeof setTimeout> | undefined, miss = 0, delay = 2000, joined = '';
  const pending = new Set<string>();
  const send = (topic: string, event: string, payload: unknown = {}) => { try { ws?.send(JSON.stringify({ topic, event, payload, ref: String(++ref) })); } catch { /* socket closing */ } };
  const nudge = (kind: string) => { pending.add(kind || 'refresh'); if (flush) return; flush = setTimeout(() => { flush = undefined; const k = [...pending]; pending.clear(); for (const x of k) { try { o.onNudge(x); } catch { /* never break the socket */ } } }, 1200); };   // several quick changes = one refresh
  const cleanup = () => { open = false; clearInterval(hb); try { ws?.close(); } catch { /* already closed */ } ws = null; };
  const schedule = () => { if (stopped || retry) return; retry = setTimeout(() => { retry = undefined; connect(); }, delay + Math.floor(Math.random() * 1000)); delay = Math.min(60_000, delay * 2); };
  function connect() {
    if (stopped) return; const topics = o.topics(); if (!topics.length) { schedule(); return; }
    joined = topics.join(',');
    try { ws = new WSC(endpoint); } catch { schedule(); return; }
    const sock = ws;
    sock.onopen = () => {
      if (sock !== ws) return; open = true; delay = 2000; miss = 0; log('realtime connected');
      for (const t of topics) send('realtime:' + t, 'phx_join', { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, postgres_changes: [], private: false } });
      clearInterval(hb); hb = setInterval(() => { if (miss >= 2) { log('realtime heartbeat lost'); cleanup(); schedule(); return; } miss++; send('phoenix', 'heartbeat'); }, 25_000);
    };
    sock.onmessage = (m: MessageEvent) => {
      if (sock !== ws) return; let d: { topic?: string; event?: string; payload?: { event?: string; payload?: { kind?: string } } };
      try { d = JSON.parse(String(m.data)); } catch { return; }
      if (d.topic === 'phoenix' && d.event === 'phx_reply') { miss = 0; return; }
      if (d.event === 'broadcast' && d.payload?.event === 'refresh') nudge(d.payload.payload?.kind ?? 'refresh');
    };
    sock.onclose = () => { if (sock !== ws) return; cleanup(); schedule(); };
    sock.onerror = () => { /* onclose follows */ };
  }
  watch = setInterval(() => { if (open && o.topics().join(',') !== joined) { cleanup(); delay = 2000; connect(); } }, 60_000);   // e.g. right after the software is activated
  connect();
  return { stop() { stopped = true; clearTimeout(retry); clearTimeout(flush); clearInterval(watch); cleanup(); }, connected: () => open };
}
