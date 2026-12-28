#!/bin/sh
# Start Apache on the port Railway assigns ($PORT), default 80.
set -e

# mod_php needs exactly one MPM: prefork. Make sure event/worker are off, even if
# something enabled them after the build (Apache refuses to start with two).
rm -f /etc/apache2/mods-enabled/mpm_event.* /etc/apache2/mods-enabled/mpm_worker.*
[ -e /etc/apache2/mods-enabled/mpm_prefork.load ] || a2enmod -q mpm_prefork

PORT="${PORT:-80}"
sed -ri "s/^Listen [0-9]+/Listen ${PORT}/" /etc/apache2/ports.conf
sed -ri "s/<VirtualHost \*:[0-9]+>/<VirtualHost *:${PORT}>/" /etc/apache2/sites-available/000-default.conf

# Railway handles https in front of Apache. Without this, redirects point to
# http://<site>:$PORT, which visitors can't reach. The host name still comes from the request.
SITE=/etc/apache2/sites-available/000-default.conf
grep -q "ServerName https://" "$SITE" || sed -ri "s#^<VirtualHost .*#&\n\tServerName https://localhost:443#" "$SITE"

# NOINDEX=1 keeps search engines away from the test site.
if [ "${NOINDEX:-0}" = "1" ]; then
  a2enconf -q noindex
fi

exec apache2-foreground
