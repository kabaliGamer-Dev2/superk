function sanitize(s) {
  return String(s || "file").replace(/[\\/:*?"<>|#%&{}$!'@+=`~]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "file";
}
const tests = [
  ["Discrete Mathematics (03019103BS01), 2026-27, 3AIML20", "8. PPT", "Unit 5A: Graphs? *final*"],
  ["DBMS_3A20", "1. Orientation Booklet", "a/b\\c:d"],
  ["", "", ""]
];
for (const [s, t, ti] of tests) {
  console.log(("Parul/" + sanitize(s) + "_" + sanitize(t) + "_" + sanitize(ti) + ".pdf").slice(0, 200));
}
