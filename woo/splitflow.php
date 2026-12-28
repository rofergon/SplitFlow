<?php
/**
 * Plugin Name: SplitFlow Testnet
 * Description: Configurable product payouts for classic checkout. Testnet only.
 * Requires Plugins: woocommerce
 * Version: 3.0.0
 */
defined('ABSPATH') || exit;
require_once __DIR__.'/rules.php';
require_once __DIR__.'/storefront.php';
add_action('before_woocommerce_init', function () {
    if (class_exists(\Automattic\WooCommerce\Utilities\FeaturesUtil::class)) {
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility('custom_order_tables', __FILE__, true);
    }
});
function sf_request($path, $data) {
    $body = wp_json_encode($data);
    $date = time();
    $nonce = bin2hex(random_bytes(16));
    $sign = hash_hmac('sha256', "$date.$nonce.$body", getenv('HMAC_KEY'));
    $response = wp_remote_post(getenv('API_URL').$path, [
        'timeout'=>80, 'redirection'=>0, 'body'=>$body, 'headers'=>[
            'Content-Type'=>'application/json','X-Time'=>$date,'X-Nonce'=>$nonce,'X-Sign'=>$sign
        ]
    ]);
    if (is_wp_error($response) || wp_remote_retrieve_response_code($response)!==200) return false;
    return json_decode(wp_remote_retrieve_body($response),true);
}
add_action('plugins_loaded', function(){
    if (!class_exists('WC_Payment_Gateway')) return;
    class WC_SplitFlow extends WC_Payment_Gateway {
        public function __construct(){
            $this->id='splitflow';
            $this->method_title=$this->title='SplitFlow · Stellar Testnet';
            $this->description='Test USDC only. Use fictional details only.';
            $this->form_fields=['enabled'=>['title'=>'Enable SplitFlow','type'=>'checkbox','label'=>'Show at classic checkout','default'=>'yes']];
            $this->form_fields['hold']=[
                'title'=>'Payout schedule (v3)', 'type'=>'select','default'=>'90',
                'options'=>['90'=>'90 seconds (demo)','86400'=>'After 24 hours','604800'=>'After 7 days','delivery'=>'90 seconds after delivery confirmation, 30 days at most']
            ];
            $this->init_settings();
            $this->enabled=$this->get_option('enabled','yes');
            add_action('woocommerce_update_options_payment_gateways_'.$this->id,[$this,'process_admin_options']);
            $this->supports=['products','refunds'];
        }
        public function is_available(){
            if($this->enabled!=='yes')return false;
            if (!getenv('API_URL') || !getenv('HMAC_KEY') || get_woocommerce_currency() !== 'USD') return false;
            if (!WC()->cart) return true;
            $items = array_values(WC()->cart->get_cart());
            foreach($items as $item){
                if(!SplitFlow_Rules::line($item['product_id'],$item['quantity'],SplitFlow_Rules::cents(wc_format_decimal($item['line_total'],2)))) {
                    return count($items)===1 && $item['data']->get_sku()==='SF-01' && !get_post_meta($item['product_id'],SplitFlow_Rules::META,true)
                        && (int)$item['quantity']===1 && (float)WC()->cart->get_total('edit')===20.0;
                }
            }
            return !empty($items);
        }
        public function process_payment($order_id){
            if($this->enabled!=='yes')return ['result'=>'failure'];
            $order=wc_get_order($order_id);
            $cents=SplitFlow_Rules::cents($order->get_total());
            if ($order->get_currency()!=='USD' || $cents<=0 || !$order->needs_payment()) return ['result'=>'failure'];
            $payload=$order->get_meta('_sf_snapshot');
            if(!$payload){
                $payload=['action'=>'create','woo'=>(string)$order_id,'attempt'=>substr(hash('sha256',$order->get_order_key()),0,32),'total'=>(string)($cents*100000)];
                $schedule=$this->get_option('hold','90');
                $payload['delivery']=$schedule==='delivery';
                $payload['hold']=$payload['delivery'] ? 2592000 : (int)$schedule;
                $items=$order->get_items();
                $lines=[];$extra=$cents;
                foreach($items as $item){
                    $pid=$item->get_product_id();
                    $line=SplitFlow_Rules::line($pid,$item->get_quantity(),SplitFlow_Rules::cents($item->get_total()));
                    if(!$line){
                        if(count($items)===1 && $pid===wc_get_product_id_by_sku('SF-01') && !get_post_meta($pid,SplitFlow_Rules::META,true) && $item->get_quantity()===1 && $cents===2000) break;
                        wc_add_notice('Check SplitFlow rules for every product.','error');
                        return ['result'=>'failure'];
                    }
                    $lines[]=$line;$extra-=$line['cents'];
                }
                if(!$items || $extra<0) return ['result'=>'failure'];
                if($lines){
                    if($extra>0)$lines[]=['product'=>'Shipping, fees and taxes','quantity'=>1,'cents'=>$extra,'rules'=>[]];
                    $payload['lines']=$lines;
                }
                $order->update_meta_data('_sf_snapshot',$payload);
                $order->save();
            }
            if($payload['total']!==(string)($cents*100000))return ['result'=>'failure'];
            $r=sf_request('/orders',$payload);
            if (!$r || (isset($payload['lines']) && ($r['splitTotal']??'')!==$payload['total'])) { wc_add_notice('Could not create the order on Testnet. Please try again.','error');return ['result'=>'failure']; }
            $order->update_meta_data('_sf_id',$r['id']);
            $order->save();
            return ['result'=>'success','redirect'=>$r['url']];
        }
        public function process_refund($order_id,$amount=null,$reason=''){
            if (!current_user_can('edit_shop_orders') || !$amount) return false;
            $order=wc_get_order($order_id);
            $id=$order->get_meta('_sf_id');
            // WooCommerce saves the new refund before calling the gateway.
            $cents=SplitFlow_Rules::cents(wc_format_decimal($order->get_total_refunded(),2));
            if(!$id || $cents<=0 || $cents>SplitFlow_Rules::cents($order->get_total())) return false;
            $new_cents=SplitFlow_Rules::cents(wc_format_decimal($amount,2));
            if($new_cents<=0 || $new_cents>$cents)return false;
            $target=(string)($cents*100000);
            $previous=(string)(($cents-$new_cents)*100000);
            $r=sf_request('/orders/'.$id,['action'=>'refund','id'=>$id,'target'=>$target,'previous'=>$previous]);
            if(!$r || ($r['refunded']??'')!==$target)
                return new WP_Error('splitflow_refund','Check the refund window and contract. Partial refunds require v3. Verify the receipt before retrying.');
            return true;
        }
    }
    add_filter('woocommerce_payment_gateways',function($methods){$methods[]='WC_SplitFlow';return $methods;});
});
add_action('woocommerce_api_splitflow',function(){
    if(!getenv('HMAC_KEY') || !getenv('API_URL')){status_header(503);exit;}
    $body=file_get_contents('php://input');
    $date=$_SERVER['HTTP_X_TIME']??'';
    $nonce=$_SERVER['HTTP_X_NONCE']??'';
    $sign=hash_hmac('sha256',"$date.$nonce.$body",getenv('HMAC_KEY'));
    if(abs(time()-(int)$date)>300 || !hash_equals($sign,$_SERVER['HTTP_X_SIGN']??'') || !add_option('sf_nonce_'.$nonce,1,'',false)) {status_header(403);exit;}
    $b=json_decode($body,true);
    $o=wc_get_order($b['woo']);
    $id=$b['id'];
    if(!$o || $o->get_meta('_sf_id')!==$id || $o->get_payment_method()!=='splitflow' || $o->get_currency()!=='USD'){status_header(409);exit;}
    $r=sf_request('/orders/'.$id,['action'=>'status','id'=>$id]);
    if(!$r || ($r['total']??'')!==(string)(SplitFlow_Rules::cents($o->get_total())*100000) || !in_array($r['status'],['Paid','Settled','Refunded'],true)){status_header(503);exit;}
    foreach($r['events'] as $event){
        if($event['kind']==='Paid' && !$o->get_transaction_id()) $o->payment_complete($event['hash']);
    }
    if(!$o->get_transaction_id()){status_header(503);exit;}
    $remaining=intdiv((int)($r['refunded']??0),100000)-SplitFlow_Rules::cents(wc_format_decimal($o->get_total_refunded(),2));
    if($remaining>0){
        $result=wc_create_refund(['order_id'=>$o->get_id(),'amount'=>wc_format_decimal($remaining/100,2),'refund_payment'=>false,'reason'=>'Stellar Testnet']);
        if(is_wp_error($result)){status_header(503);exit;}
    }
    echo 'ok'; exit;
});
// Only managers can exchange a signed request for a short-lived dashboard.
add_action('admin_menu',static function(){
    add_submenu_page('woocommerce','SplitFlow','SplitFlow','manage_woocommerce','splitflow',static function(){
        echo '<div class="wrap"><h1>SplitFlow · Stellar Testnet</h1><p>'.esc_html('Orders, partner payouts and reports').'</p><form method="post" action="'.esc_url(admin_url('admin-post.php')).'">';
        wp_nonce_field('sf_portal');
        echo '<input type="hidden" name="action" value="sf_portal">';
        submit_button('Open dashboard');
        echo '</form></div>';
    });
});
add_action('admin_post_sf_portal',static function(){
    if(!current_user_can('manage_woocommerce'))wp_die('Forbidden', '', ['response'=>403]);
    check_admin_referer('sf_portal');
    $result=sf_request('/portal/session',['action'=>'portal']);
    if(empty($result['url']))wp_die('SplitFlow API unavailable.');
    nocache_headers();
    wp_redirect($result['url'],303);
    exit;
});
add_filter('woocommerce_order_actions',static function($actions,$order){
    if($order && $order->get_payment_method()==='splitflow' && $order->is_paid() &&
        !empty($order->get_meta('_sf_snapshot')['delivery']) && !$order->get_meta('_sf_delivered'))
        $actions['sf_delivered']='SplitFlow · Confirm delivery and release in 90 s';
    return $actions;
},10,2);
add_action('woocommerce_order_action_sf_delivered',static function($order){
    if(!current_user_can('edit_shop_orders') || $order->get_payment_method()!=='splitflow' || !$order->is_paid())return;
    $id=$order->get_meta('_sf_id');
    $r=sf_request('/orders/'.$id,['action'=>'delivered','id'=>$id]);
    $ok=$r && $r['status']==='Paid' && !$r['delivery'];
    if($ok){$order->update_meta_data('_sf_delivered','yes');$order->save();}
    $order->add_order_note($ok?'SplitFlow delivery confirmed.':'SplitFlow could not confirm delivery. Check the receipt.');
});
add_filter('woocommerce_currency_symbol',function($s,$c){return $c==='USD'?'USDC ':$s;},10,2);

// Dedicated Testnet shop. Keep personal data out of the exercise.
add_filter('woocommerce_checkout_fields',function($fields){
    $fields['billing']=array_intersect_key($fields['billing'],array_flip(['billing_first_name','billing_last_name','billing_email']));
    unset($fields['order']['order_comments']);
    return $fields;
});
add_filter('woocommerce_checkout_get_value',function($value,$key){
    return ['billing_first_name'=>'Demo','billing_last_name'=>'Stellar','billing_email'=>'demo@example.org'][$key]??$value;
},10,2);
