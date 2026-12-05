export const ARRAY = [3, 8, 12, 17, 23, 31, 38, 42, 56];
export const CARD = `Binary Search finds a target in an ascending sorted collection of distinct elements. Indices start at zero. Initialise low=0, high=length-1. While low<=high calculate mid=floor((low+high)/2). If array[mid] equals target, return mid. If array[mid]<target set low=mid+1; otherwise set high=mid-1. Sorted order makes discarding half valid. If low>high the target is absent. Each iteration eliminates approximately half the range. Time O(log n); iterative auxiliary space O(1).
Exact practice: array [3,8,12,17,23,31,38,42,56], target 31.
Reference: iteration 1 low=0 high=8 mid=4 value=23 -> low=5. Iteration 2 low=5 high=8 mid=6 value=38 -> high=5. Iteration 3 low=5 high=5 mid=5 value=31 -> found. Final zero-based index=5; three middle elements inspected.
A complete answer must include initial bounds, all middle indices and elements, both boundary updates with correct direction, final index and inspection count. Equivalent prose, tables and arithmetic are valid. Do not require complexity or a sortedness explanation in addition to this trace. Partial is NOT correct. Learners may build on their previous attempts but cannot get credit for tutor-provided reasoning without applying it themselves.
Optional extension only after a run: trace an absent target, or implement iterative Binary Search. Supplied code cases: ([3,8,12,17,23,31,38,42,56],31)->5; ([2,5,9,14,18,21,27],2)->0; (same,27)->6; ([1,4,7,10,13],6)->-1; ([],9)->-1; ([8],8)->0.`;
export const SOLUTION = {
  rows: [
    {
      iteration: 1,
      low: 0,
      high: 8,
      mid: 4,
      value: 23,
      decision: "23 < 31 → low = 5",
    },
    {
      iteration: 2,
      low: 5,
      high: 8,
      mid: 6,
      value: 38,
      decision: "38 > 31 → high = 5",
    },
    {
      iteration: 3,
      low: 5,
      high: 5,
      mid: 5,
      value: 31,
      decision: "31 = 31 → found",
    },
  ],
  index: 5,
  inspected: 3,
  explanation:
    "Sorted order lets us discard the half that cannot contain the target. Compare the middle, move one boundary beyond it, and repeat. Stop at equality; an empty range would mean the target is absent.",
};
export const GAPS = [
  "midpoint",
  "boundaries",
  "linear_search",
  "indexing",
  "inspection_count",
  "incomplete_trace",
  "sortedness",
  "termination",
  "none",
];
export const NEXT = {
  midpoint:
    "Recalculate each middle index using floor((low + high) / 2), writing the bounds beside it.",
  boundaries:
    "Retrace the supplied array, writing low = mid + 1 or high = mid − 1 after each comparison.",
  linear_search:
    "Retrace the supplied array by inspecting only the middle of each remaining range.",
  indexing:
    "Label the supplied array from index 0, then retrace the search while distinguishing indices from values.",
  inspection_count:
    "Retrace the search and tally one inspection each time you compare a middle element.",
  incomplete_trace:
    "Complete a trace table with low, high, mid, middle value, and decision for every iteration.",
  sortedness:
    "Explain why the ascending order lets you discard one half after comparing the middle value.",
  termination:
    "Trace a search for an absent target and explain why it stops when low exceeds high.",
  none: "Try the card’s absent-target extension: trace target 6 in [1, 4, 7, 10, 13] until low exceeds high.",
};
