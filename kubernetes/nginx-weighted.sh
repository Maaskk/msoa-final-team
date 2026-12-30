#!/usr/bin/env bash
set -euo pipefail
service=${1:-orders}
ips=$(kubectl get pods -l "lab9=$service" --field-selector=status.phase=Running -o jsonpath='{range .items[*]}{.status.podIP}{"\n"}{end}')
[ "$(echo "$ips" | wc -l | tr -d ' ')" = 3 ] || { echo 'Exactly three running pods required'; exit 1; }
conf=$(mktemp); trap 'rm -f "$conf"' EXIT
{ echo 'events {} stream { upstream backend {'; i=1; for ip in $ips; do echo "server $ip:9443 weight=$i;"; i=$((i+1)); done; echo '} server { listen 9443; proxy_pass backend; } }'; } > "$conf"
kubectl create configmap "nginx-$service" --from-file=nginx.conf="$conf" --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -f - <<EOF
apiVersion: apps/v1
kind: Deployment
metadata: {name: nginx-$service}
spec:
  replicas: 1
  selector: {matchLabels: {app: nginx-$service}}
  template:
    metadata: {labels: {app: nginx-$service}}
    spec:
      containers:
      - name: nginx
        image: nginx:1.27
        ports: [{containerPort: 9443}]
        volumeMounts: [{name: config, mountPath: /etc/nginx/nginx.conf, subPath: nginx.conf}]
      volumes: [{name: config, configMap: {name: nginx-$service}}]
---
apiVersion: v1
kind: Service
metadata: {name: nginx-$service}
spec:
  selector: {app: nginx-$service}
  ports: [{port: 9443, targetPort: 9443}]
EOF
kubectl rollout restart deployment/nginx-$service
kubectl rollout status deployment/nginx-$service
