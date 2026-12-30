import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, copyFileSync, writeFileSync } from "node:fs";
import { randomBytes, generateKeyPairSync } from "node:crypto";
export const names = [
  "auth",
  "catalog",
  "inventory",
  "orders",
  "payments",
  "shipping",
  "analytics",
];
export function prepare(dir) {
  const save = (n, data) => writeFileSync(dir + "/" + n, data, { mode: 0o600 });

  const gitSsl = "C:/Program Files/Git/usr/bin/openssl.exe";
  const openssl =
    process.env.OPENSSL_BIN ||
    (process.platform === "win32" && existsSync(gitSsl) ? gitSsl : "openssl");
  const ssl = (...args) =>
    execFileSync(openssl, args, { cwd: dir, stdio: "ignore" });

  ssl(
    "req",
    "-x509",
    "-newkey",
    "ec",
    "-pkeyopt",
    "ec_paramgen_curve:prime256v1",
    "-nodes",
    "-keyout",
    "ca.key",
    "-out",
    "ca.crt",
    "-days",
    "1",
    "-subj",
    "/CN=Lab9CA",
    "-addext",
    "basicConstraints=critical,CA:TRUE",
  );
  for (const name of [...names, "gateway"]) {
    ssl(
      "req",
      "-new",
      "-newkey",
      "ec",
      "-pkeyopt",
      "ec_paramgen_curve:prime256v1",
      "-nodes",
      "-keyout",
      name + ".key",
      "-out",
      name + ".csr",
      "-subj",
      "/CN=" + name,
    );
    save(
      "ext",
      "subjectAltName=DNS:" +
        name +
        "\nextendedKeyUsage=serverAuth,clientAuth\nbasicConstraints=CA:FALSE\n",
    );
    ssl(
      "x509",
      "-req",
      "-in",
      name + ".csr",
      "-CA",
      "ca.crt",
      "-CAkey",
      "ca.key",
      "-CAcreateserial",
      "-out",
      name + ".crt",
      "-days",
      "1",
      "-extfile",
      "ext",
    );
  }
  ssl(
    "req",
    "-x509",
    "-newkey",
    "ec",
    "-pkeyopt",
    "ec_paramgen_curve:prime256v1",
    "-nodes",
    "-keyout",
    "outsider.key",
    "-out",
    "outsider.crt",
    "-days",
    "1",
    "-subj",
    "/CN=outsider",
  );
  const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
  save(
    "auth-sign.pem",
    pair.privateKey.export({ type: "pkcs8", format: "pem" }),
  );
  save("public.pem", pair.publicKey.export({ type: "spki", format: "pem" }));
  for (const c of ["warehouse", "supplier1", "supplier2", "accounting"])
    save(c + ".secret", randomBytes(20).toString("hex"));

  for (const name of [...names, "gateway"]) {
    const dest = dir + "/" + name;
    mkdirSync(dest, { recursive: true });
    const list = ["ca.crt", "public.pem", name + ".key", name + ".crt"];
    if (name === "auth")
      list.push(
        "auth-sign.pem",
        "warehouse.secret",
        "accounting.secret",
        "supplier1.secret",
        "supplier2.secret",
      );
    for (const file of list) copyFileSync(dir + "/" + file, dest + "/" + file);
  }
}
