# Meetly — a hostable video meeting site

A self-contained, static video-meeting site. No build step, no framework, no
tracking. Upload the folder and it runs.

```
site/
├── index.html   landing page (new meeting / join)
├── room.html    the meeting room
├── style.css    all styling (light-on-dark theme, responsive)
├── app.js       landing-page logic (create/join codes)
└── room.js      the meeting room: camera, mic, screen share, chat, devices
```

## What works out of the box (no backend)

- Create a meeting (generates a room code) or join by code/link
- Pre-join screen with live camera/mic preview and a name prompt
- Mute / unmute, start / stop video
- **Screen sharing** (tab, window, or whole screen) with one click
- Switch camera and microphone devices
- In-call chat UI and participants list
- Copyable room link, call timer, responsive layout, mobile-friendly toolbar

Camera and microphone are captured locally with the browser's `getUserMedia`
API. Nothing is uploaded anywhere — there is no server in this folder.

## Hosting

Any static host works. Pick one:

**GitHub Pages**
1. Put the contents of `site/` in a repo (or a `/docs` folder).
2. Settings → Pages → deploy from that branch/folder.

**Netlify / Vercel / Cloudflare Pages** — drag the `site/` folder into the
dashboard, or point it at the repo. No build command; publish directory = the
folder itself.

**Any web server** — copy the files under the web root:
```bash
# quick local test
cd site && python3 -m http.server 8000
# then open http://localhost:8000
```

> ⚠️ Camera/mic and screen sharing require a **secure context**: `https://` or
> `http://localhost`. On a plain `http://` IP address the browser will block
> media access. All real hosts above serve HTTPS automatically.

## Connecting two or more people live (optional)

The room ships the full single-device experience. To carry audio/video between
separate devices you add two things:

1. **A signaling server** — a tiny relay that passes connection offers/answers
   between browsers in the same room.
2. **An `RTCPeerConnection` per remote peer** in `room.js`.

`room.js` marks every spot you need to touch with `// SIGNALING:` comments
(adding tracks, swapping in the screen-share track, chat over a data channel,
leaving). Here is a minimal WebSocket relay you can run anywhere Node runs:

```js
// signal.js  —  node signal.js   (needs: npm i ws)
const { WebSocketServer } = require("ws");
const wss = new WebSocketServer({ port: 8080 });
const rooms = new Map(); // roomId -> Set<socket>

wss.on("connection", (ws) => {
  let room = null;
  ws.on("message", (raw) => {
    const msg = JSON.parse(raw);
    if (msg.type === "join") {
      room = msg.room;
      if (!rooms.has(room)) rooms.set(room, new Set());
      rooms.get(room).add(ws);
      return;
    }
    // relay offer / answer / ice-candidate / chat to everyone else in the room
    for (const peer of rooms.get(room) || []) {
      if (peer !== ws && peer.readyState === 1) peer.send(raw);
    }
  });
  ws.on("close", () => { if (room) rooms.get(room)?.delete(ws); });
});
console.log("Signaling server on ws://localhost:8080");
```

Then in `room.js`, after joining, open the socket and create peer connections:

```js
const ws = new WebSocket("wss://YOUR_HOST:8080");
ws.onopen = () => ws.send(JSON.stringify({ type: "join", room: roomId }));
// use STUN (and TURN for strict networks) for ICE:
const rtcConfig = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
// For each peer: new RTCPeerConnection(rtcConfig), add localStream tracks,
// exchange offer/answer/ICE over `ws`, and show remote tracks in a new tile.
```

For production across firewalls you'll also want a **TURN** server (e.g.
[coturn](https://github.com/coturn/coturn)) in `iceServers`.

## Notes

- No analytics, cookies, or third-party scripts.
- Everything is vanilla HTML/CSS/JS — edit the files directly, no tooling.
- Rename "Meetly", swap the colors in `:root` of `style.css`, and you're done.
