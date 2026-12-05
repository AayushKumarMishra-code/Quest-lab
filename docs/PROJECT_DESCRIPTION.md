# Quest Lab

Quest Lab turns the supplied Binary Search Concept Card into a visual learning journey. Learners enter through a focused course card, follow a bottom-up map, read short numbered explanations, and submit an MCQ with their own written trace.

A server-side Gemini model classifies input, assesses six reasoning checkpoints, detects gaps, and generates contextual Socratic questions. Each answer opens a checkpoint review; requested hints add targeted guidance and block visuals. Closed-choice facts are verified against the card to prevent small-model mistakes.

The server enforces three submissions, two progressive hints, one neutral clarification, secure solution reveal, and the prescribed understanding labels. A worked walkthrough explains actual calculations when reveal is permitted. Every run ends with one evidence-based next step and a clean restart.

Anonymous temporary sessions, accessible forms, responsive design, labelled failure handling and automated scenario tests support reliable judging without a paid API.
