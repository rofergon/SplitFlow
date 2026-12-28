<?php
defined('WP_CLI') || exit;
if (!class_exists('WC_SplitFlow') || !isset(WC()->payment_gateways()->payment_gateways()['splitflow'])) {
    WP_CLI::error('SplitFlow is not registered. Check that WooCommerce and SplitFlow are active.');
}
// Older demo stores already have the product. Preserve their pages and settings.
if (wc_get_product_id_by_sku('SF-01')) {
    WP_CLI::success('SplitFlow demo already installed.');
    return;
}
update_option('woocommerce_coming_soon','no');
update_option('woocommerce_currency','USD');
update_option('woocommerce_enable_guest_checkout','yes');
update_option('woocommerce_calc_taxes','no');
update_option('blogname','Tinta Raíz · Testnet');
WC_Install::create_pages();
wp_update_post(['ID'=>wc_get_page_id('checkout'),'post_content'=>'[woocommerce_checkout]']);
wp_update_post(['ID'=>wc_get_page_id('cart'),'post_content'=>'[woocommerce_cart]']);
$p=new WC_Product_Simple(wc_get_product_id_by_sku('SF-01'));
$p->set_name('Horizon T-shirt');
$p->set_sku('SF-01');
$p->set_regular_price('20');
$p->set_virtual(true);
$p->set_sold_individually(true);
$p->set_status('publish');
$p->set_description('Natural cotton · Size M · Demo purchase only. Nothing will be shipped. Use fictional details.');
$p->save();
update_option('show_on_front','page');
update_option('page_on_front',wc_get_page_id('shop'));
WP_CLI::success('SplitFlow demo installed at '.home_url('/'));
