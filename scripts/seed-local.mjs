// Fills the LOCAL test database with sample videos (dates relative to today).
// Never touches the live database.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const day = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const q = (v) => (v === null || v === undefined ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const now = new Date().toISOString();

const videos = [
  { title: "Why I knock on 100 doors a day", status: "idea", format: "Talking Head", hook: "Most people quit at door 10.", created_by: "client" },
  { title: "Rainy day door-knocking", status: "idea", format: "Field / Door-to-Door", shot_list: "Umbrella shots, follow-cam walking up driveways", created_by: "client" },
  { title: "First 3 seconds hook test", status: "needs_footage", format: "Hook / Loop Test", shoot_date: day(2), delivery_date: day(5), publish_date: day(8), shot_list: "3 versions of the opening line, same framing" },
  { title: "Behind the scenes: a full sales day", status: "needs_footage", format: "Field / Door-to-Door", shoot_date: day(-1), delivery_date: day(3), publish_date: day(6) },
  { title: "Objection: 'I'm not interested'", status: "in_edit", format: "Talking Head", shoot_date: day(-4), delivery_date: day(1), publish_date: day(4), raw_link: "https://drive.google.com/drive/folders/example-raw" },
  { title: "Trial reel — summer recap", status: "in_review", format: "Trial Reel", shoot_date: day(-8), delivery_date: day(-2), publish_date: day(2), raw_link: "https://drive.google.com/drive/folders/example-raw2", final_link: "https://drive.google.com/file/d/example-final/view", hook: "This summer changed everything.", caption: "Summer 2026 in 30 seconds ☀️ What a season.\n\n#sales #doortodoor" },
  { title: "How I handle dogs at the door", status: "ready", format: "Field / Door-to-Door", publish_date: day(1), final_link: "https://drive.google.com/file/d/example-final2/view", caption: "Every door-knocker's real boss 🐕\n\nFollow for more field stories." },
  { title: "My morning routine before knocking", status: "posted", format: "Talking Head", publish_date: day(-3), final_link: "https://drive.google.com/file/d/example-final3/view", caption: "5am club.", posted_at: now },
];

const cols = ["id", "title", "status", "format", "shoot_date", "delivery_date", "publish_date", "raw_link", "final_link", "hook", "shot_list", "caption", "editor_notes", "created_by", "created_at", "updated_at", "posted_at"];
let sql = "DELETE FROM comments; DELETE FROM videos;\n";
videos.forEach((v, i) => {
  const row = { id: `seed-${i + 1}`, hook: "", shot_list: "", caption: "", editor_notes: "", created_by: "editor", created_at: now, updated_at: now, posted_at: null, ...v };
  sql += `INSERT INTO videos (${cols.join(",")}) VALUES (${cols.map((c) => q(row[c] ?? null)).join(",")});\n`;
});
sql += `INSERT INTO comments (id, video_id, author, role, body, created_at) VALUES ('seed-c1','seed-6','Ben','editor','First cut is up. Let me know what you think!',${q(now)});\n`;

const file = fileURLToPath(new URL("./.seed.sql", import.meta.url));
writeFileSync(file, sql);
execFileSync("npx", ["wrangler", "d1", "execute", "damien-content-hub", "--local", `--file=${file}`], { stdio: "inherit" });
console.log("Local sample data loaded.");
