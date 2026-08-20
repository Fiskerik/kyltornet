import { runScanner } from "@kyltornet/scanner";

/**
 * Cloud Run Jobs invokes this file once per job.  The scanner is shared with
 * the Vercel API route, while this entrypoint deliberately only owns process
 * lifecycle and structured logging for the container.
 */
async function main() {
  const result = await runScanner();
  console.log(JSON.stringify({ event: "scanner_completed", ...result }));
  if (result.failures.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(JSON.stringify({
    event: "scanner_failed",
    message: error instanceof Error ? error.message : String(error)
  }));
  process.exitCode = 1;
});
