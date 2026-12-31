# Final team integration

Service code is deliberately excluded from this repository. Run `bash fetch-services.sh GITHUB_OWNER` to clone the seven separately published repositories into ignored local folders before using the original instructions below. Alternatively copy the sibling service folders locally into services/ with their short names.

The final integrated stack uses separate PostgreSQL databases and Kafka CQRS. Earlier lab analysis is in [docs/previous-labs](docs/previous-labs/). The final runtime restores registry discovery and mTLS gRPC stock checks; RabbitMQ shipment commands are restored with correlated replies; normalized/MongoDB historical storage is not integrated in this revision.

# Lab 9 | Resilience and security of microservices

**MSOA · Master Big Data & Data Science**  
The group submission includes the six business services, Analytics, a gateway, the React shop and evidence for all twelve questions. Each service directory is an independent Node.js application and Docker build context.

## Present the lab

1. Extract the ZIP. Install Node.js 24 and OpenSSL 3. Windows users with Git for Windows can use the OpenSSL that comes with Git. The program checks its standard install path. Set OPENSSL_BIN to the full executable path for a custom installation.
2. Double-click **RUN-DEMO.bat** on Windows, or run **npm run demo**. No npm install is needed for this mode. Wait for the test summary and open the printed /lab9 URL. The Windows launcher opens it automatically.
3. Click **Sign in as owner**. Compare No token (401), Invalid token (401), Other customer (403), Order owner (200) and Change status as customer (403). The page includes the terminal results for the other services. The example order has already been cancelled to test compensation.
4. Use **RUN-SHOP.bat** or **npm start** for a fresh storefront. Sign in with the fictional account demo@msoa.shop / demo123 or register a new customer. Add a product, use a fictional address, place the simulated order and cancel it in My Orders.
5. Press Ctrl+C to stop. The local demo uses temporary accounts, data and certificates. TEST.bat or npm test runs the automated checks and exits.

## Service ownership

| Folder | Team member | Demonstration |
|---|---|---|
| services/auth | Hamza Elhaddaji | Login, signed JWTs, OAuth client authentication and scopes |
| services/catalog | Israa Sekkat | Public and versioned pricing, admin changes, supplier ownership |
| services/inventory | Mouhcine Ayar | Stock scopes and certificate-only reserve/release |
| services/orders | Ossama Ashad | Order ownership, checkout, cancellation and refund coordination |
| services/payments | Rahil Msouhli | Capture, refund, service identity and read-only accounting |
| services/shipping | Mohamed Amine Karany | Shipment ownership, admin transitions and rejected refund calls |

Gateway and Analytics are shared components. These assignments follow the supplied team archive. For individual repositories, use only the relevant service folder and coordinate the shared runtime with the team.

## Run all eight containers

From this folder, start Docker Desktop and run the following. The only published port is the loopback gateway. This is a disposable classroom demo.

```sh
npm run docker:up
npm run docker:test
docker compose ps
```

Open [the shop](http://127.0.0.1:19090) or [public product 1](http://127.0.0.1:19090/gateway/products/1). The shop uses /gateway before API routes to distinguish /products in the browser from the JSON endpoint. The /lab9 test helpers exist only in the local interactive runner. Run **npm run docker:down** when finished. Restart with **npm run docker:up** after a day to renew certificates. Recreating the containers resets their demonstration databases.

The preparation script generates test identities in .runtime and discards its temporary CA signing key. Only Auth gets the JWT private key and client secrets. Each service receives its own TLS key pair, CA certificate and JWT verification key. The host test client reads generated credentials from the Auth folder for its OAuth checks. Never publish .runtime. On Linux use a host account with UID 1000 for mounted development keys or provision equivalent read-only Docker secrets for UID 1000. The public gateway uses loopback HTTP. Use HTTPS and a managed secret store before external deployment. All service-to-service connections in Compose use mutual TLS on 9443.

## Reproduce CPU measurements

Use a local kind cluster with a working Metrics Server, six built images and fresh .runtime files from the previous section. The checked-in measurements used Kubernetes 1.32.2 and Metrics Server 0.7.2. Replace the example context and cluster name with your own. Use a separate local test cluster.

```sh
kubectl --context kind-israa-catalog top nodes
docker image save --platform linux/amd64 -o lab9-images.tar msoa-lab9-auth:local msoa-lab9-catalog:local msoa-lab9-inventory:local msoa-lab9-orders:local msoa-lab9-payments:local msoa-lab9-shipping:local
kind load image-archive lab9-images.tar --name israa-catalog
node kubernetes/measure.mjs kind-israa-catalog
```

Use the platform for your own node architecture. The script creates a new namespace for each trial, supplies per-service Kubernetes Secrets, runs the service entry points with the artificial CPU workload and starts six HPAs after measuring three ready replicas each. It snapshots deployments, pod CPU, HPA metrics and rescale events, then removes only its trial namespaces. A rerun replaces evidence/kubernetes.txt. Live monitoring commands for a second terminal are below. Use the namespace printed by the runner.

```sh
kubectl --context kind-israa-catalog get namespaces
kubectl --context kind-israa-catalog -n NAMESPACE top pods
kubectl --context kind-israa-catalog -n NAMESPACE get hpa -w
kubectl --context kind-israa-catalog -n NAMESPACE get deployments
kubectl --context kind-israa-catalog -n NAMESPACE describe hpa lab9-orders
```

This exercise isolates synthetic CPU demand from customer operations. Per-pod SQLite files are disposable and independent. Multi-replica business writes need shared persistent storage per service. The security demo follows the supplied team's synchronous Lab 9 handlers and does not enable the Lab 8 Kafka and MongoDB pipeline.

## Code and evidence

- [Group report](LAB9-Team-Report.pdf) covers questions 1–12.
- [Security log](evidence/security.txt) includes gateway and direct checks, OAuth grants and TLS handshake results.
- [Docker log](evidence/compose.txt) records the container checkout and rollback.
- [Browser log](evidence/browser.txt) records the customer flow in a headless browser.
- [Kubernetes log](evidence/kubernetes.txt) records the service images and both HPA decisions. [CPU baseline](evidence/cpu-baseline.txt) records the earlier load-only control.
- The React source is in frontend. Run npm ci --prefix frontend and npm run build:web to rebuild the checked-in static assets, then rebuild the gateway. For the optional UI check, run node frontend/test-checkout.mjs with Compose running and either Edge on Windows or a Playwright Chromium installation.
- Original inputs are the group Lab 9 archive and the [Maaskk storefront](https://github.com/Maaskk/msoa-ecommerce/tree/e0709620a13ad5895b2a9d53760a76800b852d0d). The integrated group edition adds scoped identities, gateway mTLS, separate images, React guest handling, additional checks and measured Kubernetes runs.
