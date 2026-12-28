<?php
defined('ABSPATH') || exit;
$shirt = wc_get_product(wc_get_product_id_by_sku('SF-01'));
$cart = WC()->cart;
$added = $cart->find_product_in_cart($cart->generate_cart_id($shirt->get_id()));
wp_enqueue_style('sf-horizon', plugins_url('horizon.css', __FILE__), [], filemtime(__DIR__.'/horizon.css'));
?>
<!doctype html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo('charset'); ?>">
<meta name="viewport" content="width=device-width, initial-scale=1">
<?php wp_head(); ?>
</head>
<body class="horizon">
<?php wp_body_open(); ?>
<div class="banner"><?php echo esc_html('Stellar Testnet demo'); ?> &nbsp; · &nbsp; <?php echo esc_html('No real charges or shipping'); ?></div>
<header>
  <a class="brand" href="<?php echo esc_url(home_url('/')); ?>"><span aria-hidden="true">✳</span> Tinta Raíz</a>
  <a class="bag" href="<?php echo esc_url(wc_get_cart_url()); ?>">
    <svg aria-hidden="true" width="21" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 7h16l1 15H3zM8 10V6a4 4 0 0 1 8 0v4"/></svg>
    <?php echo esc_html('Cart'); ?> (<?php echo (int) $cart->get_cart_contents_count(); ?>)
  </a>
</header>
<?php wc_print_notices(); ?>
<main>
  <figure>
    <?php if (is_file(__DIR__.'/horizon.png')) : ?>
      <img fetchpriority="high" src="<?php echo esc_url(plugins_url('horizon.png', __FILE__)); ?>" alt="<?php echo esc_attr('Tinta Raíz shirt with a tropical print'); ?>">
    <?php else : ?>
      <?php echo $shirt->get_image('woocommerce_single'); ?>
    <?php endif; ?>
    <figcaption>01 / Horizon</figcaption>
  </figure>
  <section>
    <div class="edition">Tinta Raíz &nbsp; / &nbsp; <?php echo esc_html('Graphic tees'); ?></div>
    <h1><?php echo esc_html($shirt->get_name()); ?></h1>
    <div class="amount"><?php echo esc_html(number_format_i18n(wc_get_price_to_display($shirt), 2)); ?> USDC</div>
    <p><?php echo esc_html('A coastal sunset in deep green and burnt orange, printed on natural cotton.'); ?></p>
    <div class="spec"><i></i> <?php echo esc_html('Natural cream'); ?> <span><?php echo esc_html('Size M'); ?></span></div>
    <?php if ($added) : ?>
      <a class="buy" href="<?php echo esc_url(wc_get_cart_url()); ?>"><?php echo esc_html('View cart'); ?> <span>→</span></a>
    <?php elseif ($shirt->is_purchasable() && $shirt->is_in_stock()) : ?>
      <form method="post" action="<?php echo esc_url(wc_get_cart_url()); ?>">
        <button class="buy" name="add-to-cart" value="<?php echo (int) $shirt->get_id(); ?>"><?php echo esc_html('Add to cart'); ?> <span>→</span></button>
      </form>
    <?php else : ?><p><?php echo esc_html('Out of stock'); ?></p><?php endif; ?>
    <small><?php echo esc_html('Pay with'); ?> <strong>SplitFlow</strong> <?php echo esc_html('on Stellar · Test USDC only'); ?></small>
    <details><summary><?php echo esc_html('How does this demo work?'); ?></summary>
      <p><?php echo esc_html('Use fictional details and pay with test tokens. The payment is distributed after the refund window shown at checkout. No item will be shipped.'); ?></p>
    </details>
  </section>
</main>
<?php wp_footer(); ?>
</body>
</html>
