// Landing page logic: create / join a meeting.
(function () {
  function randomCode() {
    // e.g. "abc-defg-hij"
    const a = "abcdefghjkmnpqrstuvwxyz23456789";
    const pick = (n) => Array.from({ length: n }, () => a[Math.floor(Math.random() * a.length)]).join("");
    return `${pick(3)}-${pick(4)}-${pick(3)}`;
  }

  function parseCode(input) {
    input = (input || "").trim();
    if (!input) return "";
    // Allow pasting a full URL like https://host/room.html?id=abc-defg-hij
    try {
      const u = new URL(input);
      const id = u.searchParams.get("id");
      if (id) return id;
      // or a hash code
      if (u.hash) return u.hash.replace(/^#/, "");
    } catch (e) { /* not a URL */ }
    return input.replace(/\s+/g, "");
  }

  const newBtn = document.getElementById("newMeeting");
  if (newBtn) {
    newBtn.addEventListener("click", () => {
      location.href = "room.html?id=" + encodeURIComponent(randomCode());
    });
  }

  const form = document.getElementById("joinForm");
  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const code = parseCode(document.getElementById("joinCode").value);
      if (!code) {
        document.getElementById("joinCode").focus();
        return;
      }
      location.href = "room.html?id=" + encodeURIComponent(code);
    });
  }
})();
