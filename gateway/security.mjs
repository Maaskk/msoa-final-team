import {discover} from "./discovery.mjs";
import { verify } from "node:crypto";
import { readFileSync } from "node:fs";
import https from "node:https";
import { URLSearchParams } from "node:url";
import { AsyncLocalStorage } from "node:async_hooks";
const read = (file) =>
  readFileSync((process.env.KEY_DIR || process.env.DATA_DIR) + "/" + file);
const current = new AsyncLocalStorage();
export function deny(status, message) {
  throw Object.assign(new Error(message), { status });
}
export function validate(header) {
  try {
    const [, a, b, s] = /^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(header);
    const parse = (x) => JSON.parse(Buffer.from(x, "base64url"));
    const h = parse(a);
    if (
      h.alg !== "RS256" ||
      h.typ !== "JWT" ||
      !verify(
        "sha256",
        Buffer.from(a + "." + b),
        read("public.pem"),
        Buffer.from(s, "base64url"),
      )
    )
      throw Error();
    const c = parse(b),
      now = Math.floor(Date.now() / 1000);
    if (
      c.iss !== "msoa-auth" ||
      c.aud !== "msoa-api" ||
      !c.sub ||
      typeof c.sub !== "string" ||
      !c.jti ||
      !["CUSTOMER", "ADMIN", "PARTNER"].includes(c.role) ||
      typeof c.scope !== "string" ||
      !Number.isInteger(c.exp) ||
      !Number.isInteger(c.iat) ||
      c.iat > now ||
      c.exp <= now ||
      c.exp - c.iat > (c.role === "PARTNER" ? 300 : 900) ||
      (c.nbf !== undefined && (!Number.isInteger(c.nbf) || c.nbf > now))
    )
      throw Error();
    return { ...c, id: c.sub };
  } catch {
    deny(401, "Missing, invalid or expired JWT");
  }
}
export function guard(service, req, path) {
  if (
    !req.peer &&
    service === "auth" &&
    ["/api/auth/register", "/api/auth/login", "/oauth/token"].includes(path)
  )
    return;
  if (
    service === "catalog" &&
    req.method === "GET" &&
    /^\/products(?:\/\d+)?$/.test(path) &&
    !req.headers.authorization &&
    !req.peer
  )
    return;
  if (req.peer) {
    const caller = req.peer;

    const permitted =
      (caller === "gateway" &&
        service === "analytics" &&
        path === "/internal/analytics/record" &&
        req.method === "POST") ||
      (caller === "orders" &&
        ((service === "catalog" &&
          req.method === "GET" &&
          /^\/products\/\d+$/.test(path)) ||
          (service === "payments" &&
            req.method === "POST" &&
            /^\/internal\/payments\/[^/]+\/(capture|refund)$/.test(path)) ||
          (service === "inventory" &&
            req.method === "POST" &&
            /^\/api\/inventory\/(reserve|release)$/.test(path)) ||
          (service === "shipping" &&
            req.method === "POST" &&
            /^\/internal\/shipments\/[^/]+\/(prepare|advance|cancel)$/.test(
              path,
            )))) ||
      (["payments", "shipping"].includes(caller) &&
        service === "orders" &&
        ((req.method === "GET" && /^\/api\/orders\/[^/]+$/.test(path)) ||
          (req.method === "POST" &&
            /^\/internal\/orders\/[^/]+\/action$/.test(path))));
    if (!permitted) deny(403, "Unauthorized service identity");
    if (service !== "orders") return;
    req.user = validate(req.headers.authorization);
    if (req.user.role !== "CUSTOMER" && req.user.role !== "ADMIN")
      deny(403, "Customer required");
    return;
  }
  if (service === "analytics" && !path.startsWith("/internal/")) {
    req.user = validate(req.headers.authorization);
    if (req.user.role !== "ADMIN") deny(403, "Admin required");
    return;
  }
  if (path.startsWith("/internal/")) deny(403, "mTLS required");
  const u = (req.user = validate(req.headers.authorization));
  if (u.role === "PARTNER") {
    const resource = path.startsWith("/api/products")
      ? "catalog"
      : path.split("/")[2];
    if (
      !path.startsWith("/api/") ||
      resource !== service ||
      !["inventory", "payments", "catalog"].includes(service)
    )
      deny(403, "Partner denied");
    return;
  }
  if (
    ((service === "catalog" && req.method !== "GET") ||
      (service === "shipping" && req.method === "PATCH") ||
      (service === "orders" && path.endsWith("/status"))) &&
    u.role !== "ADMIN"
  )
    deny(403, "Administrator required");
}
export function scope(req, name) {
  if (!req.user.scope.split(" ").includes(name))
    deny(403, "Insufficient scope");
}
export function tls(name) {
  return {
    ca: read("ca.crt"),
    cert: read(name + ".crt"),
    key: read(name + ".key"),
    minVersion: "TLSv1.2",
  };
}
export async function connect(from, to, path, method = "GET", body) {
  const target = await discover(to, Number(process.env["TLS_" + to] || 9443));
  const context = current.getStore();
  return new Promise((resolve, reject) => {
    const headers = { "Content-Type": "application/json" };
    if (to === "orders" && context?.headers.authorization)
      headers.authorization = context.headers.authorization;
    const request = https.request(
      {
        ...(from === "none" ? { ca: read("ca.crt") } : tls(from)),
        hostname: target.hostname,
        servername: to,
        port: target.port,
        path,
        method,
        headers,
        agent: false,
        timeout: 3000,
      },
      (res) => {
        let data = "";
        res.on("data", (x) => (data += x));
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode, data: JSON.parse(data) });
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    request.on("error", reject);
    request.on("timeout", () => request.destroy(Error("timeout")));
    request.end(body ? JSON.stringify(body) : undefined);
  });
}
export function secureListener(name, handler) {
  const s = https.createServer(
    { ...tls(name), requestCert: true, rejectUnauthorized: true },
    (req, res) => {
      const cert = req.socket.getPeerCertificate();
      const match = /^DNS:([a-z]+)$/.exec(cert.subjectaltname || "");
      if (!match || match[1] !== cert.subject.CN) {
        res.writeHead(403);
        res.end();
        return;
      }
      // The gateway cannot grant clients internal service privileges.
      if (
        match[1] !== "gateway" ||
        (name === "analytics" && req.url === "/internal/analytics/record")
      )
        req.peer = match[1];

      handler(req, res);
    },
  );
  s.listen(
    Number(process.env["TLS_" + name] || 9443),
    process.env.HOST || "127.0.0.1",
  );
  return s;
}
export function contextHandler(handler) {
  return (req, res) => current.run(req, () => handler(req, res));
}
