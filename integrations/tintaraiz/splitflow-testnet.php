<?php
/**
 * Plugin Name: SplitFlow Testnet for Tinta Raíz
 * Description: Store managers and invited guests can test payments without placing a real order.
 * Version: 3.0.0
 * Requires Plugins: woocommerce
 */
defined('ABSPATH') || exit;
require_once __DIR__.'/rules.php';
function sftr_key() { return defined('SPLITFLOW_SIMULATION_KEY') ? SPLITFLOW_SIMULATION_KEY : getenv('SIMULATION_KEY'); }
function sftr_origin() {
    return defined('SPLITFLOW_ORIGIN') ? rtrim(SPLITFLOW_ORIGIN,'/') : 'https://splitflow.saritudev.com';
}
function sftr_plan() {
    $lines=[];$configured=false;$missing=false;
    foreach(WC()->cart->get_cart() as $item){
        $pid=$item['product_id'];
        if(get_post_meta($pid,SplitFlow_Rules::META,true)) $configured=true;
        $line=SplitFlow_Rules::line($pid,$item['quantity']);
        if(!$line)$missing=true;
        else $lines[]=$line;
    }
    if(!$configured)return null;
    if($missing || !sftr_key())return false;
    return ['action'=>'simulate','lines'=>$lines,'total'=>(string)(array_sum(array_column($lines,'cents'))*100000)];
}

function sftr_guest() {
    $value = $_COOKIE['__Host-sftr'] ?? '';
    if (!is_string($value) || !preg_match('/^([0-9]{10})\.([a-f0-9]{64})$/D', $value, $m)) return false;
    $digest = get_option('sftr_invite_hash', '');
    return $digest && (int)$m[1] > time() &&
        hash_equals(hash_hmac('sha256', $m[1].':'.$digest, wp_salt('auth')), $m[2]);
}

