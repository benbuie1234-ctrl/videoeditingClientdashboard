import { api, devBar, icon } from "/shared.js";

for (const a of document.querySelectorAll(".home-link[data-icon]")) a.prepend(icon(a.dataset.icon, 26));

api("/api/me")
  .then((me) => {
    const bar = devBar(me);
    if (bar) document.getElementById("devbar").append(bar);
  })
  .catch(() => {});
