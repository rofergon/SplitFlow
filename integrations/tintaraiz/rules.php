<?php
defined('ABSPATH') || exit;
// In the repository both gateways share the same implementation.
// The packaging script replaces this loader with the standalone module.
require_once __DIR__.'/../../woo/rules.php';
