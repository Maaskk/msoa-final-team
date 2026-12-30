import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const names = [
  "auth",
  "catalog",
  "inventory",
  "orders",
  "payments",
  "shipping",
];
const context = process.argv[2];
if (!/^kind-[a-z0-9-]+$/.test(context || ""))
  throw Error("Pass your local kind context, e.g. kind-israa-catalog");
const result = [];
for (const cpu of [40, 180]) {
  const ns = "lab9-" + cpu + "m-" + Date.now();
  const k = (cmd, input) =>
    execFileSync(
      "kubectl",
      ["--context", context, "-n", ns, ...cmd.split(" ")],
      { windowsHide: true, input, encoding: "utf8", timeout: 125000 },
    ).trim();
  const log = (msg) => {
    console.log(msg);
    result.push(msg);
    writeFileSync("../evidence/kubernetes.txt", result.join("\n") + "\n");
  };
  const show = (cmd) => log("$ kubectl -n " + ns + " " + cmd + "\n" + k(cmd));
  log("Trial " + cpu + "m per replica | " + new Date().toISOString());
  log(k("create namespace " + ns));
  try {
    k(
      "apply -f -",
      JSON.stringify({
        apiVersion: "v1",
        kind: "ConfigMap",
        metadata: { name: "cpu-trial" },
        data: { "smoke-load.mjs": readFileSync("smoke-load.mjs", "utf8") },
      }),
    );
    for(const name of names){
      k("create secret generic lab9-"+name+" --from-file=../.runtime/"+name);
    }
    const parts = names.map((name) =>
      readFileSync(name + ".yaml", "utf8").split("---"),
    );
    log(
      k(
        "apply -f -",
        parts
          .map(([dep]) => dep.replace('value: "40"', 'value: "' + cpu + '"'))
          .join("\n---\n"),
      ),
    );
    k("wait --for=condition=Available deployment --all --timeout=105s");
    await wait(50000);
    show("get deployment -o wide");
    show("top pods");
    log(k("apply -f -", parts.map(([, hpa]) => hpa).join("\n---\n")));
    const seen = new Set();
    for (let i = 0; i < 22; i++) {
      await wait(5500);
      const hpas = JSON.parse(k("get hpa -o json")).items;
      const deploy = JSON.parse(k("get deployment -o json")).items;
      if (
        !hpas.some(
          (h) =>
            h.status?.currentMetrics?.[0]?.resource?.current
              ?.averageUtilization,
        )
      )
        continue;
      for (const h of hpas) {
        const s = h.status;
        const name = h.metadata.name;
        const count = deploy.find((d) => d.metadata.name === name)?.status
          ?.readyReplicas;
        if (!seen.has(name) && s?.desiredReplicas && s.desiredReplicas !== 3) {
          log(
            "First decision " +
              name +
              " | reported CPU " +
              s.currentMetrics?.[0]?.resource?.current?.averageUtilization +
              "% | desired " +
              s.desiredReplicas,
          );
          seen.add(name);
        }
      }
      if (
        seen.size === names.length &&
        deploy.every(
          (d) =>
            d.status.readyReplicas === d.spec.replicas && d.spec.replicas !== 3,
        )
      )
        break;
    }
    show("get hpa");
    show("get deployment -o wide");
    show("top pods");
    show("get events --field-selector reason=SuccessfulRescale");
    if (seen.size !== names.length) throw Error("Incomplete HPA decisions");
  } finally {
    if (/^lab9-(40|180)m-[0-9]+$/.test(ns))
      log(k("delete namespace " + ns + " --wait=false"));
  }
}
