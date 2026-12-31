# Lab 1 — Foundations of Microservices Architectures

Source: the official Classroom assignment, [Lab 1](https://classroom.google.com/c/ODkzNzQzNjA2NTQx/a/ODI2NzQ3MjU3NDU2/details). This is an architecture reasoning exercise, not a new executable service. The following is a retrospective design justification, not a claim of reproducing a previously submitted answer.

## Case 1 — Neighborhood bookstore
The critical launch requirements are delivering within six weeks and keeping orders and stock consistent. Demand is only 200–400 customers, purchasing is infrequent and a three-person team releases every two weeks. None warrants independent scaling or deployments. A single local database transaction can coordinate stock and order creation; external payment processing still requires error handling. Microservices add networking latency, partial failures, deployment/observability overhead and distributed consistency. Clear internal modules can improve maintenance even in one application.

**Decision:** modular monolith. Three supporting facts: small team/no dedicated operations, one database and immediate stock updates, low traffic/short deadline. A tightly coupled monolith is faster initially but weakens separation; distributed microservices add costs without a demonstrated need. Drawback: whole application releases and scales together. Revisit if a capability requires frequent independent releases or measured traffic creates a persistent bottleneck.

## Case 2 — Growing retailer
The main problem is coupling, evidenced by cross-module table access and Catalog changes breaking Orders. Modules and permitted interfaces:
- Auth: identity and sessions.
- Catalog: product descriptions and prices.
- Inventory: stock and reservation lifecycle; expose availability/reserve/release.
- Orders: order lifecycle and orchestration; consume Inventory and Payments interfaces.
- Payments: capture/refund and transaction state; expose capture/refund.
Catalog may ask Inventory for availability using its interface rather than reading stock tables.

One deployable application, with explicit internal contracts and schema ownership, is sufficient for moderate similar workloads, weekly maintenance and limited operations skills. Use local transactions where consistency is required; forbid cross-module writes and enforce dependencies.

```mermaid
flowchart LR
  subgraph One_deployment
    A[Auth]
    C[Catalog] --> I[Inventory]
    O[Orders] --> I
    O --> P[Payments]
  end
```

**Decision:** modular monolith. Supporting facts: 12 developers need clear ownership, direct table access causes failures, deployments are weekly with similar traffic. An unstructured monolith does not resolve coupling; distributed services introduce network and consistency costs despite no release independence requirement. Drawback: coordinated deployments remain. Suggested measurable migration trigger: one module repeatedly needs separate scaling or release, e.g. three consecutive release cycles delayed by other modules.

## Case 3 — National marketplace
Independent teams (150 engineers), unequal scaling (Catalog ×20 versus Payments ×2), daily versus monthly releases, regional operations and mature automation justify separate deployable capabilities. Scaling the entire application would waste payment capacity. Catalog owns products/prices, Orders owns order state, Payments owns transaction records, Identity owns credentials/roles and Inventory owns quantities/reservations. Inventory and Catalog could remain together temporarily if very tightly coupled and jointly owned; the stated scaling and data ownership favor separating them.

```mermaid
flowchart LR
  UI[Client] --> G[Gateway]
  G --> A[Identity: credentials]
  G --> O[Orders: order state]
  O --> C[Catalog: prices]
  O --> I[Inventory: reservations]
  O --> P[Payments: transactions]
```

Risks include timeouts/partial failure (bounded retries, circuit breakers) and inconsistent cross-service writes (idempotent operations plus compensating saga). Catalog failure should not unnecessarily block already accepted orders; retain order price snapshots. **Decision:** microservices. Supporting facts are independent teams, sharply different workload growth and different release cadences; both monolith alternatives force coordinated releases and scaling. Drawback: operational and distributed-data complexity. Consolidate if two services repeatedly change together, share ownership and have no separate scaling requirements.

## Case 4 — Regional company
**Decision:** modular monolith as the immediate target, with phased extraction only after measured need. Preserve strong Payment/Inventory coordination, introduce ownership and internal contracts to prevent Catalog-to-Orders breakage, and modularize before extracting. Facts: promotion peaks occur only four times a year and normal load is handled; teams lack distributed expertise; 25 developers and a moderate budget allow gradual improvements. A tightly coupled monolith does not fix the current coupling. A full microservice migration raises operational and consistency risk. Drawback: Catalog cannot independently deploy immediately. Revisit when Catalog release delays or persistent resource measurements justify extraction, and when the planned Python recommendation workload requires independent ML runtime and scaling. Use a strangler migration behind a gateway rather than a simultaneous rewrite.

## Application to the semester platform

The later labs explicitly require independent e-commerce services. The final architecture follows business-capability boundaries with individual database ownership, contracts, gateway, discovery and separately built images; it demonstrates the trade-offs studied here rather than suggesting microservices are always superior.
