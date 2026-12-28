<?php
defined('ABSPATH') || exit;

// Only replace the single-product demo. Leave other WooCommerce catalogs alone.
add_filter('template_include', function ($template) {
    if (!function_exists('is_shop') || (!is_shop() && !is_product())) return $template;
    $id = wc_get_product_id_by_sku('SF-01');
    if (!$id || get_post_status($id) !== 'publish' || post_password_required($id)) return $template;
    if (is_product() && get_queried_object_id() !== $id) return $template;
    if (is_shop() && (is_search() || (int) wp_count_posts('product')->publish !== 1)) return $template;
    $item = wc_get_product($id);
    if (!$item || !$item->is_type('simple') || !$item->is_sold_individually()) return $template;
    return __DIR__.'/horizon.php';
}, 99);

add_filter('woocommerce_cart_item_thumbnail', function ($image, $line) {
    if ($line['data']->get_sku() !== 'SF-01' || $line['data']->get_image_id() || !is_file(__DIR__.'/horizon.png')) return $image;
    return '<img src="'.esc_url(plugins_url('horizon.png', __FILE__)).'" alt="Horizon T-shirt">';
}, 10, 2);
