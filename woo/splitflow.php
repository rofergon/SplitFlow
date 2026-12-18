<?php
/**
 * Plugin Name: SplitFlow Testnet
 * Version: 0.1.0
 */
defined('ABSPATH') || exit;
function sf_request($path, $data) {
    $body = wp_json_encode($data);
    $date = time();
    $nonce = bin2hex(random_bytes(16));
    $sign = hash_hmac('sha256', "$date.$nonce.$body", getenv('HMAC_KEY'));
    $response = wp_remote_post(getenv('API_URL').$path, [
        'timeout'=>80, 'body'=>$body, 'headers'=>[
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
            $this->description='20 test USDC. Use fictional details only.';
            $this->enabled='yes';
            $this->supports=['products','refunds'];
        }
        public function is_available(){
            return !WC()->cart || (float)WC()->cart->get_total('edit')===20.0;
        }
        public function process_payment($order_id){
            $order=wc_get_order($order_id);
            if ((float)$order->get_total()!==20.0 || $order->is_paid()) return ['result'=>'failure'];
            $attempt=substr(hash('sha256',$order->get_order_key()),0,32);
            $r=sf_request('/orders',['action'=>'create','woo'=>(string)$order_id,'attempt'=>$attempt,'total'=>(string)round($order->get_total()*10000000)]);
            if (!$r) { wc_add_notice('Could not create the order on Testnet. Please try again.','error');return ['result'=>'failure']; }
            $order->update_meta_data('_sf_id',$r['id']);
            $order->save();
            return ['result'=>'success','redirect'=>$r['url']];
        }
        public function process_refund($order_id,$amount=null,$reason=''){
            if (!current_user_can('edit_shop_orders') || (float)$amount!==20.0) return false;
            $id=wc_get_order($order_id)->get_meta('_sf_id');
            $r=sf_request('/orders/'.$id,['action'=>'refund','id'=>$id]);
            return $r && $r['status']==='Refunded';
        }
    }
    add_filter('woocommerce_payment_gateways',function($methods){$methods[]='WC_SplitFlow';return $methods;});
});
add_action('woocommerce_api_splitflow',function(){
    $body=file_get_contents('php://input');
    $date=$_SERVER['HTTP_X_TIME']??'';
    $nonce=$_SERVER['HTTP_X_NONCE']??'';
    $sign=hash_hmac('sha256',"$date.$nonce.$body",getenv('HMAC_KEY'));
    if(abs(time()-(int)$date)>300 || !hash_equals($sign,$_SERVER['HTTP_X_SIGN']??'') || !add_option('sf_nonce_'.$nonce,1,'',false)) {status_header(403);exit;}
    $b=json_decode($body,true);
    $o=wc_get_order($b['woo']);
    $id=$b['id'];
    if(!$o || $o->get_meta('_sf_id')!==$id || $o->get_payment_method()!=='splitflow' || (float)$o->get_total()!==20.0){status_header(409);exit;}
    $r=sf_request('/orders/'.$id,['action'=>'status','id'=>$id]);
    if(!$r || !in_array($r['status'],['Paid','Settled','Refunded'],true)){status_header(503);exit;}
    foreach($r['events'] as $event){
        if($event['kind']==='Paid' && !$o->get_transaction_id()) $o->payment_complete($event['hash']);
    }
    if(!$o->get_transaction_id()){status_header(503);exit;}
    if($r['status']==='Refunded' && !$o->get_total_refunded()){
        $result=wc_create_refund(['order_id'=>$o->get_id(),'amount'=>20,'refund_payment'=>false,'reason'=>'Stellar Testnet']);
        if(is_wp_error($result)){status_header(503);exit;}
    }
    echo 'ok'; exit;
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
