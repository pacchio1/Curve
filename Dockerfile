# Toolchain mobile dentro Docker (nessun componente pesante resta sull'host).
# Le build iOS NON avvengono qui (servono macOS): girano su GitHub Actions.
# Build: docker compose build
FROM node:22-bookworm

ENV DEBIAN_FRONTEND=noninteractive

# Librerie di build generiche (node-gyp / pacchetti npm nativi)
RUN apt-get update && apt-get install -y --no-install-recommends \
      git curl wget unzip zip ca-certificates \
      openjdk-17-jdk \
      python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

# --- Android SDK (opzionale: serve solo per build Android locali) ---
ENV ANDROID_HOME=/opt/android-sdk \
    PATH=/opt/android-sdk/cmdline-tools/latest/bin:/opt/android-sdk/platform-tools:/opt/android-sdk/build-tools/36.0.0:${PATH}

ARG CMDLINE_TOOLS_URL=https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
RUN curl -fsSL "$CMDLINE_TOOLS_URL" -o /tmp/clt.zip \
 && mkdir -p "${ANDROID_HOME}/cmdline-tools" \
 && unzip -q /tmp/clt.zip -d "${ANDROID_HOME}/cmdline-tools" \
 && mv "${ANDROID_HOME}/cmdline-tools/cmdline-tools" "${ANDROID_HOME}/cmdline-tools/latest" \
 && rm /tmp/clt.zip \
 && yes | sdkmanager --licenses > /dev/null \
 && sdkmanager --install "platform-tools" "platforms;android-36" "build-tools;36.0.0"

# --- Watchman (file watching di Metro, opzionale) ---
# Scarica l'asset linux precompilato da github.com/facebook/watchman/releases
# (file "watchman-<versione>-linux.zip"), scompatta e copia i binari:
# RUN curl -fsSL "<URL-release-linux>" -o /tmp/watchman.zip \
#  && unzip -q /tmp/watchman.zip -d /tmp/wm \
#  && cp /tmp/wm/bin/watchman* /usr/local/bin/

WORKDIR /project
CMD ["bash"]
