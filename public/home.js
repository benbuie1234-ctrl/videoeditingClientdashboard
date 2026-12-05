import { api, devBar } from "/shared.js";

api("/api/me")
  .then((me) => {
    const bar = devBar(me);
    if (bar) document.getElementById("devbar").append(bar);
  })
  .catch(() => {});
