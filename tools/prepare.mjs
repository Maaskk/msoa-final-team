import { prepare, names } from "./credentials.mjs";
import { mkdtempSync, rmSync, cpSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
const dir = mkdtempSync(tmpdir() + "/msoa-certs-");
try {
  prepare(dir);
  mkdirSync(".runtime", { recursive: true, mode: 0o700 });
  for (const n of [...names, "gateway"])
    cpSync(dir + "/" + n, ".runtime/" + n, { recursive: true });
  console.log(
    "Created one-day demo identities. Recreate the containers after rotation.",
  );
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
