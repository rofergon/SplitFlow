<?php
defined('WP_CLI') || exit;
$o=wc_create_order();
$o->add_product(wc_get_product(wc_get_product_id_by_sku('SF-01')),1);
$o->set_payment_method('splitflow');
$o->calculate_totals();
$g=new WC_SplitFlow();
$r=$g->process_payment($o->get_id());
if($r['result']!=='success'||$g->process_payment($o->get_id())!==$r)throw new Exception('Registration error');
echo 'Woo #'.$o->get_id();