function sftr_invite() {
    nocache_headers();
    header('Referrer-Policy: no-referrer');
    header('X-Robots-Tag: noindex, nofollow');
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        header('Content-Type: text/html; charset=UTF-8');
        echo '<!doctype html><html lang="en"><meta charset="utf-8"><title>SplitFlow Testnet</title>
        <form method="post"><input type="hidden" name="invite"></form>
        <script>const f=document.forms[0];f.elements.invite.value=location.hash.slice(1);
        history.replaceState(null,"",location.pathname+location.search);f.submit()</script>
        <noscript>Enable JavaScript to open this invitation.</noscript></html>';
        exit;
    }
    $code = $_POST['invite'] ?? '';
    $digest = get_option('sftr_invite_hash', '');
    $value = '';
    $expiry = time()-3600;
    if (!isset($_POST['leave'])) {
        if (!is_string($code) || !$digest || !hash_equals($digest, hash('sha256', $code))) {
            wp_die('Invalid invitation.', 'SplitFlow', ['response'=>403]);
        }
        $expiry = time()+2*HOUR_IN_SECONDS;
        $value = $expiry.'.'.hash_hmac('sha256', $expiry.':'.$digest, wp_salt('auth'));
    }
    setcookie('__Host-sftr', $value, ['expires'=>$expiry,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
    $destination = wc_get_page_permalink('shop');
    if ($value !== '') {
        $shirt = wc_get_product(623); // Featured T-shirt for invited testers
        if ($shirt && $shirt->is_visible() && $shirt->is_purchasable() && $shirt->is_in_stock()) {
            $destination = $shirt->get_permalink();
        }
    }
    wp_safe_redirect($destination,303);
    exit;
}
add_action('admin_post_sftr_invite','sftr_invite');
add_action('admin_post_nopriv_sftr_invite','sftr_invite');

function sftr_allowed() {
    return (sftr_guest() || current_user_can('manage_woocommerce')) && function_exists('WC') &&
        WC()->cart && !WC()->cart->is_empty() && !is_wc_endpoint_url('order-pay');
}

add_action('before_woocommerce_init', static function () {
    if (class_exists(\Automattic\WooCommerce\Utilities\FeaturesUtil::class)) {
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility('custom_order_tables', __FILE__, true);
    }
});

add_action('plugins_loaded', static function () {
    if (!class_exists('WC_Payment_Gateway')) return;
    class SFTR_Gateway extends WC_Payment_Gateway {
        public function __construct() {
            $this->id = 'sftr_testnet';
            $this->form_fields=['enabled'=>['title'=>'Enable SplitFlow','type'=>'checkbox','label'=>'Show at classic checkout','default'=>'yes']];
            $this->init_settings();
            $this->enabled=$this->get_option('enabled','yes');
            add_action('woocommerce_update_options_payment_gateways_'.$this->id,[$this,'process_admin_options']);
            $this->title = $this->method_title = 'SplitFlow · Stellar Testnet';
            $this->method_description = 'Managers and invited guests can test payments without paying for the cart.';
            $this->order_button_text = 'Test with my wallet · Testnet';
            $this->description = 'Use test USDC with Varial (Freighter). You will not be charged in COP. No order or shipment will be created. You can skip the billing details.';
            $this->supports = ['products'];
        }
        public function is_available() {
            if($this->enabled!=='yes')return false;
            if(!sftr_allowed() || !(is_checkout() || wp_doing_ajax()))return false;
            $plan=sftr_plan();
            if($plan===false)return false;
            $this->description=sprintf('Test total · %.2f USDC. ',($plan['total']??200000000)/10000000).preg_replace('/^Test total · [0-9.,]+ USDC[.] /','',$this->description);
            return true;
        }
        public function process_payment($order_id) {
            return ['result'=>'failure'];
        }
    }
    add_filter('woocommerce_payment_gateways', static function ($methods) {
        if (sftr_guest() || current_user_can('manage_woocommerce')) $methods[] = 'SFTR_Gateway';
        return $methods;
    });
}, 20);

// Never let a Testnet selection enter the commercial order creation path.
add_action('woocommerce_before_checkout_process', static function () {
    if (sftr_guest() || ($_POST['payment_method'] ?? '') === 'sftr_testnet') {
        throw new Exception('Enable JavaScript and reload checkout to start the simulation.');
    }
});

add_filter('woocommerce_available_payment_gateways', static function ($methods) {
    if (sftr_guest() && !is_wc_endpoint_url('order-pay') && (is_checkout() || wp_doing_ajax())) {
        return array_intersect_key($methods, ['sftr_testnet'=>true]);
    }
    return $methods;
}, 999);

add_action('woocommerce_before_checkout_form', static function () {
    if (!sftr_guest()) return;
    echo '<form method="post" action="'.esc_url(admin_url('admin-post.php?action=sftr_invite')).'" class="woocommerce-info">
    <strong>SplitFlow · '.esc_html('Test mode').'</strong> '.esc_html('Skip the personal details. Scroll down to sign with your wallet.').'
    <button type="submit" name="leave" value="1">'.esc_html('Exit test mode').'</button></form>';
}, 5);

add_action('wp_enqueue_scripts', static function () {
    if (!is_checkout() || !sftr_allowed()) return;
    wp_enqueue_script('sftr', plugins_url('checkout.js', __FILE__), ['wc-checkout'], '3.0.0', true);
    wp_localize_script('sftr', 'sftrConfig', [
        'error'=>'Could not start the SplitFlow simulation. Please try again.',
        'url'=>WC_AJAX::get_endpoint('sftr_start'),
        'nonce'=>wp_create_nonce('sftr_start'),
    ]);
}, 50);

add_action('wc_ajax_sftr_start', static function () {
    check_ajax_referer('sftr_start', 'nonce');
    if (!sftr_allowed() || (get_option('woocommerce_sftr_testnet_settings',[])['enabled']??'yes')!=='yes') wp_send_json_error(null, 403);
    $attempt = $_POST['attempt'] ?? '';
    if (!is_string($attempt) || !preg_match('/^[a-f0-9]{32}$/D', $attempt)) wp_send_json_error(null,400);
    $plan=sftr_plan();
    if($plan===false)wp_send_json_error(null,400);
    $body=wp_json_encode(['attempt'=>$attempt]+($plan??[]));
    $headers=['Content-Type'=>'application/json'];
    if($plan){
        $date=time();$nonce=bin2hex(random_bytes(16));
        $headers+=['X-Time'=>$date,'X-Nonce'=>$nonce,'X-Sign'=>hash_hmac('sha256',"$date.$nonce.$body",sftr_key())];
    }
    $res = wp_remote_post(sftr_origin().'/api/orders', [
        'timeout'=>60, 'redirection'=>0, 'headers'=>$headers,'body'=>$body
    ]);
    $data = json_decode(wp_remote_retrieve_body($res),true);
    if (wp_remote_retrieve_response_code($res) !== 200 || ($plan && ($data['splitTotal']??'')!==$plan['total']) ||
        !preg_match('/^[a-f0-9]{32}$/D', $data['id'] ?? '') ||
        !preg_match('/^[a-f0-9]{32}$/D', $data['token'] ?? '')) wp_send_json_error(null,502);
    WC()->session->set('sftr_last', [$data['id'], $data['token'], get_current_user_id()]);
    wp_send_json_success(sftr_origin().'/checkout?store=tintaraiz#'.$data['id'].'.'.$data['token']);
});

add_action('woocommerce_before_checkout_form', static function () {
    if (!sftr_allowed()) return;
    $last = WC()->session->get('sftr_last');
    if (!$last || $last[2] !== get_current_user_id()) return;
    $res = wp_remote_get(sftr_origin().'/api/orders/'.$last[0], [
        'timeout'=>6, 'redirection'=>0, 'headers'=>['Authorization'=>'Bearer '.$last[1]],
    ]);
    $data = json_decode(wp_remote_retrieve_body($res),true);
    $states = ['Open'=>'pending','Paid'=>'payment confirmed','Settled'=>'settled','Refunded'=>'refunded','Expired'=>'expired'];
    $status = $states[$data['status'] ?? ''] ?? null;
    if ($status) wc_print_notice('SplitFlow Testnet · Last simulation #'.esc_html(substr($last[0],0,8)).' · '.$status.'. Your cart is still unpaid.', 'notice');
});
