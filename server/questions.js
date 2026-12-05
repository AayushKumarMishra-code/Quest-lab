// MCQs use only the supplied card. The server chooses a question from the
// AI-assessed teaching focus; choices travel with the same written submission.
const QUESTIONS = {
  sortedness: {
    id: "sortedness",
    title: "Check the foundation",
    prompt: "Which input fits the Binary Search Concept Card?",
    options: [
      "An ascending array with distinct values",
      "An array in any order",
      "Only an array containing the target",
      "Only an array with an even number of values",
    ],
  },
  midpoint: {
    id: "midpoint",
    title: "Find the middle",
    prompt:
      "Which expression calculates the middle index of the current range?",
    options: [
      "floor((low + high) / 2)",
      "low + high",
      "high - low",
      "The target value itself",
    ],
  },
  boundaries: {
    id: "boundaries",
    title: "Choose the next boundary",
    prompt:
      "When array[mid] is smaller than the target, which update excludes the checked middle?",
    options: ["low = mid + 1", "low = mid", "high = mid - 1", "high = mid"],
  },
  indexing: {
    id: "indexing",
    title: "Separate position from value",
    prompt: "What does the returned index represent?",
    options: [
      "The zero-based position of the target",
      "The target value",
      "The length of the array",
      "The number of inspections",
    ],
  },
  inspection_count: {
    id: "inspection_count",
    title: "Count the actual checks",
    prompt: "What counts as one middle-element inspection?",
    options: [
      "Comparing array[mid] with the target",
      "Moving either boundary",
      "Reading every value in the array",
      "Discarding a half without a comparison",
    ],
  },
  termination: {
    id: "termination",
    title: "Know when to stop",
    prompt: "Which condition means the remaining range is empty?",
    options: [
      "low > high",
      "low <= high",
      "mid = low",
      "The target is larger than one middle value",
    ],
  },
};
export function questionFor(state) {
  if (state.ended) return null;
  if (state.turns === 0)
    return (
      QUESTIONS[state.reviewFocus] ||
      (state.reviewFocus ? QUESTIONS.midpoint : QUESTIONS.sortedness)
    );
  const last = state.messages
    .filter((m) => m.role === "tutor" && m.kind !== "notice")
    .at(-1);
  // No clue-bearing MCQ on a neutral clarification or redirect screen.
  if (last?.kind !== "hint") return null;
  const focus = last.focus || state.lastGap;
  return QUESTIONS[focus] || QUESTIONS.midpoint;
}
export function selectedChoice(state, index) {
  const q = questionFor(state);
  if (!q || !Number.isInteger(index) || index < 0 || index >= q.options.length)
    return null;
  return {
    questionId: q.id,
    question: q.prompt,
    options: q.options,
    selectedIndex: index,
    answer: q.options[index],
  };
}

// Closed-choice facts have a finite, source-grounded answer key. This verifies
// the model's review; it never assesses or supplies a learner's written trace.
export function verifyChoiceAgainstCard(selection) {
  const question = QUESTIONS[selection?.questionId];
  return !!question && selection.answer === question.options[0];
}
