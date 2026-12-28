<?php
defined('WP_CLI') || exit;
if (($args[0] ?? '') === 'portal') {
    $r=sf_request('/portal/session',['action'=>'portal']);
    if (empty($r['url'])) WP_CLI::error('No dashboard session.');
    echo 'session '.wp_parse_url($r['url'],PHP_URL_FRAGMENT).PHP_EOL;
    return;
}
if (($args[0] ?? '') === 'partial') {
    $user=get_user_by('login','demo');
    if (!$user) WP_CLI::error('Demo admin required.');
    wp_set_current_user($user->ID);
    $order=wc_get_order($args[1]);
    if (!$order || !$order->is_paid() || $order->get_transaction_id()!==$args[2] || $order->get_total_refunded())
        WP_CLI::error('Unexpected demo payment.');
    $refund=wc_create_refund(['order_id'=>$order->get_id(),'amount'=>'5.00','refund_payment'=>true,'reason'=>'SplitFlow v3 Testnet']);
    if(is_wp_error($refund)) WP_CLI::error($refund->get_error_message());
    if((float)wc_get_order($order->get_id())->get_total_refunded()!==5.0)WP_CLI::error('Unexpected refund.');
    WP_CLI::success('WooCommerce recorded the partial refund.');
    return;
}
if (($args[0] ?? '') === 'verify') {
    $order = wc_get_order($args[1]);
    if (!$order || !$order->is_paid() || $order->get_transaction_id() !== $args[2]) {
        WP_CLI::error('WooCommerce has not recorded the expected Stellar payment.');
    }
    WP_CLI::success('WooCommerce recorded the payment.');
    return;
}
$o=wc_create_order();
$o->add_product(wc_get_product(wc_get_product_id_by_sku('SF-01')),1);
$o->set_payment_method('splitflow');
$o->calculate_totals();
$g=new WC_SplitFlow();
$r=$g->process_payment($o->get_id());
if($r['result']!=='success'||$g->process_payment($o->get_id())!==$r)throw new Exception('Registration error');
echo 'Woo #'.$o->get_id().' '.wc_get_order($o->get_id())->get_meta('_sf_id').PHP_EOL;
