/* global fuzzy */
const fs = require("fs");
const src = fs.readFileSync("extension/injected.js", "utf8");
const start = src.indexOf("function fuzzy(");
const end = src.indexOf("function post(");
eval(src.slice(start, end));
const names = ["Discrete Mathematics (03019103BS01), 2026-27, 3AIML20", "DBMS_3A20"];
console.log(fuzzy(names, "Discrete Mathematics (03019103BS01), 2026-27, 3AIML20"));
console.log(fuzzy(names, "Discrete Mathematics"));
console.log(fuzzy(names, "DBMS_3A20"));
console.log(fuzzy(names, "Subjects"));
console.log(fuzzy(names, null));
