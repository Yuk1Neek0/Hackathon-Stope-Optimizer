# ============================================================
# OreVista — Multi-stage Dockerfile
# Stage 1: Build React frontend
# Stage 2: Compile Rust wheel on Linux
# Stage 3: Final Python image — FastAPI serves everything
# ============================================================

# ── Stage 1: Frontend build ──────────────────────────────────
FROM node:20-slim AS frontend-build

WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci --silent
COPY frontend/ .
RUN npm run build
# Output: /app/frontend/dist/


# ── Stage 2: Rust wheel build ────────────────────────────────
FROM python:3.11-slim AS rust-build

# Install Rust toolchain + build essentials
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl build-essential pkg-config \
    && curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain stable \
    && apt-get clean && rm -rf /var/lib/apt/lists/*

ENV PATH="/root/.cargo/bin:$PATH"

# Install maturin + same numpy as runtime so ABI matches
RUN pip install --no-cache-dir "maturin>=1.5,<2.0" "numpy==2.2.1"

WORKDIR /build/rust_core
COPY rust_core/ .

# Compile the Rust extension wheel for Linux
RUN maturin build --release --strip
# Output: /build/rust_core/target/wheels/rust_core-*.whl


# ── Stage 3: Final runtime image ─────────────────────────────
FROM python:3.11-slim

WORKDIR /app

# System deps for numpy/polars/psutil
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgomp1 \
    && apt-get clean && rm -rf /var/lib/apt/lists/*

# Python dependencies
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Install compiled Rust wheel
COPY --from=rust-build /build/rust_core/target/wheels/ /tmp/wheels/
RUN pip install --no-cache-dir /tmp/wheels/rust_core-*.whl && rm -rf /tmp/wheels

# Backend source — copy directly into /app so imports work as flat modules
COPY backend/ .

# Built frontend (React static files)
COPY --from=frontend-build /app/frontend/dist/ ./frontend/dist/

# Default data directory (empty — models loaded via upload or preload)
RUN mkdir -p data

# Expose port
EXPOSE 8000

# Start FastAPI — run from /app so parser/optimizer/etc resolve as local modules
CMD uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}
