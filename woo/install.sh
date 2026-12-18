#!/bin/sh
set -eu
run_wp() {
  php -d memory_limit=512M /usr/local/bin/wp "$@"
}
if ! run_wp core is-installed; then
  run_wp core install --url="$STORE_URL" --title=Tinta-Raiz --admin_user=demo --admin_password="$WP_PASSWORD" --admin_email=demo@example.org --skip-email
fi
run_wp plugin is-installed woocommerce || run_wp plugin install woocommerce
run_wp plugin activate woocommerce splitflow
run_wp eval-file wp-content/plugins/splitflow/catalog.php
