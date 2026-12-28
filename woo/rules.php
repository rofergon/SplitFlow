<?php
defined('ABSPATH') || exit;
if (!class_exists('SplitFlow_Rules')) {
final class SplitFlow_Rules {
    const META = '_splitflow_rules_v2';
    static function valid_account($account) {
        if(!preg_match('/^G[A-Z2-7]{55}$/D',$account))return false;
        $bytes=[];$bits=$buffer=0;
        foreach(str_split($account) as $char){
            $buffer=($buffer<<5)|strpos('ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',$char);
            $bits+=5;
            if($bits>=8){
                $bits-=8;$bytes[]=$buffer>>$bits;
                $buffer&=(1<<$bits)-1;
            }
        }
        if($bytes[0]!==48)return false;
        $crc=0;
        foreach(array_slice($bytes,0,33) as $byte){
            $crc^=$byte<<8;
            for($i=0;$i<8;$i++)$crc=(($crc<<1)^(($crc&32768)?0x1021:0))&65535;
        }
        return $crc===($bytes[33]|($bytes[34]<<8));
    }
    static function cents($value) {
        if (!is_scalar($value) || !preg_match('/^([0-9]{1,8})(?:[.,]([0-9]{1,2}))?$/D', trim((string)$value), $m)) return -1;
        return (int)$m[1]*100+(int)str_pad($m[2]??'',2,'0');
    }
    static function box($post) {
        if (!current_user_can('manage_woocommerce')) return;
        wp_nonce_field('sf_product_'.$post->ID,'sf_product_nonce');
        $cfg=get_post_meta($post->ID,self::META,true);
        ?>
        <p><label><input type="checkbox" name="sf_on" <?php checked(!empty($cfg)); ?>> <?php echo esc_html('Enable SplitFlow payouts for this product and its variations'); ?></label></p>
        <p><label><?php echo esc_html('Test price per unit (USDC)'); ?>
        <input type="number" name="sf_price" min="0.01" step="0.01" placeholder="20.00" value="<?php echo esc_attr(isset($cfg['price'])?$cfg['price']/100:''); ?>"></label>
        <?php echo esc_html('Tinta Raíz simulations only. USD stores use the line total after discounts.'); ?></p>
        <p><?php echo esc_html('Fixed amounts apply per unit. Percentages apply to the full line total. Leave a positive balance for the store. Each cart supports up to nine provider wallets. Optionally set a quantity threshold and replacement rate for the whole line.'); ?></p>
        <div id="sf-list">
        <?php foreach (($cfg['rules']??[]) as $rule) self::row($rule); ?>
        </div>
        <template id="sf-template"><?php self::row([]); ?></template>
        <button type="button" class="button" id="sf-add"><?php echo esc_html('+ Add provider'); ?></button>
        <label><?php echo esc_html('Preview quantity'); ?> <input id="sf-qty" type="number" min="1" value="1" style="width:90px"></label>
        <p id="sf-summary" aria-live="polite"></p>
        <script>
        (() => {
            const list=document.querySelector('#sf-list'), price=document.querySelector('[name=sf_price]');
            const qty=document.querySelector('#sf-qty');
            function refresh(){
                let fixed=0,percent=0;
                for(const row of list.children){
                    const from=Number(row.querySelector('[name="sf_from[]"]').value);
                    const v=Number(row.querySelector(from>=2 && Number(qty.value)>=from?'[name="sf_tier[]"]':'[name="sf_value[]"]').value);
                    if(row.querySelector('select').value==='fixed')fixed+=v;else percent+=v;
                }
                const amount=Number(price.value), rest=amount*(1-percent/100)-fixed;
                document.querySelector('#sf-summary').textContent='Providers · '+fixed.toFixed(2)+' USDC per unit + '+percent.toFixed(2)+'%.'+
                    (amount?' Store · '+(rest*Number(qty.value)).toFixed(4)+' USDC.':'');
                document.querySelector('#sf-add').disabled=list.children.length>=9;
            }
            document.querySelector('#sf-add').onclick=()=>{list.append(document.querySelector('#sf-template').content.cloneNode(true));refresh()};
            list.onclick=e=>{if(e.target.matches('button')){e.target.parentNode.remove();refresh()}};
            list.oninput=price.oninput=qty.oninput=refresh;refresh();
        })();
        </script>
        <?php
    }
    static function row($r) { ?>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
        <input name="sf_name[]" maxlength="40" aria-label="<?php echo esc_attr('Provider'); ?>" placeholder="<?php echo esc_attr('Provider'); ?>" value="<?php echo esc_attr($r['name']??''); ?>">
        <input style="flex:1;min-width:240px" name="sf_account[]" aria-label="<?php echo esc_attr('Stellar account'); ?>" placeholder="<?php echo esc_attr('Public Stellar address (G…)'); ?>" value="<?php echo esc_attr($r['account']??''); ?>">
        <select name="sf_kind[]" aria-label="<?php echo esc_attr('Rule'); ?>"><option value="fixed"><?php echo esc_html('USDC / unit'); ?></option><option value="bps" <?php selected($r['kind']??'','bps'); ?>><?php echo esc_html('% of line total'); ?></option></select>
        <input style="width:95px" type="number" step="0.01" min="0.01" aria-label="<?php echo esc_attr('Value'); ?>" name="sf_value[]" value="<?php echo esc_attr(isset($r['value'])?$r['value']/100:''); ?>">
        <input style="width:92px" type="number" step="1" min="2" aria-label="<?php echo esc_attr('From quantity'); ?>" placeholder="<?php echo esc_attr('From qty'); ?>" name="sf_from[]" value="<?php echo esc_attr($r['from']??''); ?>">
        <input style="width:92px" type="number" step="0.01" min="0.01" aria-label="<?php echo esc_attr('Volume rate'); ?>" placeholder="<?php echo esc_attr('New rate'); ?>" name="sf_tier[]" value="<?php echo esc_attr(isset($r['tier'])?$r['tier']/100:''); ?>">
        <button class="button" type="button"><?php echo esc_html('Remove'); ?></button></div>
    <?php }
    static function save($product) {
        if (!current_user_can('manage_woocommerce') || !current_user_can('edit_post',$product->get_id()) ||
            !wp_verify_nonce($_POST['sf_product_nonce']??'','sf_product_'.$product->get_id())) return;
        if(empty($_POST['sf_on'])) { $product->delete_meta_data(self::META);return; }
        $price=($_POST['sf_price']??'')===''?null:self::cents($_POST['sf_price']);
        $rules=[];
        foreach(($_POST['sf_name']??[]) as $i=>$name){
            $name=sanitize_text_field(wp_unslash($name));
            $account=strtoupper(trim($_POST['sf_account'][$i]??''));
            $kind=$_POST['sf_kind'][$i]??'';
            $value=self::cents($_POST['sf_value'][$i]??'');
            if(!$name || !self::valid_account($account) || !in_array($kind,['fixed','bps'],true) || $value<=0 || count($rules)>=9){
                WC_Admin_Meta_Boxes::add_error('SplitFlow: Check provider names, wallet addresses and amounts. Your previous settings are unchanged.');return;
            }
            $rule=compact('name','account','kind','value');
            $from=$_POST['sf_from'][$i]??'';
            $tier=$_POST['sf_tier'][$i]??'';
            if($from!=='' || $tier!==''){
                $tier=self::cents($tier);
                if(!ctype_digit((string)$from) || (int)$from<2 || (int)$from>999999 || $tier<=0 || ($kind==='bps' && $tier>=10000)){
                    WC_Admin_Meta_Boxes::add_error('SplitFlow: Check the volume threshold and rate.');return;
                }
                $rule['from']=(int)$from;
                $rule['tier']=$tier;
            }
            $rules[]=$rule;
        }
        // Check every pricing interval, including tiers activated together.
        $thresholds=array_unique(array_merge([1],array_column($rules,'from')));
        foreach($thresholds as $quantity){
            $bps=$fixed=0;
            foreach($rules as $rule){
                $rate=isset($rule['from']) && $quantity>=$rule['from'] ? $rule['tier'] : $rule['value'];
                if($rule['kind']==='fixed')$fixed+=$rate;else $bps+=$rate;
            }
            if($bps>=10000 || ($price!==null && $price*(10000-$bps)<=$fixed*10000)){
                WC_Admin_Meta_Boxes::add_error('SplitFlow · Leave a positive store balance for every tier.');return;
            }
        }
        $product->update_meta_data(self::META,compact('price','rules'));
    }
    static function line($id,$quantity,$cents=null) {
        $cfg=get_post_meta($id,self::META,true);
        if(!$cfg || (int)$quantity!=$quantity || $quantity<1) return false;
        $cents=$cents??(($cfg['price']??0)*$quantity);
        if($cents<=0 || $cents>9999999999) return false;
        $rules=$cfg['rules'];$left=$cents*10000;
        foreach($rules as $r) {
            $rate=isset($r['from']) && $quantity>=$r['from'] ? $r['tier'] : $r['value'];
            $left-=$r['kind']==='fixed'?$quantity*$rate*10000:$cents*$rate;
            if($left<=0)return false;
        }
        $product=get_the_title($id);
        return compact('product','quantity','cents','rules');
    }
}
add_action('add_meta_boxes_product',static function(){
    add_meta_box('splitflow-rules','SplitFlow · Product payouts',['SplitFlow_Rules','box'],'product','normal','high');
});
add_action('woocommerce_admin_process_product_object',['SplitFlow_Rules','save']);
}
