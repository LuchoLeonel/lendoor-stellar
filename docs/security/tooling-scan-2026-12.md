# Static analysis scan and remediation plan

**Project:** Lendoor on Soroban (SCF #45 Build Award, Integration Track)
**Scope:** the three Rust crates under `contratos/`: `vault`, `loan-manager`, `common`
**Commit scanned:** `33fe323ea41cebce98dc10f7e59e05c6fa9ecde2` (`main`)
**Date:** 2026-12-07
**Prepared for:** Soroban Security Audit Bank intake

Test code is excluded from every count below. The scanned surface is 1,560 functional
lines (non-blank, non-comment): `vault/src/lib.rs` 502, `loan-manager/src/lib.rs` 527,
`vault/src/strategy.rs` 334, `common/src/gov.rs` 172, `common/src/math.rs` 20,
`common/src/lib.rs` 5.

## 1. Result

**No critical, high or medium issue was identified.** 86 findings, all low or
informational, listed and triaged in section 4.

| Severity | Count | Remediation required before audit |
|---|---|---|
| Critical | 0 | none |
| High | 0 | none |
| Medium | 0 | none |
| Low | 61 | none, see F-01 |
| Informational | 25 | none, see F-02 to F-05 |

The most useful result is negative. The scan ran lint sets that flag the panic paths an
auditor cares about in a contract that custodies funds, and found none:

| Checked for | Findings |
|---|---|
| `unwrap()` on a fallible value | 0 |
| `expect()` on a fallible value | 0 |
| explicit `panic!` outside the typed-error path | 0 |
| unchecked indexing or slicing | 0 |
| `unreachable!` / `todo!` left in code | 0 |

Every error path in the contracts goes through `panic_with_error!` with a typed `Error`
variant, which is the Soroban idiom and is what the test suite asserts against.

## 2. Tooling

### 2.1 Scout (CoinFabrik): attempted, blocked upstream

Scout is the tool we intended to use, since it is the Soroban-specific analyzer listed on
developers.stellar.org. `cargo-scout-audit` 0.3.17 (latest, published 2026-09-25) was
installed successfully with `cargo install cargo-scout-audit --locked`, but it cannot run:

```
error: failed to run custom build command for `dylint_driver v4.1.2`
  Cloning into '/tmp/.tmpJnp24w'...
  Error: `revparse_ext` failed for `master`
  Caused by: revspec 'master' not found; class=Reference (4); code=NotFound (-3)
```

Scout drives its lints through Dylint. On a dated nightly (Scout pins
`nightly-2025-09-18`), `dylint_driver`'s build script clones the Clippy repository and
resolves a revision by walking its `master` branch. That reference no longer resolves, so
the driver fails to build before any of our code is read. This is a defect in Scout's
dependency chain, not a property of this codebase, and it is not specific to this machine:
the host has a working network (the same clone by hand succeeds for other repositories),
and the pinned nightly has both `rustc-dev` and `llvm-tools` installed. CoinFabrik
publishes no container image that would bypass the driver build.

We would rerun Scout and attach its report as soon as that is fixed upstream, and we are
happy to do so during the readiness review.

### 2.2 What was run instead

Clippy, the Rust static analyzer, with the lint groups that map to the threat classes in
our STRIDE threat model (`docs/security/threat-model.md`): integer over/underflow,
truncation, rounding, and panic paths.

```
cd contratos
cargo clippy --lib --message-format=json -- \
  -W clippy::arithmetic_side_effects -W clippy::indexing_slicing \
  -W clippy::unwrap_used -W clippy::expect_used -W clippy::panic \
  -W clippy::integer_division -W clippy::cast_possible_truncation \
  -W clippy::cast_sign_loss -W clippy::cast_possible_wrap \
  -W clippy::as_conversions -W clippy::unreachable -W clippy::todo
```

For reference, Clippy in its default configuration reports 15 warnings across the whole
workspace.

## 3. Compiler-level mitigation that frames the findings

The release profile that compiles the deployed wasm sets:

```toml
[profile.release]
overflow-checks = true   # do NOT remove: prevents silent i128 over/underflow
panic = "abort"
```

So an integer overflow in the deployed contract traps and the transaction reverts. It does
not wrap silently. This moves every arithmetic finding below out of the
"silent state corruption" class and into the "transaction fails" class, which is the
reason they are rated low rather than medium.

On top of that, the money paths do not rely on the profile alone: `mul_div_floor`,
`checked_mul`, `checked_add` and typed `Error::MathOverflow` are used explicitly where
principal, interest, fees and share price are computed.

## 4. Findings

### F-01 · Low · 61 × `arithmetic_side_effects`

Arithmetic on integers that the lint cannot prove will not overflow.

| File | Count |
|---|---|
| `vault/src/lib.rs` | 28 |
| `loan-manager/src/lib.rs` | 17 |
| `vault/src/strategy.rs` | 13 |
| `common/src/gov.rs` | 2 |
| `common/src/math.rs` | 1 |

**Assessment.** The lint fires on every `+`, `-` and `*` on an integer, including
operations on values the surrounding code has already bounded. With `overflow-checks` on,
none of these can corrupt state: they abort the transaction. The paths that move value
already use checked arithmetic explicitly and return a typed error rather than trapping.

**Remediation.** None required before the audit. We are not suppressing the lint, because
the list is the right starting point for a reviewer who wants to walk the arithmetic. If
the audit firm prefers the invariant stated in code rather than in the build profile, we
will convert the remaining sites to `checked_*` with typed errors; that is a mechanical
change we would rather make with their input than guess at now.

### F-02 · Informational · 2 × `integer_division`

- `loan-manager/src/lib.rs:428` — `let f = full_fee / tenor_days as i128;`
- `loan-manager/src/lib.rs:632` — `.map(|x| x / WAD)`

**Assessment.** Neither can divide by zero. `tenor_days` is rejected when zero at
`set_loan_offer` (line 358) and `open_loan` requires it to equal the stored offer (line
406), so the value at line 428 is non-zero on both paths. `WAD` is the constant `1e18`.

Both truncate toward zero, and in both cases that rounds **against the protocol and in
favour of the borrower**: line 428 floors the one-day interest ceiling, and the code
immediately handles the floor-to-zero case (`let one_day_floor = if f > 0 { f } else
{ full_fee };`) so a tiny fee is charged in full at open instead of silently vanishing.
Line 632 floors the late-fee accrual, and the enclosing `if let Some(..)` drops the late
fee entirely if the checked multiplication would overflow, which again undercharges rather
than blocking the borrower. Both are deliberate and carry comments saying so.

**Remediation.** None. We flag the rounding direction here so the audit firm can confirm
the choice rather than rediscover it.

### F-03 · Informational · 2 × `cast_possible_truncation`

- `vault/src/strategy.rs:115` and `vault/src/strategy.rs:329`, both `BPS as u32`

**Assessment.** False positive. `BPS` is `const BPS: i128 = 10_000`
(`vault/src/strategy.rs:95`), well inside `u32`.

**Remediation.** None required. Can be replaced with a `u32` constant for cleanliness.

### F-04 · Informational · 15 × `as_conversions`

`loan-manager/src/lib.rs` 9, `vault/src/strategy.rs` 5, `vault/src/lib.rs` 1. Widening
casts (`u32` to `i128`, `u32` to `u64`) that the lint would prefer written as `From`.
Stylistic; no truncation is possible in a widening cast.

### F-05 · Informational · 6 × style

5 × `needless_borrows_for_generic_args` in `vault/src/lib.rs`, 1 × documentation
formatting. No security impact.

## 5. Remediation plan

The Audit Bank asks for a remediation plan covering critical, high and medium issues
before the audit starts. This scan produced none, so there is nothing in that class to
schedule. For completeness:

| Item | Action | When |
|---|---|---|
| Critical / high / medium | none identified | not applicable |
| F-01 arithmetic sites | convert to explicit `checked_*` with typed errors if the audit firm wants the invariant in code rather than in the build profile | during the audit, on their recommendation |
| F-02 rounding direction | no change; confirm with the firm that flooring in the borrower's favour is acceptable | readiness review |
| F-03 to F-05 | cosmetic cleanups | before the audit starts, they touch no logic |
| Scout | rerun and attach the report once the upstream driver build is fixed | as soon as available |

"None identified" is a statement about this tooling, not a claim that the contracts are
free of defects. Closing that gap with an independent review is why we are applying.

## 6. Reproduce

```
git clone https://github.com/LuchoLeonel/lendoor-stellar
cd lendoor-stellar/contratos
git checkout 33fe323ea41cebce98dc10f7e59e05c6fa9ecde2
cargo clippy --lib -- -W clippy::arithmetic_side_effects -W clippy::indexing_slicing \
  -W clippy::unwrap_used -W clippy::expect_used -W clippy::panic \
  -W clippy::integer_division -W clippy::cast_possible_truncation \
  -W clippy::cast_sign_loss -W clippy::cast_possible_wrap -W clippy::as_conversions \
  -W clippy::unreachable -W clippy::todo
cargo test -p lendoor-common && cargo test -p lendoor-vault && cargo test -p lendoor-loan-manager
```

The test run is 228 tests: 11 on `common`, 134 on `vault`, 83 on `loan-manager`. Per-test
output is committed at `docs/deliverables/scf-tranche2/adversarial-suite-output.txt`.
