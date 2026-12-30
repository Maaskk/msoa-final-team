import { gateway } from "./gateway.mjs";
gateway({
  auth: 8081,
  catalog: 8082,
  inventory: 8083,
  orders: 8084,
  payments: 8085,
  shipping: 8086,
  analytics: 8087,
}).listen(8080, "0.0.0.0");
