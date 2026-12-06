# Task 0097: "a plain Linux server" for the install proof on the Mac: Ubuntu 24.04 with systemd (so the runbook's service
# file runs word for word), Java 21, unzip, curl and the PostgreSQL 16 client (backup). Nothing of Vero is in the image:
# the package is copied in and installed from the runbook. Run with --privileged (systemd needs it in a container).
FROM ubuntu:24.04
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends systemd systemd-sysv dbus \
      openjdk-21-jre-headless unzip curl ca-certificates postgresql-client \
 && apt-get clean && rm -rf /var/lib/apt/lists/*
STOPSIGNAL SIGRTMIN+3
CMD ["/sbin/init"]
