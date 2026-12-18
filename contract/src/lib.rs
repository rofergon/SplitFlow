#![no_std]
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, token, Address, BytesN, Env, Symbol,
};
#[contracttype]
#[derive(Clone)]
pub struct Rules {
    pub shop: Address,
    pub artist: Address,
    pub workshop: Address,
    pub asset: Address,
}
#[contracttype]
#[derive(Clone)]
pub struct Order {
    pub rules: Rules,
    pub total: i128,
    pub fixed: i128,
    pub royalty: i128,
    pub rest: i128,
    pub until: u64,
    pub release: u64,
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
fn save(e: &Env, id: &Id, o: &Order) {
    e.storage().persistent().set(id, o);
    e.storage().persistent().extend_ttl(id, 100000, 500000);
    e.storage().instance().extend_ttl(100000, 500000);
    e.events().publish(
        (o.state.clone(), id.clone()),
        (o.total, o.rules.asset.clone()),
    );
}
#[contract]
pub struct Split;
#[contractimpl]
impl Split {
    pub fn __constructor(
        e: Env,
        shop: Address,
        artist: Address,
        workshop: Address,
        asset: Address,
    ) {
        assert!(shop != artist && shop != workshop && workshop != artist);
        e.storage().instance().set(
            &0u32,
            &Rules {
                shop,
                artist,
                workshop,
                asset,
            },
        );
    }
    pub fn create_order(e: Env, id: BytesN<16>, total: i128, until: u64) {
        let rules: Rules = e.storage().instance().get(&0u32).unwrap();
        rules.shop.require_auth();
        assert!(
            !e.storage().persistent().has(&id)
                && total == 200_000_000
                && until > e.ledger().timestamp()
        );
        let fixed = 60_000_000;
        let royalty = total.checked_mul(1000).unwrap() / 10000;
        let rest = total - fixed - royalty;
        assert!(rest > 0);
        save(
            &e,
            &id,
            &Order {
                rules,
                total,
                fixed,
                royalty,
                rest,
                until,
                release: 0,
                payer: None,
                state: symbol_short!("Open"),
            },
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
        o.release = e.ledger().timestamp() + 90;
        o.state = symbol_short!("Paid");
        save(&e, &id, &o);
    }
    pub fn refund(e: Env, id: BytesN<16>) {
        let mut o = read(&e, &id);
        o.rules.shop.require_auth();
        assert!(o.state == symbol_short!("Paid") && e.ledger().timestamp() < o.release);
        o.state = symbol_short!("Refunded");
        save(&e, &id, &o);
        token::Client::new(&e, &o.rules.asset).transfer(
            &e.current_contract_address(),
            &o.payer.unwrap(),
            &o.total,
        );
    }
    pub fn settle(e: Env, id: BytesN<16>) {
        let mut o = read(&e, &id);
        assert!(o.state == symbol_short!("Paid") && e.ledger().timestamp() >= o.release);
        o.state = symbol_short!("Settled");
        save(&e, &id, &o);
        let t = token::Client::new(&e, &o.rules.asset);
        let me = e.current_contract_address();
        t.transfer(&me, &o.rules.workshop, &o.fixed);
        t.transfer(&me, &o.rules.artist, &o.royalty);
        t.transfer(&me, &o.rules.shop, &o.rest);
    }
}
