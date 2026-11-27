FROM node@sha256:8fa96264f302f58bbb13aa7339c541547b56975766ce956c875da149452a3e40 AS node
FROM rust@sha256:0e2bcaef56d041a486784e54104a81aebe0da44bd03019bd70bc0401e42e4a97

COPY --from=node /usr/local/bin/node /usr/local/bin/node
RUN rustup target add wasm32-unknown-unknown
ENV CARGO_TARGET_DIR=/build
WORKDIR /workspace
ENTRYPOINT ["node", "scripts/build-decompiler.mjs"]
