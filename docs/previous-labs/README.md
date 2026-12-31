# Semester architecture and original lab evidence

The original team repository preserves the work from the earlier labs, including the original professor frontend, REST contracts, gRPC communication, Kafka, RabbitMQ, discovery and Docker Compose. [Original team source and historical evidence](https://github.com/Maaskk/msoa-ecommerce/tree/e0709620a13ad5895b2a9d53760a76800b852d0d).

The final repositories use a single active implementation per service. They deliberately do not embed a second implementation, or other services' source, inside an individual codebase.

| Lab | Final implementation |
| --- | --- |
| 1 | [Four architecture case studies and design decisions](LAB1_Foundations.md), based on official handout |
| 2 | Independent services with private data |
| 3 | Original API contracts, updated for additional routes; schemas need runtime revalidation |
| 4 | REST/mTLS, Inventory gRPC, shipment RabbitMQ with background dispatch after payment, Kafka projections |
| 5 | Active leases, manual relocation and lookup, gateway 503 for unregistered services; device-aware analytics; Kubernetes Service discovery |
| 6 | Independent Docker images, team Compose, standalone service Compose |
| 7 | Deployment, ClusterIP, three replicas, probes, NGINX TCP weighting; Kubernetes deploy script |
| 8 | PostgreSQL per-service persistence, document migration, checkout compensation, Kafka CQRS |
| 9 | JWT, scopes, mTLS, HPA manifests, team check scripts |

Historical measurements and original evidence are not claimed as measurements of the updated architecture. Run the current integration verifier and live Kubernetes exercises before claiming new results.

## Local Kubernetes deployment

Use a disposable cluster with enough CPU/RAM, a default StorageClass and Metrics Server. Publish the seven updated images first. Clone the service repositories into services/ and run:

```bash
node tools/prepare.mjs
bash kubernetes/deploy-final.sh msoa-final
kubectl -n msoa-final get pods
kubectl -n msoa-final top pods
```

The script creates seven PostgreSQL StatefulSets with persistent claims, Kafka and RabbitMQ, separate TLS identities and three replicas per service. Apply each service HPA after initial rollout; observe actual CPU and replica counts. The gateway and ingress are not yet deployed by this helper. Verify end-to-end functionality with the team Compose stack, and use authenticated port forwarding for service validation. Kubernetes broker storage and database replication are intentionally not production-grade.

## Lab 6: deployment from images

After publishing all seven images, on a clean checkout of the team repository set a local DB_PASSWORD in .env, prepare identity files, and run:

```bash
node tools/prepare.mjs
docker compose -f compose.yaml -f compose.images.yaml build gateway registry
docker compose -f compose.yaml -f compose.images.yaml pull auth catalog inventory orders payments shipping analytics
docker compose -f compose.yaml -f compose.images.yaml up -d --no-build
node tools/verify-compose.mjs
```

Only the gateway and registry are built from team-level sources. The seven service containers use the published images; the build contexts in the development Compose file are not used with --no-build. Do not claim successful remote-image deployment until this test has run.

## Lab 5: registry and analytics

Authenticated registration is available inside the private Compose network at POST /registry/register (name and address), consultation at GET /registry/services, and automatic expiring leases at POST /registry/services. The gateway looks up the current service before forwarding and returns 503 for an unregistered service when discovery is enabled. A relocation may change a trusted internal IPv4 address or port; mTLS continues authenticating the destination by logical name. Run `node --test registry/registry.test.mjs` for the registry-level relocation check. Full actual service relocation through the gateway still needs a live Compose test.

The gateway logs timestamp, client socket IP, User-Agent, method, path (without query), destination and result status to Analytics using mTLS. GET /activity aliases the administrator-only /api/analytics/activity report. Mobile User-Agents are rejected before forwarding; this is a classroom device policy, not a security boundary (the administrator JWT remains required). The report returns the latest 200 records. A deployment should define activity-data retention and privacy controls.
