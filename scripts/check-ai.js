import { assess, health, settings } from "../server/provider.js";
import { newRun } from "../server/engine.js";
console.log(`Checking Gemini / ${settings().model}…`);
try {
  const status = await health();
  if (!status.ready) throw new Error(status.message);
  const result = await assess(
    newRun(),
    "low=0 high=8; mid=4 value=23 -> low=5; mid=6 value=38 -> high=5; mid=5 value=31 found index=5. Three middle elements inspected.",
  );
  if (result.verdict !== "correct")
    throw new Error(
      "Gemini did not accept the complete reference trace. Run npm run test:live.",
    );
  console.log("PASS: live Gemini inference accepted the complete trace.");
} catch (error) {
  console.error(error.message);
  console.error("No simulated response or fallback is used by this check.");
  process.exitCode = 1;
}
