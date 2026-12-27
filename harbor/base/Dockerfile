# Shared base image for ALL TASBench Harbor v1.0 tasks.
# Build once from the TASBench repository root:
#   docker build -f harbor/base/Dockerfile -t tasbench-base:latest .
#
# Architecture:
# - Installs Python 3.12, Node.js 22 LTS, and gcc/g++ ONCE.
# - Copies /opt/tasbench/{harness,data,scripts,harbor} ONCE.
# - Individual task Dockerfiles are 3 lines (`FROM tasbench-base:latest`)
#   and duplicate ZERO game kernels, adapters, or reference runs.
# - `submissions/runs/` is intentionally NOT baked into the agent image to
#   prevent oracle leakage; mount it read-only at `/opt/tasbench/submissions/runs`
#   only when executing `solution/solve.sh` in oracle mode.

FROM python:3.12-slim-bookworm

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    TASBENCH_ROOT=/opt/tasbench \
    OPENTASBENCH_ROOT=/opt/tasbench \
    PYTHONPATH=/opt/tasbench

# Install Node.js 22 LTS and C/C++ build toolchain once in the shared base layer.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates \
      curl \
      gnupg \
      gcc \
      g++ \
      make \
    && mkdir -p /etc/apt/keyrings \
    && curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
         | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg \
    && echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" \
         > /etc/apt/sources.list.d/nodesource.list \
    && apt-get update && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/tasbench

# Copy shared benchmark kernels, catalogs, helper scripts, and Harbor runtime ONCE.
COPY harness /opt/tasbench/harness
COPY data /opt/tasbench/data
COPY scripts /opt/tasbench/scripts
COPY harbor /opt/tasbench/harbor

RUN mkdir -p /app /logs/verifier /tests \
    && chmod -R a+rX /opt/tasbench

WORKDIR /app
