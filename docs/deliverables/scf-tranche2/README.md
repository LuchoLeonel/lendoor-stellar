# SCF #45 — Tranche 2 (Testnet, $25 500): evidence index

Same format as [Tranche 1](../scf-tranche1/README.md): one row per deliverable with the award's
measure of completion, how we meet it, the evidence and the code. Status as of **2026-11-30**. Code: [PR #18](https://github.com/LuchoLeonel/lendoor-stellar/pull/18).

| Deliverable | Measure of completion (award text) | Evidence | Code | Status |
|---|---|---|---|---|
| **D2.1 — Privy end-to-end in the credit flow** ($4k) | an end-to-end testnet run: onboard via Privy, borrow, repay, score update | [`d2.1-privy-e2e-evidencia.md`](./d2.1-privy-e2e-evidencia.md) (recorded run on pair T2-A, hashes, score before/after) | frontend signer registry + `WalletProvider` fix, backend `inform-repayment` → `set_user_risk`; PRs listed in the doc (incl. #4, #7, #12 from Tranche 1) | ✅ run completed on 2026-12-01 on the public site, wallet `GAOF2GZB…OM7K6`: borrow `84499f15…`, repayment `4c7f9c0e…` (fee 3 735, nothing left owed), score written by the underwriter 5 s later `a92b3aec…` (limit 1 → 3 USDC, now readable on chain) |
| **D2.2 — DeFindex idle-buffer** ($12k) | testnet run showing deposit into DeFindex, visible yield accrual, funds pulled back to serve a borrow | [`d2.2-defindex-evidencia.md`](./d2.2-defindex-evidencia.md) (pair T2-B: `stratin`, two `sync` reads with growing `total_assets`, a borrow with `stratout` in the same tx) | `contratos/vault/src/strategy.rs`, mock + 23 strategy tests; auth spike on the real DeFindex `413f0b86c0f7e79091125e22723297a3bc66018a4a08848cfc205e2771082f12` / `006f351cdb0db62e7d5af71612bc7b1ec0e6efba884a33cb731109743aa9f42f` | ✅ on T2-B: 800 USDC invested through DeFindex into Blend (`9bdc7764…` + 7 more), +0.285 USDC yield in 21.5 h (`481b2933…` → `20bcaa0c…`), 150 USDC borrow served with a DeFindex pull in one tx (`654d1617…`) |
| **D2.3 — Production hardening** ($8k) | upgrades gated by multisig and timelock; pause blocks borrow and deposit; roles and math covered by tests | [`d2.3-hardening-evidencia.md`](./d2.3-hardening-evidencia.md): 1 signature rejected on-ledger (`25ede576…`, "signature weight is lower than threshold"), `upgprop` with 2, `#106` before `eta`, `upgexec` after; pause → `#102` on deposit/borrow; roles/math test list | `contratos/common` (gov + math), vault + loan manager; 11 + 134 + 83 tests (after the independent review, `docs/reviews/pr-t2-hardening.md`) | ✅ on T2-A |
| **D2.4 — Threat model + monitoring + adversarial tests** ($1.5k) | threat model and monitoring docs, adversarial suite passing | [`docs/security/threat-model.md`](../../security/threat-model.md), [`docs/security/monitoring-plan.md`](../../security/monitoring-plan.md), adversarial blocks in `contratos/*/src/test.rs` | — | ✅ docs; the backend runs I2–I5, I8, I9 (`vault-keeper.service.ts`, `vault-invariants` / `strategy-keeper` jobs); I1, I6, I7, I10–I16 are planned (status column in the monitoring plan) |

**Pairs** (testnet, same wasm): T2-A Circle USDC — vault `CA23BR7WLIPAA2SGYXTGCFSWJEIIFM2YI2QWN2ES6EJQ5VGROM5W4BZ3`,
loan manager `CCJTYVKKRD5MQI7BLHF4BYAYFXZS5S5J3SZ33ZXTJC4SA55V27NUBGX2`; T2-B BlendUSDC + Lendoor's own
DeFindex vault — vault `CBDCYIAGOCSRZ5GVICR4CGMSHFD772GYIKQNOA6MLF6UQLL7PBFHQTOK`, loan manager `CCONGHKCP7U7XPK5ZUZZEBM4F6JERTTB3KJSK2ZW2AYETIRP2SYFKL3H`, DeFindex vault `CA3N6LHRZGQER24VP2DP3M4CCXWEKEZTKUYNZKHH4AWCYUO2CBU27L5N` (deployed 2026-11-30). Full table, roles and scripts: [`contratos/DEPLOYMENTS.md`](../../../contratos/DEPLOYMENTS.md).

**Scope note for reviewers (same kind as D1.1's "Base instead of Celo"):** DeFindex's testnet
strategies settle in Blend's test USDC, not in Circle's testnet USDC that our canonical pair uses.
The D2.2 run therefore happens on a second instance of the identical contract (T2-B). On mainnet
both are the same Circle USDC.

**Tranche 1 notes addressed here:** D1.2 PRs #4 and #12 are listed next to #7 in the D2.1 doc; the
D2.1 recording shows explicitly which loan follows the KYC approval; the CCTP retry/reconciliation as
a running service is scheduled for D3.3.

**Reviewer feedback of 2026-09-09:** (1) external audit before mainnet → threat model §4 (SCF Audit
Bank, target Q1 2027); (2) open-source the event ingestor → its source is public in this repository
(`backend/src/loan/chain-sync.service.ts`, `soroban-blockchain.gateway.ts`); its license is not yet
declared (the repository is Apache-2.0, the backend package is marked UNLICENSED) and is a team decision before submission; (3) out-of-sample testing of the score → not part of Tranche 2; planned for Tranche 3
with the mainnet cohort.

**How to check the adversarial suite:** `cd contratos && cargo test -p lendoor-common && cargo test -p lendoor-vault && cargo test -p lendoor-loan-manager` (11 / 134 / 83); per-test output in [`adversarial-suite-output.txt`](./adversarial-suite-output.txt); CI workflow `.github/workflows/contracts.yml` (first run pending: GitHub Actions is blocked on the repo owner's account for billing). Read-only on-chain checks of both pairs: `contratos/scripts/verify-t2-readonly.sh`.

Video (≤ 5 min, four segments): pending.
