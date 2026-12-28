#![no_std]
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, token, Address, BytesN, Env, Symbol, Vec,
};
#[contracttype]
#[derive(Clone)]
pub struct Rules {
    pub shop: Address,
    pub asset: Address,
}
#[contracttype]
#[derive(Clone)]
pub struct Order {
    pub rules: Rules,
    pub total: i128,
    pub payouts: Vec<(Address, i128)>,
    pub until: u64,
    pub release: u64,
    pub hold: u64,
    pub delivery: bool,
    pub refunded: i128,
    pub payer: Option<Address>,
    pub state: Symbol,
}
type Id = BytesN<16>;
fn read(e: &Env, id: &Id) -> Order {
    let mut o: Order = e.storage().persistent().get(id).unwrap();
    if o.state == symbol_short!("Open") && e.ledger().timestamp() >= o.until {
        o.state = symbol_short!("Expired")
    }
    o
}
// The original split stays immutable. Round down individual shares and give
// the rounding remainder to the shop. i64 totals keep the product in i128.
fn shares(e: &Env, o: &Order) -> Vec<(Address, i128)> {
    let mut amounts = Vec::new(e);
    let net = o.total - o.refunded;
    let mut rest = net;
    for (account, amount) in o.payouts.iter() {
        if account != o.rules.shop {
            let adjusted = amount * net / o.total;
            rest -= adjusted;
            amounts.push_back((account, adjusted));
        }
    }
    amounts.push_back((o.rules.shop.clone(), rest));
    amounts
}
fn save(e: &Env, id: &Id, o: &Order, event: Symbol) {
    e.storage().persistent().set(id, o);
    e.storage().persistent().extend_ttl(id, 100000, 500000);
    e.storage().instance().extend_ttl(100000, 500000);
    e.events().publish(
        (event, id.clone()),
        (o.total, o.rules.asset.clone(), o.release, o.refunded),
    );
}
#[contract]
pub struct Split;
#[contractimpl]
impl Split {
    pub fn __constructor(e: Env, shop: Address, asset: Address) {
        e.storage().instance().set(&0u32, &Rules { shop, asset });
    }
    pub fn create_split(
        e: Env,
        id: BytesN<16>,
        total: i128,
        until: u64,
        payouts: Vec<(Address, i128)>,
    ) {
        Self::create_timed(e, id, total, until, payouts, 90, false);
    }
    pub fn create_timed(
        e: Env,
        id: BytesN<16>,
        total: i128,
        until: u64,
        payouts: Vec<(Address, i128)>,
        hold: u64,
        delivery: bool,
    ) {
        assert!((90..=2592000).contains(&hold) && total <= i64::MAX as i128);
        let rules: Rules = e.storage().instance().get(&0u32).unwrap();
        rules.shop.require_auth();
        assert!(!e.storage().persistent().has(&id) && until > e.ledger().timestamp());
        assert!(total > 0 && payouts.len() > 0 && payouts.len() <= 10);
        let mut seen = Vec::new(&e);
        let mut sum = 0i128;
        for (account, amount) in payouts.iter() {
            assert!(
                amount > 0 && account != e.current_contract_address() && !seen.contains(&account)
            );
            seen.push_back(account);
            sum = sum.checked_add(amount).unwrap();
        }
        assert!(sum == total && seen.contains(&rules.shop));
        save(
            &e,
            &id,
            &Order {
                rules,
                total,
                payouts,
                until,
                release: 0,
                hold,
                delivery,
                refunded: 0,
                payer: None,
                state: symbol_short!("Open"),
            },
            symbol_short!("Open"),
        );
    }
    pub fn get_order(e: Env, id: BytesN<16>) -> Order {
        read(&e, &id)
    }
    pub fn pay(e: Env, id: BytesN<16>, payer: Address) {
        let mut o = read(&e, &id);
        assert!(o.state == symbol_short!("Open"));
        payer.require_auth();
        token::Client::new(&e, &o.rules.asset).transfer(
            &payer,
            &e.current_contract_address(),
            &o.total,
        );
        o.payer = Some(payer);
        o.release = e.ledger().timestamp() + o.hold;
        o.state = symbol_short!("Paid");
        save(&e, &id, &o, symbol_short!("Paid"));
    }
    pub fn delivered(e: Env, id: BytesN<16>) {
        let mut o = read(&e, &id);
        o.rules.shop.require_auth();
        let now = e.ledger().timestamp();
        assert!(o.delivery && o.state == symbol_short!("Paid") && now < o.release);
        o.delivery = false;
        // Always preserve at least the normal 90-second cancellation window.
        o.release = o.release.min(now + 90);
        save(&e, &id, &o, symbol_short!("Delivered"));
    }
    pub fn refund(e: Env, id: BytesN<16>) {
        let o = read(&e, &id);
        Self::refund_to(e, id, o.total);
    }
    // Cumulative target makes a repeated request incapable of refunding twice.
    pub fn refund_to(e: Env, id: BytesN<16>, target: i128) {
        let mut o = read(&e, &id);
        o.rules.shop.require_auth();
        let now = e.ledger().timestamp();
        assert!(o.state == symbol_short!("Paid") && target > o.refunded && target <= o.total);
        // Emergency full return if settlement is still stuck after a day.
        assert!(now < o.release || (target == o.total && now >= o.release + 86400));
        let delta = target - o.refunded;
        o.refunded = target;
        let mut event = symbol_short!("Partial");
        if target == o.total {
            o.state = symbol_short!("Refunded");
            event = o.state.clone();
        }
        save(&e, &id, &o, event);
        token::Client::new(&e, &o.rules.asset).transfer(
            &e.current_contract_address(),
            &o.payer.unwrap(),
            &delta,
        );
    }
    pub fn settle(e: Env, id: BytesN<16>) {
        let mut o = read(&e, &id);
        assert!(o.state == symbol_short!("Paid") && e.ledger().timestamp() >= o.release);
        o.state = symbol_short!("Settled");
        save(&e, &id, &o, symbol_short!("Settled"));
        let t = token::Client::new(&e, &o.rules.asset);
        let me = e.current_contract_address();
        for (account, amount) in shares(&e, &o).iter() {
            if amount > 0 {
                t.transfer(&me, &account, &amount);
            }
        }
    }
}

#[cfg(test)]
mod test;
