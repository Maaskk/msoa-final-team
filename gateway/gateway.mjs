import {discover} from "./discovery.mjs";
import http from "node:http";
import https from "node:https";
import { validate, deny, connect, tls } from "./security.mjs";
import { readFileSync } from "node:fs";
function staticPage(path, res) {
  const name =
    /^\/(?:assets\/[\w.-]+\.(?:js|css|svg)|favicon\.svg|icons\.svg)$/.test(path)
      ? path
      : "/index.html";
  const media = {
    js: "text/javascript",
    css: "text/css",
    svg: "image/svg+xml",
    html: "text/html",
  };
  const data = readFileSync(new URL("./storefront" + name, import.meta.url));
  res.writeHead(200, {
    "Content-Type": media[name.split(".").pop()] + "; charset=utf-8",
  });
  return res.end(data);
}
export function gateway(ports, lab) {
  return http.createServer(async (req, res) => {
    const activity={timestamp:new Date().toISOString(),clientIp:req.socket.remoteAddress||"",browser:String(req.headers["user-agent"]||"").slice(0,512),method:req.method,endpoint:String(req.url||"").split("?")[0].slice(0,512)};
    let service="gateway";
    res.once("finish",()=>{void connect("gateway","analytics","/internal/analytics/record","POST",{...activity,service,status:res.statusCode}).catch(()=>{});});
    try {
      if (!req.url.startsWith("/") || req.url.startsWith("//"))
        deny(400, "Invalid path");
      if (
        req.method === "GET" &&
        /^\/(?:products|cart|checkout|login|orders|account|assets\/[\w.-]+|favicon\.svg|icons\.svg)?(?:\?.*)?$/.test(
          req.url,
        )
      )
        return staticPage(new URL(req.url, "http://localhost").pathname, res);
      if (req.url.startsWith("/gateway/")) req.url = req.url.slice(8);
      if (req.url.startsWith("//")) deny(400, "Invalid path");
      const path = new URL(req.url, "http://localhost").pathname;
      if (path === "/health")
        return res.end(JSON.stringify({ service: "gateway", status: "UP" }));
      if (["/lab9", "/example-login", "/example-other"].includes(path)) {
        if (!lab?.page) deny(404, "Test mode disabled");
        res.setHeader("Cache-Control", "no-store");
        if (path === "/lab9") {
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          return res.end(lab.page);
        }
        if (
          req.method !== "POST" ||
          req.headers.origin !== "http://127.0.0.1:" + ports.gateway
        )
          deny(403, "Local demo only");
        if (path === "/example-other")
          return res.end(JSON.stringify({ token: lab.other }));
        req.url = "/api/auth/login";
        const reply = await connect(
          "gateway",
          "auth",
          req.url,
          "POST",
          lab.login,
        );
        res.writeHead(reply.status);
        return res.end(JSON.stringify(reply.data));
      }
      let target = path.split("/")[2];
      if (path === "/oauth/token") target = "auth";
      if(path==="/activity"&&req.method==="GET"){target="analytics";req.url="/api/analytics/activity";}
      service=target||"gateway";
      if(target==="analytics"&&["/activity","/api/analytics/activity","/api/analytics/summary"].includes(path)&&/mobile|android|iphone|ipad|ipod|windows phone/i.test(activity.browser))deny(403,"Desktop client required");
      if (
        path.startsWith("/products") ||
        path.startsWith("/api/v2/products") ||
        target === "products"
      )
        target = "catalog";
      if (target === "shipments") target = "shipping";
      service=target||"gateway";
      if (
        !Object.hasOwn(ports, target) ||
        target === "gateway" ||
        path.startsWith("/internal/")
      )
        deny(404, "Unknown path");
      if (
        !["/api/auth/login", "/api/auth/register", "/oauth/token"].includes(
          path,
        ) &&
        !(
          req.method === "GET" &&
          target === "catalog" &&
          path.startsWith("/products")
        )
      )
        validate(req.headers.authorization);
      const headers = {};
      for (const k of ["authorization", "content-type", "idempotency-key"])
        if (req.headers[k]) headers[k] = req.headers[k];
      const address = await discover(target, Number(process.env["TLS_" + target] || 9443));
      const r = https.request(
        {
          ...tls("gateway"),
          host: address.hostname,
          servername: target,
          port: address.port,
          path: req.url,
          method: req.method,
          headers,
          timeout: 6000,
        },
        (reply) => {
          res.writeHead(reply.statusCode, reply.headers);
          reply.pipe(res);
        },
      );
      r.on("timeout", () => r.destroy());
      r.on("error", () => {
        if (!res.headersSent) res.writeHead(502);
        res.end(JSON.stringify({ message: "Service unavailable" }));
      });
      req.pipe(r);
    } catch (e) {
      res.writeHead(e.status || 500);
      res.end(JSON.stringify({ message: e.message }));
    }
  });
}
