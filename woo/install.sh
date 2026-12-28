#!/bin/sh
set -eu
run_wp() {
  php -d memory_limit=512M /usr/local/bin/wp --url="$STORE_URL" "$@"
}
if ! run_wp core is-installed; then
  run_wp core install --title=Tinta-Raiz --admin_user=demo --admin_password="$WP_PASSWORD" --admin_email=demo@example.org --skip-email
fi
run_wp plugin is-installed woocommerce --skip-plugins || run_wp plugin install woocommerce
if ! run_wp plugin is-active woocommerce --skip-plugins || ! run_wp plugin is-active splitflow --skip-plugins; then
  run_wp plugin activate woocommerce splitflow --context=frontend
fi
run_wp eval-file wp-content/plugins/splitflow/catalog.php
