import {randomBytes} from "node:crypto";
import {writeFileSync} from "node:fs";
import { prepare, names } from "./credentials.mjs";
import { mkdtempSync, rmSync, cpSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
const dir = mkdtempSync(tmpdir() + "/msoa-certs-");
try {
  prepare(dir);
  mkdirSync(".runtime", { recursive: true, mode: 0o700 });
  for (const n of [...names, "gateway"])
    cpSync(dir + "/" + n, ".runtime/" + n, { recursive: true });
  mkdirSync(".runtime/discovery",{recursive:true,mode:0o755});
  writeFileSync(".runtime/discovery/key",randomBytes(32).toString("hex"),{mode:0o644});
  const brokerSecret=randomBytes(24).toString("hex");
  writeFileSync(".runtime/rabbitmq.env","RABBITMQ_DEFAULT_USER=msoa\nRABBITMQ_DEFAULT_PASS="+brokerSecret+"\nRABBITMQ_URL=amqp://msoa:"+brokerSecret+"@rabbitmq:5672\n",{mode:0o600});
  console.log(
    "Created one-day demo identities. Recreate the containers after rotation.",
  );
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
