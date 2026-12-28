use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    vec,
};
#[test]
fn variable_orders() {
    let e = Env::default();
    e.mock_all_auths();
    let shop = Address::generate(&e);
    let buyer = Address::generate(&e);
    let vendor = Address::generate(&e);
    let asset = e
        .register_stellar_asset_contract_v2(Address::generate(&e))
        .address();
    let token = token::Client::new(&e, &asset);
    token::StellarAssetClient::new(&e, &asset).mint(&buyer, &1000);
    let c = SplitClient::new(&e, &e.register(Split, (shop.clone(), asset)));
    let id = BytesN::from_array(&e, &[1; 16]);
    let other = BytesN::from_array(&e, &[2; 16]);
    let payouts = vec![&e, (shop.clone(), 53i128), (vendor.clone(), 70i128)];
    assert!(c.try_create_split(&id, &124, &100, &payouts).is_err());
    assert!(c
        .try_create_split(
            &id,
            &123,
            &100,
            &vec![&e, (shop.clone(), 53), (shop.clone(), 70)]
        )
        .is_err());
    assert!(c
        .try_create_split(
            &id,
            &123,
            &100,
            &vec![&e, (shop.clone(), 124), (vendor.clone(), -1)]
        )
        .is_err());
    c.create_split(&id, &123, &100, &payouts);
    assert!(c.try_create_split(&id, &123, &100, &payouts).is_err());
    c.create_split(&other, &80, &100, &vec![&e, (shop.clone(), 80)]);
    c.pay(&other, &buyer);
    c.refund(&other);
    assert_eq!(token.balance(&buyer), 1000);
    c.pay(&id, &buyer);
    assert!(c.try_settle(&id).is_err());
    e.ledger().set_timestamp(91);
    c.settle(&id);
    assert_eq!(token.balance(&shop), 53);
    assert_eq!(token.balance(&vendor), 70);
    assert_eq!(token.balance(&buyer), 877);
    assert!(c.try_settle(&id).is_err());
}

#[test]
fn timed_refunds_and_settlement() {
    let e = Env::default();
    e.mock_all_auths();
    let shop = Address::generate(&e);
    let buyer = Address::generate(&e);
    let vendor = Address::generate(&e);
    let asset = e
        .register_stellar_asset_contract_v2(Address::generate(&e))
        .address();
    let token = token::Client::new(&e, &asset);
    token::StellarAssetClient::new(&e, &asset).mint(&buyer, &1000);
    let c = SplitClient::new(&e, &e.register(Split, (shop.clone(), asset)));
    let id = BytesN::from_array(&e, &[3; 16]);
    let split = vec![&e, (shop.clone(), 60i128), (vendor.clone(), 40i128)];
    assert!(c
        .try_create_timed(&id, &100, &100, &split, &89, &false)
        .is_err());
    c.create_timed(&id, &100, &100, &split, &604800, &true);
    c.pay(&id, &buyer);
    assert_eq!(c.get_order(&id).release, 604800);
    c.refund_to(&id, &10);
    assert!(c.try_refund_to(&id, &10).is_err());
    assert!(c.try_refund_to(&id, &101).is_err());
    c.refund_to(&id, &21);
    assert_eq!(token.balance(&buyer), 921);
    e.ledger().set_timestamp(100);
    c.delivered(&id);
    assert_eq!(c.get_order(&id).release, 190);
    assert!(c.try_delivered(&id).is_err());
    e.ledger().set_timestamp(189);
    assert!(c.try_settle(&id).is_err());
    e.ledger().set_timestamp(190);
    assert!(c.try_refund(&id).is_err());
    c.settle(&id);
    assert_eq!(token.balance(&shop), 48);
    assert_eq!(token.balance(&vendor), 31);
    e.ledger().set_timestamp(86590);
    assert!(c.try_refund(&id).is_err());
}

#[test]
fn expiry_and_stalled_return() {
    let e = Env::default();
    e.mock_all_auths();
    let shop = Address::generate(&e);
    let buyer = Address::generate(&e);
    let asset = e
        .register_stellar_asset_contract_v2(Address::generate(&e))
        .address();
    let token = token::Client::new(&e, &asset);
    token::StellarAssetClient::new(&e, &asset).mint(&buyer, &100);
    let c = SplitClient::new(&e, &e.register(Split, (shop.clone(), asset)));
    let id = BytesN::from_array(&e, &[4; 16]);
    let other = BytesN::from_array(&e, &[5; 16]);
    for key in [&id, &other] {
        c.create_split(key, &100, &100, &vec![&e, (shop.clone(), 100)]);
    }
    c.pay(&id, &buyer);
    c.refund_to(&id, &50);
    e.ledger().set_timestamp(100);
    assert!(c.try_pay(&other, &buyer).is_err());
    e.ledger().set_timestamp(86490);
    assert!(c.try_refund_to(&id, &90).is_err());
    c.refund(&id);
    assert_eq!(token.balance(&buyer), 100);
    assert!(c.try_settle(&id).is_err());
}
