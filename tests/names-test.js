// Test resolveNames against REAL api shapes (DSA_3A20 generic titles).
/* global resolveNames */
const fs = require("fs");
const src = fs.readFileSync("extension/injected.js", "utf8");
const start = src.indexOf("function fileExtFromUrl(");
const end = src.indexOf("async function scan()");
if (start < 0 || end < 0 || start > end) { console.error("helpers not found"); process.exit(1); }
eval(src.slice(start, end));

const items = [
  { subject: "DSA_3A20", topic: "8.    PPTs", title: "PPTs", url: "https://edorer-parul-elearning.sgp1.digitaloceanspaces.com/important/be24652d-76c7-45ea-91d9-3ff40f8f8c36-unit-1.pdf", kind: "pdf" },
  { subject: "DSA_3A20", topic: "8.    PPTs", title: "PPTs", url: "https://edorer-parul-elearning.sgp1.digitaloceanspaces.com/important/c9a07f72-c51c-408e-b122-de1719449d3a-unit-2.pdf", kind: "pdf" },
  { subject: "DSA_3A20", topic: "8.    PPTs", title: "PPTs", url: "https://edorer-parul-elearning.sgp1.digitaloceanspaces.com/important/3cf959ff-d088-4262-bbf8-53e3dfeaf61c-unit-3.pdf", kind: "pdf" },
  { subject: "DSA_3A20", topic: "6.    Assignments", title: "Assignments", url: "https://edorer-parul-elearning.sgp1.digitaloceanspaces.com/important/1783673949866.pdf", kind: "pdf" },
  { subject: "DSA_3A20", topic: "6.    Assignments", title: "Assignments", url: "https://edorer-parul-elearning.sgp1.digitaloceanspaces.com/important/1783675241348.pdf", kind: "pdf" },
  { subject: "DSA_3A20", topic: "7.     Lecture Notes", title: "Unit 1", url: "https://edorer-parul-elearning.sgp1.digitaloceanspaces.com/tmp/aaa-unit-1.pdf", kind: "pdf" },
  { subject: "DSA_3A20", topic: "7.     Lecture Notes", title: "Unit 2", url: "https://edorer-parul-elearning.sgp1.digitaloceanspaces.com/tmp/bbb-unit-2.pdf", kind: "pdf" },
  { subject: "DSA_3A20", topic: "12. Previous Question Papers", title: "2023", url: "https://edorer-parul-elearning.sgp1.digitaloceanspaces.com/important/111.pdf", kind: "pdf" },
  { subject: "DSA_3A20", topic: "12. Previous Question Papers", title: "2023", url: "https://edorer-parul-elearning.sgp1.digitaloceanspaces.com/important/222.pdf", kind: "pdf" }
];
resolveNames(items);
for (const it of items) console.log(`[${it.topic.trim()}] "${it.title}"  =>  "${it.display}"`);
const perTopic = {};
for (const it of items) {
  const k = it.topic;
  perTopic[k] = perTopic[k] || new Set();
  if (perTopic[k].has(it.display)) perTopic[k].add("DUP:" + it.display);
  else perTopic[k].add(it.display);
}
const dup = Object.entries(perTopic).filter(([, s]) => [...s].some((x) => String(x).startsWith("DUP:")));
console.log(dup.length ? "DUPLICATES-REMAIN " + JSON.stringify(dup) : "UNIQUE-PER-TOPIC-OK");
