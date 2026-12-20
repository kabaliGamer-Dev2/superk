// Shared mock classroom fixture (served locally; no real LMS traffic).
const PORT = Number(process.env.MOCK_PORT || 8765);
const BASE = `http://127.0.0.1:${PORT}`;
const CLASSROOM_ID = "abcdef0123456789";
const SUBJECT = "Discrete Mathematics";
const SUBJECT_TWO = "Operating Systems";

function subjectsPayload(base) {
  const root = base || BASE;
  return {
    items: [
      {
        name: SUBJECT,
        topics: [
          {
            label: "8. PPTs",
            order: 8,
            content: [
              { title: "Unit 1", url: root + "/files/unit1.pptx", kind: "document", order: 1 },
              { title: "Unit 2", url: root + "/files/unit2.pptx", kind: "pdf", order: 2 }
            ]
          },
          {
            label: "6. Assignments",
            order: 6,
            content: [
              { title: "Assignment 1", url: root + "/files/assignment-1.docx", kind: "document", order: 1 },
              { title: "Assignment 2", url: root + "/files/assignment-2.docx", kind: "document", order: 2 },
              { title: "Not attached yet", kind: "assignment", refId: "mock-assignment", order: 3 }
            ]
          },
          {
            label: "5. Lecture Notes",
            order: 5,
            content: [
              { title: "Unit 1", url: root + "/files/lecture-1.pdf", kind: "pdf", order: 1 },
              { title: "Unit 2", url: root + "/files/lecture-2.pdf", kind: "document", order: 2 }
            ]
          },
          {
            label: "1. Lesson Plan",
            order: 1,
            content: [
              { title: "Lesson Plan", url: root + "/files/lesson-plan.xlsx", kind: "document", order: 1 }
            ]
          },
          {
            label: "9. Videos",
            order: 9,
            content: [
              { title: "Intro", url: root + "/files/intro.mp4", kind: "video", order: 1 },
              { title: "External video link", url: "https://www.youtube.com/watch?v=superk-mock", kind: "video", order: 2 }
            ]
          }
        ]
      },
      {
        name: SUBJECT_TWO,
        topics: [
          {
            label: "8. PPTs",
            order: 8,
            content: [
              { title: "Unit 1", url: root + "/files/os-unit1.pdf", kind: "pdf", order: 1 },
              { title: "Unit 2", url: root + "/files/os-unit2.pdf", kind: "pdf", order: 2 }
            ]
          }
        ]
      }
    ]
  };
}

module.exports = { BASE, PORT, CLASSROOM_ID, SUBJECT, SUBJECT_TWO, subjectsPayload };
