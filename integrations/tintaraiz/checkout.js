jQuery(function ($) {
  let pending = false;
  let attempt;
  $('form.checkout').on('checkout_place_order_sftr_testnet', function () {
    if (pending) return false;
    pending = true;
    attempt ||= crypto.randomUUID().replaceAll('-', '');
    const button = $('#place_order').prop('disabled', true);
    $.post(sftrConfig.url, { nonce: sftrConfig.nonce, attempt })
      .done(function (response) {
        if (response.success) window.location.assign(response.data);
        else retry();
      })
      .fail(retry);
    function retry() {
      pending = false;
      button.prop('disabled', false);
      window.alert(sftrConfig.error);
    }
    return false;
  });
});
