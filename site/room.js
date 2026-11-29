/* Meetly meeting room.
 *
 * Works fully client-side: captures your camera/mic, lets you mute, stop video,
 * switch devices, share your screen, chat, and copy the room link.
 *
 * Connecting multiple people live requires a signaling server. The hooks for
 * that are marked `SIGNALING:` below — wire them to your transport (WebSocket,
 * Firebase, PeerJS, etc.) and create an RTCPeerConnection per remote peer.
 */
(function () {
  "use strict";

  // ---- State ----
  const params = new URLSearchParams(location.search);
  const roomId = (params.get("id") || "meetly-demo").trim();
  let localStream = null;      // camera + mic
  let screenStream = null;     // screen share
  let camOn = true;
  let micOn = true;
  let sharing = false;
  let myName = localStorage.getItem("meetly_name") || "";
  const startedAt = Date.now();

  // ---- Elements ----
  const el = (id) => document.getElementById(id);
  const grid = el("grid");
  const toast = el("toast");

  el("roomCode").textContent = roomId;
  document.title = `${roomId} — Meetly`;

  // =====================================================================
  // Pre-join screen
  // =====================================================================
  const prejoin = el("prejoin");
  const previewVideo = el("previewVideo");
  const previewMsg = el("previewMsg");
  const nameInput = el("nameInput");
  nameInput.value = myName;

  let prejoinCam = true, prejoinMic = true;

  async function startPreview() {
    try {
      localStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      previewVideo.srcObject = localStream;
      previewMsg.style.display = "none";
      await populateDevices();
    } catch (err) {
      el("prejoinErr").textContent =
        "Couldn't access camera/mic: " + (err && err.message ? err.message : err) +
        ". You can still join without them.";
      previewMsg.textContent = "No camera";
    }
  }

  el("toggleCamPre").addEventListener("click", () => {
    prejoinCam = !prejoinCam;
    if (localStream) localStream.getVideoTracks().forEach((t) => (t.enabled = prejoinCam));
    el("toggleCamPre").textContent = "Camera: " + (prejoinCam ? "on" : "off");
    previewVideo.style.visibility = prejoinCam ? "visible" : "hidden";
  });
  el("toggleMicPre").addEventListener("click", () => {
    prejoinMic = !prejoinMic;
    if (localStream) localStream.getAudioTracks().forEach((t) => (t.enabled = prejoinMic));
    el("toggleMicPre").textContent = "Mic: " + (prejoinMic ? "on" : "off");
  });

  el("joinBtn").addEventListener("click", () => {
    myName = (nameInput.value || "").trim() || "You";
    localStorage.setItem("meetly_name", myName);
    camOn = prejoinCam;
    micOn = prejoinMic;
    prejoin.style.display = "none";
    enterRoom();
  });

  nameInput.addEventListener("keydown", (e) => { if (e.key === "Enter") el("joinBtn").click(); });

  // =====================================================================
  // Room
  // =====================================================================
  function enterRoom() {
    buildLocalTile();
    applyMicState();
    applyCamState();
    addSystem(`You joined room "${roomId}".`);
    addSystem("Share the link (top-right) to invite others.");
    renderPeople();
    startClock();
  }

  function initials(name) {
    return (name || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  }

  function buildLocalTile() {
    const tile = document.createElement("div");
    tile.className = "vtile local";
    tile.id = "tile-local";
    tile.innerHTML = `
      <video autoplay playsinline muted></video>
      <div class="avatar"><div class="initials">${initials(myName)}</div></div>
      <div class="name">
        <svg class="mutedot" viewBox="0 0 24 24" fill="#ff6b6b"><path d="M3 3l18 18-1.4 1.4L15 18.2V19a3 3 0 0 1-3 3 7 7 0 0 1-7-7h2a5 5 0 0 0 7.5 4.3L12 16.4A3 3 0 0 1 9 13.4V9.8L1.6 2.4 3 3zm12 8V5a3 3 0 0 0-6-.4z"/></svg>
        <span>${escapeHtml(myName)} (you)</span>
      </div>
      <div class="tag">Sharing screen</div>`;
    grid.appendChild(tile);
    const v = tile.querySelector("video");
    if (localStream) v.srcObject = localStream;
  }

  function localTile() { return el("tile-local"); }
  function localVideo() { return localTile().querySelector("video"); }

  // ---- Mic / Cam ----
  function applyMicState() {
    if (localStream) localStream.getAudioTracks().forEach((t) => (t.enabled = micOn));
    el("btnMic").classList.toggle("active", micOn);
    el("btnMic").classList.toggle("off", !micOn);
    el("micLabel").textContent = micOn ? "Mute" : "Unmute";
    localTile().classList.toggle("muted", !micOn);
    renderPeople();
  }
  function applyCamState() {
    if (localStream) localStream.getVideoTracks().forEach((t) => (t.enabled = camOn));
    el("btnCam").classList.toggle("active", camOn);
    el("btnCam").classList.toggle("off", !camOn);
    el("camLabel").textContent = camOn ? "Stop video" : "Start video";
    localTile().classList.toggle("camoff", !camOn && !sharing);
  }

  el("btnMic").addEventListener("click", () => { micOn = !micOn; applyMicState();
    showToast(micOn ? "Microphone on" : "Microphone muted"); });
  el("btnCam").addEventListener("click", () => { camOn = !camOn; applyCamState();
    showToast(camOn ? "Camera on" : "Camera off"); });

  // ---- Screen share ----
  el("btnShare").addEventListener("click", toggleShare);
  async function toggleShare() {
    if (sharing) return stopShare();
    try {
      screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      sharing = true;
      const v = localVideo();
      v.srcObject = screenStream;
      v.style.transform = "none"; // don't mirror screen
      localTile().classList.add("sharing");
      localTile().classList.remove("camoff");
      el("btnShare").classList.add("active");
      el("btnShare").querySelector("span").textContent = "Stop share";
      showToast("You're sharing your screen");
      // Browser's native "Stop sharing" button:
      screenStream.getVideoTracks()[0].addEventListener("ended", stopShare);
      // SIGNALING: replace the outgoing video track on each RTCPeerConnection
      // sender with screenStream.getVideoTracks()[0] here.
    } catch (err) {
      // user cancelled the picker — ignore
    }
  }
  function stopShare() {
    if (screenStream) screenStream.getTracks().forEach((t) => t.stop());
    screenStream = null;
    sharing = false;
    const v = localVideo();
    v.srcObject = localStream;
    v.style.transform = "scaleX(-1)";
    localTile().classList.remove("sharing");
    el("btnShare").classList.remove("active");
    el("btnShare").querySelector("span").textContent = "Share";
    applyCamState();
    showToast("Stopped sharing");
    // SIGNALING: restore the camera track on each peer sender here.
  }

  // ---- Devices ----
  const camSelect = el("camSelect");
  const micSelect = el("micSelect");

  async function populateDevices() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      fill(camSelect, devices.filter((d) => d.kind === "videoinput"), "Camera");
      fill(micSelect, devices.filter((d) => d.kind === "audioinput"), "Microphone");
    } catch (e) { /* ignore */ }
  }
  function fill(sel, list, label) {
    sel.innerHTML = "";
    list.forEach((d, i) => {
      const o = document.createElement("option");
      o.value = d.deviceId;
      o.textContent = d.label || `${label} ${i + 1}`;
      sel.appendChild(o);
    });
    if (!list.length) {
      const o = document.createElement("option");
      o.textContent = "No " + label.toLowerCase() + " found";
      sel.appendChild(o);
    }
  }

  async function switchDevice() {
    const constraints = {
      video: camSelect.value ? { deviceId: { exact: camSelect.value } } : true,
      audio: micSelect.value ? { deviceId: { exact: micSelect.value } } : true,
    };
    try {
      const newStream = await navigator.mediaDevices.getUserMedia(constraints);
      if (localStream) localStream.getTracks().forEach((t) => t.stop());
      localStream = newStream;
      if (!sharing) localVideo().srcObject = localStream;
      applyMicState();
      applyCamState();
      showToast("Device switched");
      // SIGNALING: replaceTrack on each peer sender with the new tracks.
    } catch (e) {
      showToast("Couldn't switch device");
    }
  }
  camSelect.addEventListener("change", switchDevice);
  micSelect.addEventListener("change", switchDevice);

  el("btnSettings").addEventListener("click", () => {
    el("camMenu").classList.toggle("open");
    el("micMenu").classList.toggle("open");
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#btnSettings") && !e.target.closest(".devmenu")) {
      el("camMenu").classList.remove("open");
      el("micMenu").classList.remove("open");
    }
  });

  // ---- Panels (chat / people) ----
  function openPanel(which) {
    const chat = el("chatPanel"), people = el("peoplePanel");
    chat.classList.toggle("open", which === "chat" && !chat.classList.contains("open"));
    people.classList.toggle("open", which === "people" && !people.classList.contains("open"));
    if (which === "chat" && chat.classList.contains("open")) people.classList.remove("open");
    if (which === "people" && people.classList.contains("open")) chat.classList.remove("open");
  }
  el("btnChat").addEventListener("click", () => openPanel("chat"));
  el("btnPeople").addEventListener("click", () => openPanel("people"));
  document.querySelectorAll("[data-close]").forEach((b) =>
    b.addEventListener("click", () => el(b.dataset.close === "chat" ? "chatPanel" : "peoplePanel").classList.remove("open"))
  );

  // ---- Chat ----
  const chatLog = el("chatLog");
  el("chatForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const t = el("chatText").value.trim();
    if (!t) return;
    addMessage(myName, t, true);
    el("chatText").value = "";
    // SIGNALING: send `t` to peers over a DataChannel or your transport.
  });
  function addMessage(who, text, me) {
    const m = document.createElement("div");
    m.className = "msg" + (me ? " me" : "");
    m.innerHTML = `<div class="who">${escapeHtml(who)}</div><div class="bubble">${escapeHtml(text)}</div>`;
    chatLog.appendChild(m);
    chatLog.scrollTop = chatLog.scrollHeight;
  }
  function addSystem(text) {
    const m = document.createElement("div");
    m.className = "msg sys";
    m.innerHTML = `<div class="bubble">${escapeHtml(text)}</div>`;
    chatLog.appendChild(m);
    chatLog.scrollTop = chatLog.scrollHeight;
  }
  // SIGNALING: when a chat message arrives from a peer, call:
  //   addMessage(peerName, text, false);

  // ---- People list ----
  function renderPeople() {
    const list = el("plist");
    list.innerHTML = "";
    // Only you for now; add remote participants here as they connect.
    const you = document.createElement("li");
    you.innerHTML = `
      <span class="pini">${initials(myName)}</span>
      <span class="pname">${escapeHtml(myName)} (you)</span>
      <span class="picons">${micOn ? "🎤" : "🔇"} ${camOn ? "🎥" : "📷"}</span>`;
    list.appendChild(you);
    el("pcount").textContent = list.children.length;
  }

  // ---- Copy link ----
  el("copyLink").addEventListener("click", async () => {
    const url = location.href;
    try {
      await navigator.clipboard.writeText(url);
      showToast("Meeting link copied");
    } catch (e) {
      prompt("Copy this meeting link:", url);
    }
  });

  // ---- Leave ----
  el("btnLeave").addEventListener("click", () => {
    if (localStream) localStream.getTracks().forEach((t) => t.stop());
    if (screenStream) screenStream.getTracks().forEach((t) => t.stop());
    // SIGNALING: close peer connections and notify the room here.
    location.href = "index.html";
  });

  // ---- Clock ----
  function startClock() {
    const tick = () => {
      const s = Math.floor((Date.now() - startedAt) / 1000);
      const mm = String(Math.floor(s / 60)).padStart(2, "0");
      const ss = String(s % 60).padStart(2, "0");
      const hh = Math.floor(s / 3600);
      el("clock").textContent = (hh ? String(hh).padStart(2, "0") + ":" : "") + mm + ":" + ss;
    };
    tick();
    setInterval(tick, 1000);
  }

  // ---- Helpers ----
  let toastTimer;
  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // ---- Kick off ----
  startPreview();

  // Warn before accidental close
  window.addEventListener("beforeunload", (e) => {
    if (prejoin.style.display === "none") { e.preventDefault(); e.returnValue = ""; }
  });
})();
