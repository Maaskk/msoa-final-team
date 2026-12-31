#!/usr/bin/env bash
# Use only an isolated local classroom Kubernetes context.
set -euo pipefail
cd "$(dirname "$0")/.."
ns="${1:-msoa-final}"
services=(auth catalog inventory orders payments shipping analytics)
[ -d .runtime/auth ] || node tools/prepare.mjs
kubectl create namespace "$ns" --dry-run=client -o yaml | kubectl apply -f -
k(){ kubectl -n "$ns" "$@"; }
for s in "${services[@]}"; do
  [ -f "services/$s/kubernetes/deployment.yaml" ] || { echo "Fetch service repositories first"; exit 1; }
  k create secret generic "lab9-$s" --from-file=".runtime/$s" --dry-run=client -o yaml | k apply -f -
  # Reuse the database credentials on re-runs.
  if ! k get secret "db-$s" >/dev/null 2>&1; then
    pass=$(openssl rand -hex 24)
    k create secret generic "db-$s" --from-literal="password=$pass" --from-literal="url=postgresql://msoa:$pass@db-$s:5432/msoa"
  fi
  k apply -f - <<EOF
apiVersion: v1
kind: Service
metadata: {name: db-$s}
spec:
  selector: {db: $s}
  ports: [{port: 5432, targetPort: 5432}]
---
apiVersion: apps/v1
kind: StatefulSet
metadata: {name: db-$s}
spec:
  serviceName: db-$s
  replicas: 1
  selector: {matchLabels: {db: $s}}
  template:
    metadata: {labels: {db: $s}}
    spec:
      containers:
      - name: postgres
        image: postgres:16
        ports: [{containerPort: 5432}]
        env:
        - {name: POSTGRES_USER, value: msoa}
        - {name: POSTGRES_DB, value: msoa}
        - name: POSTGRES_PASSWORD
          valueFrom: {secretKeyRef: {name: db-$s, key: password}}
        readinessProbe:
          exec: {command: [pg_isready, -U, msoa]}
        volumeMounts: [{name: data, mountPath: /var/lib/postgresql/data}]
  volumeClaimTemplates:
  - metadata: {name: data}
    spec:
      accessModes: [ReadWriteOnce]
      resources: {requests: {storage: 1Gi}}
EOF
done
k apply -f - <<'EOF'
apiVersion: v1
kind: Service
metadata: {name: kafka}
spec:
  selector: {app: kafka}
  ports: [{port: 9092, targetPort: 9092}]
---
apiVersion: apps/v1
kind: Deployment
metadata: {name: kafka}
spec:
  replicas: 1
  selector: {matchLabels: {app: kafka}}
  template:
    metadata: {labels: {app: kafka}}
    spec:
      containers:
      - name: kafka
        image: apache/kafka:3.9.0
        ports: [{containerPort: 9092}]
        env:
        - {name: KAFKA_NODE_ID, value: "1"}
        - {name: KAFKA_PROCESS_ROLES, value: "broker,controller"}
        - {name: KAFKA_LISTENERS, value: "PLAINTEXT://:9092,CONTROLLER://:9093"}
        - {name: KAFKA_ADVERTISED_LISTENERS, value: "PLAINTEXT://kafka:9092"}
        - {name: KAFKA_CONTROLLER_LISTENER_NAMES, value: CONTROLLER}
        - {name: KAFKA_LISTENER_SECURITY_PROTOCOL_MAP, value: "CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT"}
        - {name: KAFKA_CONTROLLER_QUORUM_VOTERS, value: "1@localhost:9093"}
        - {name: KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR, value: "1"}
        - {name: KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR, value: "1"}
        - {name: KAFKA_TRANSACTION_STATE_LOG_MIN_ISR, value: "1"}
        - {name: KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS, value: "0"}
EOF
# RabbitMQ broker on the private cluster network; credentials exist only in a Secret.
if ! k get secret rabbitmq >/dev/null 2>&1; then
  pass=$(openssl rand -hex 24)
  k create secret generic rabbitmq --from-literal="password=$pass" --from-literal="url=amqp://msoa:$pass@rabbitmq:5672"
fi
k apply -f - <<'EOF'
apiVersion: v1
kind: Service
metadata: {name: rabbitmq}
spec:
  selector: {app: rabbitmq}
  ports: [{port: 5672, targetPort: 5672}]
---
apiVersion: apps/v1
kind: Deployment
metadata: {name: rabbitmq}
spec:
  replicas: 1
  selector: {matchLabels: {app: rabbitmq}}
  template:
    metadata: {labels: {app: rabbitmq}}
    spec:
      containers:
      - name: rabbitmq
        image: rabbitmq:3.13-alpine
        env:
        - {name: RABBITMQ_DEFAULT_USER, value: msoa}
        - name: RABBITMQ_DEFAULT_PASS
          valueFrom: {secretKeyRef: {name: rabbitmq, key: password}}
        readinessProbe:
          exec: {command: [rabbitmq-diagnostics, -q, ping]}
EOF
for s in "${services[@]}"; do k rollout status "statefulset/db-$s" --timeout=180s; done
k rollout status deployment/kafka --timeout=180s
k rollout status deployment/rabbitmq --timeout=180s
for s in "${services[@]}"; do
  k apply -f "services/$s/kubernetes/deployment.yaml" -f "services/$s/kubernetes/service.yaml"
  if [ "$s" = orders ] || [ "$s" = shipping ]; then
    k patch deployment "lab9-$s" --type=strategic -p "{\"spec\":{\"template\":{\"spec\":{\"containers\":[{\"name\":\"$s\",\"env\":[{\"name\":\"RABBITMQ_URL\",\"valueFrom\":{\"secretKeyRef\":{\"name\":\"rabbitmq\",\"key\":\"url\"}}}]}]}}}}"
  fi
done
for s in "${services[@]}"; do k rollout status "deployment/lab9-$s" --timeout=240s; done
k get deployments,pods,services
echo "Three replicas ready before HPA. Apply HPA after confirming Metrics Server is running:"
echo "kubectl -n $ns top pods"
echo "for s in auth catalog inventory orders payments shipping analytics; do kubectl -n $ns apply -f services/\$s/kubernetes/hpa.yaml; done"
echo "Use kubectl -n $ns get hpa -w to observe autoscaling."
