# MSOA Lab 9 · Gateway

Shared infrastructure

Independent Node 24 build context. Run docker build -t msoa-lab9-gateway:local . from this folder. The group launcher creates the runtime identity and starts dependencies. Run node tools/prepare.mjs followed by docker compose up --build -d from the team directory. Do not distribute generated keys.

The service uses loopback port 19090 on the host and mTLS to upstreams. See the group report for route permissions and recorded checks.
